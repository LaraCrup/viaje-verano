/**
 * Quién está usando este celular y en qué viajes está.
 *
 * Se entra con mail y contraseña (las cuentas las crea quien administra). Los viajes
 * de cada cuenta salen de la base (`my_trips`) y se guardan en el celular
 * (localStorage) para que la app abra sin señal. Se mira un viaje a la vez: el activo.
 */
import { sb } from '~/lib/supabase'
import { getDb, wipePrivate } from '~/sync/db'

export interface LocalSession {
  tripId: string
  memberId: string
  slug: string
  name: string
}

interface Stored {
  active: string | null
  list: LocalSession[]
}

type RemoteTrip = { trip_id: string; member_id: string; slug: string; name: string }

const KEY = 'viaje-sesiones'
/** Formato de cuando había un solo viaje: se pasa al nuevo la primera vez. */
const LEGACY_KEY = 'viaje-sesion'

function read(): Stored {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Stored
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (!legacy) return { active: null, list: [] }
    const s = JSON.parse(legacy) as Omit<LocalSession, 'name'>
    const cached = JSON.parse(localStorage.getItem('viaje-publico') ?? 'null') as { name?: string } | null
    return { active: s.tripId, list: [{ tripId: s.tripId, memberId: s.memberId, slug: s.slug, name: cached?.name ?? s.slug }] }
  } catch {
    return { active: null, list: [] }
  }
}

const store = ref<Stored>(typeof window !== 'undefined' ? read() : { active: null, list: [] })

function persist(next: Stored) {
  store.value = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
    localStorage.removeItem(LEGACY_KEY)
    localStorage.removeItem('viaje-publico')
  } catch {
    /* modo privado: la sesión dura lo que dure la pestaña */
  }
}

const session = computed(() => store.value.list.find(s => s.tripId === store.value.active) ?? null)

/** Trae de la base en qué viajes está esta cuenta. Sin señal, queda lo guardado. */
async function refreshTrips(): Promise<'ok' | 'offline'> {
  const { data, error } = await sb().rpc('my_trips')
  if (error || !Array.isArray(data)) return 'offline'
  const list = (data as RemoteTrip[]).map(t => ({ tripId: t.trip_id, memberId: t.member_id, slug: t.slug, name: t.name }))
  const active = list.some(s => s.tripId === store.value.active) ? store.value.active : list[0]?.tripId ?? null
  persist({ active, list })
  return 'ok'
}

export function useSession() {
  /** Devuelve el error, si hubo. */
  async function signIn(email: string, password: string): Promise<string | null> {
    try {
      const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password })
      if (error) return /invalid/i.test(error.message) ? 'Mail o contraseña incorrectos.' : 'No se pudo entrar. ¿Tenés conexión?'
      // Lo privado de quien usaba el celular antes no le tiene que quedar a esta cuenta.
      await wipePrivate()
      if ((await refreshTrips()) === 'offline') return 'No se pudo entrar. ¿Tenés conexión?'
      if (!store.value.list.length) return 'Tu cuenta todavía no está en ningún viaje. Pedile a quien la creó que te sume.'
      return null
    } catch {
      return 'Necesitás conexión para entrar la primera vez.'
    }
  }

  function setActive(tripId: string) {
    if (store.value.list.some(s => s.tripId === tripId)) persist({ ...store.value, active: tripId })
  }

  /** Cerrar sesión: solo si no quedan cambios sin mandar (si no, se perderían). */
  async function canSignOut(): Promise<boolean> {
    return (await getDb().outbox.count()) === 0
  }

  async function signOut() {
    persist({ active: null, list: [] })
    await wipePrivate()
    await sb().auth.signOut().catch(() => {})
  }

  return {
    session,
    sessions: computed(() => store.value.list),
    isLoggedIn: computed(() => !!session.value),
    memberId: computed(() => session.value?.memberId ?? ''),
    tripId: computed(() => session.value?.tripId ?? ''),
    signIn,
    refreshTrips,
    setActive,
    canSignOut,
    signOut,
  }
}
