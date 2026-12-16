/**
 * Bajada de cambios: trae solo lo que cambió desde la última vez (por updated_at).
 *
 * Se pide con 2 minutos de margen hacia atrás para no perder filas de
 * transacciones que terminaron tarde; repetir filas no hace daño (upsert por id).
 * Nunca pisa filas con cambios locales sin mandar.
 */
import { getDb, getMeta, setMeta, SYNC_TABLES, type SyncTable } from './db'
import { normalizeRow } from './normalize'
import { pendingIds } from './outbox'
import type { Remote } from './remote'

const PAGE = 500
const OVERLAP_MS = 2 * 60 * 1000

export type PullStatus = 'done' | 'offline'

/** De a cuántas tablas se piden juntas: de a una, sincronizar tarda demasiado para jugar en vivo. */
const PARALLEL = 6

export async function pullAll(remote: Remote, tripId: string): Promise<PullStatus> {
  const tables = ['trips', ...SYNC_TABLES] as const
  for (let i = 0; i < tables.length; i += PARALLEL) {
    const statuses = await Promise.all(tables.slice(i, i + PARALLEL).map(t => pullTable(remote, tripId, t)))
    if (statuses.includes('offline')) return 'offline'
  }
  await setMeta(`lastPull:${tripId}`, new Date().toISOString())
  return 'done'
}

/**
 * Hasta dónde se bajó cada tabla. Los sobres arrancan de cero una vez por día: los de las
 * demás se destraban la última noche pero se escribieron antes, así que pidiendo "solo lo
 * nuevo" no llegarían nunca.
 */
export function cursorKey(tripId: string, table: SyncTable | 'trips', now = new Date()): string {
  const base = `cursor:${tripId}:${table}`
  return table === 'envelopes' ? `${base}:${now.toISOString().slice(0, 10)}` : base
}

export async function pullTable(remote: Remote, tripId: string, table: SyncTable | 'trips'): Promise<PullStatus> {
  const key = cursorKey(tripId, table)
  const cursor = await getMeta<string>(key)
  const since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null
  let offset = 0
  let max = cursor ?? null

  for (;;) {
    const res = await remote.select(table, tripId, since, offset, PAGE)
    if (res.kind === 'network') return 'offline'
    if (res.kind !== 'ok') return 'done' // tabla que todavía no existe: se ignora
    await applyRemoteRows(table, res.rows)
    for (const r of res.rows) if (!max || r.updated_at > max) max = r.updated_at
    if (res.rows.length < PAGE) break
    offset += PAGE
  }
  if (max) await setMeta(key, max)
  return 'done'
}

/** Aplica filas que vienen del servidor sin pisar cambios locales pendientes. */
export async function applyRemoteRows(table: SyncTable | 'trips', rows: Record<string, any>[]) {
  if (rows.length === 0) return
  const db = getDb()
  const skip = table === 'trips' ? new Set<string>() : await pendingIds(table)
  const fresh = rows.filter(r => !skip.has(r.id)).map(r => normalizeRow(table, r))
  // Si llega una versión más vieja que la que ya tenemos (dos bajadas cruzadas), se ignora.
  const local = db.table_(table)
  const existing = await local.bulkGet(fresh.map(r => r.id))
  const toPut = fresh.filter((r, i) => {
    const e = existing[i]
    return !e || e.version === undefined || r.version === undefined || r.version >= e.version
  })
  await local.bulkPut(toPut)
}
