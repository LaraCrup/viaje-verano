/**
 * Motor de sincronización: manda la cola, baja cambios y escucha Realtime.
 *
 * Cuándo sincroniza: al abrir la app, al volver la señal, al volver a la app
 * (iPhone no tiene sincronización en segundo plano), después de cada cambio
 * y cada 30 segundos.
 */
import type { RealtimeChannel } from '@supabase/supabase-js'
import { liveQuery } from 'dexie'
import { sb } from '~/lib/supabase'
import { getDb, SYNC_TABLES, type SyncTable } from '~/sync/db'
import { uploadPendingFiles } from '~/sync/files'
import { flush } from '~/sync/outbox'
import { pullAll, pullTable } from '~/sync/pull'
import { abortInflight, supabaseRemote } from '~/sync/remote'

export const syncState = reactive({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  syncing: false,
  pending: 0,
  failed: 0,
  lastSync: null as string | null,
  realtime: 'off' as 'off' | 'on' | 'error',
  started: false,
})

let tripIdActive = ''
let channel: RealtimeChannel | null = null
let timer: ReturnType<typeof setInterval> | null = null
let soon: ReturnType<typeof setTimeout> | null = null
let needsPull = false

const LABELS: Record<string, string> = {
  expenses: 'gasto',
  settlements: 'pago',
  transports: 'traslado',
  stays: 'alojamiento',
  plans: 'plan',
  days: 'día',
}

let again = false

async function syncNow(): Promise<void> {
  if (!tripIdActive) return
  // Si ya hay una sincronización corriendo, se repite apenas termine (no se pierde el pedido).
  if (syncState.syncing) {
    again = true
    return
  }
  syncState.syncing = true
  again = false
  const { show } = useToast()
  try {
    const remote = supabaseRemote(sb())
    await uploadPendingFiles()
    const pushed = await flush(remote, {
      onConcurrentEdit: item => {
        const what = LABELS[item.table]
        if (what) show(`Alguien más también había editado este ${what}. Quedó tu versión; la anterior está en el historial.`, 'info')
      },
      onSuperseded: item => {
        const what = LABELS[item.table]
        if (what) show(`Alguien editó este ${what} después que vos: quedó su versión.`, 'info')
      },
      onRejected: (_item, message) => show(`No se pudo guardar: ${message}`, 'bad'),
    })
    syncState.online = pushed !== 'offline'
    if (pushed === 'done' && navigator.onLine) {
      const pulled = await pullAll(remote, tripIdActive)
      syncState.online = pulled === 'done'
      if (pulled === 'done') {
        syncState.lastSync = new Date().toISOString()
        needsPull = false
        // El canal no siempre se reabre solo (p. ej. si la credencial venció sin señal).
        if (syncState.realtime === 'error') void subscribeRealtime(tripIdActive)
      }
    }
  } finally {
    syncState.syncing = false
    if (again) void syncNow()
  }
}

/** Después de guardar algo: sincroniza enseguida (agrupando cambios seguidos). */
export function syncSoon(ms = 400) {
  if (soon) clearTimeout(soon)
  soon = setTimeout(() => void syncNow(), ms)
}

/**
 * Realtime solo avisa QUÉ tabla cambió; las filas se bajan con la consulta de siempre.
 * Lo que trae el aviso no es confiable: las columnas char(3) llegan cortadas ("E" por "EUR",
 * y con eso Gastos no se puede dibujar) y los campos largos que no cambiaron pueden faltar.
 */
const dirty = new Set<SyncTable>()
let dirtyTimer: ReturnType<typeof setTimeout> | null = null
function changed(table: SyncTable) {
  dirty.add(table)
  dirtyTimer ??= setTimeout(() => {
    dirtyTimer = null
    const tables = [...dirty]
    dirty.clear()
    // Si falla, lo trae la sincronización de cada 30 segundos.
    void refreshTables(tables).catch(() => {})
  }, 80)
}

let connecting = false

async function subscribeRealtime(tripId: string) {
  if (connecting) return
  connecting = true
  try {
    const old = channel
    channel = null
    if (old) await sb().removeChannel(old)

    // La credencial tiene que estar puesta ANTES de conectarse: sin ella el servidor dice "ok"
    // pero no manda nada (RLS), y con la sesión ya guardada la librería no la pone sola.
    const { data } = await sb().auth.getSession()
    if (!data.session) throw new Error('sin credencial')
    await sb().realtime.setAuth()
    if (tripIdActive !== tripId) return

    let ch = sb().channel(`trip:${tripId}`)
    for (const table of SYNC_TABLES) {
      ch = ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `trip_id=eq.${tripId}` }, () => changed(table))
    }
    channel = ch
    ch.subscribe(status => {
      if (channel !== ch) return // avisos tardíos de un canal que ya se reemplazó
      if (status === 'SUBSCRIBED') {
        syncState.realtime = 'on'
        // Lo que pasó mientras no estábamos conectadas no llega por Realtime: se baja.
        if (needsPull) syncSoon(0)
      } else {
        syncState.realtime = 'error'
        needsPull = true
      }
    })
  } catch {
    // Sin señal o con la credencial vencida: se reintenta después de la próxima bajada que ande.
    syncState.realtime = 'error'
    needsPull = true
  } finally {
    connecting = false
  }
}

let wired = false

/** Listeners del celular: se enganchan una sola vez, sirven para cualquier viaje. */
function wire() {
  if (wired) return
  wired = true
  const db = getDb()
  liveQuery(() => db.outbox.count()).subscribe(n => (syncState.pending = n))
  liveQuery(() => db.failed.count()).subscribe(n => (syncState.failed = n))

  window.addEventListener('online', () => {
    syncState.online = true
    abortInflight()
    syncSoon(0)
  })
  window.addEventListener('offline', () => {
    syncState.online = false
    abortInflight()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncSoon(0)
  })

  // Que el navegador no borre los datos guardados (clave en iPhone).
  void navigator.storage?.persist?.()
}

/** Arranca (o cambia de viaje): Realtime y la bajada pasan al viaje nuevo. La cola es una sola para todos. */
export function startSync(tripId: string) {
  if (syncState.started && tripIdActive === tripId) return
  tripIdActive = tripId
  syncState.started = true
  syncState.lastSync = null
  wire()
  timer ??= setInterval(() => void syncNow(), 30_000)

  needsPull = true
  void subscribeRealtime(tripId)
  void syncNow()
}

export function stopSync() {
  const old = channel
  channel = null
  if (old) void sb().removeChannel(old)
  syncState.realtime = 'off'
  if (timer) clearInterval(timer)
  timer = null
  syncState.started = false
  tripIdActive = ''
}

/** Trae solo algunas tablas, sin esperar la vuelta completa: para lo que se juega en vivo. */
export async function refreshTables(tables: SyncTable[]) {
  if (!tripIdActive || !navigator.onLine) return
  const remote = supabaseRemote(sb())
  await Promise.all(tables.map(t => pullTable(remote, tripIdActive, t)))
}

export function useSync() {
  return { state: syncState, syncNow, syncSoon }
}
