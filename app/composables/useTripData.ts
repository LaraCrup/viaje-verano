/**
 * Todos los datos del viaje, en vivo desde IndexedDB.
 * Se suscribe una sola vez; cualquier cambio (local, pull o Realtime) actualiza la UI.
 */
import { liveQuery, type Subscription } from 'dexie'
import type {
  Attachment, CameraShot, Chapter, ChecklistItem, CountryInfo, Day, Envelope, Expense, Food, GameResult, Member, MemeEntry, MemeGame, MemeVote,
  Place, Plan, Poll, PollOption, PollVote, RouletteSpin, Settlement, Stay, Transport, Trip, Video, WishlistItem,
} from '#shared/types/domain'
import { chapterIncludes } from '#shared/trip/scope'
import { uuid } from '~/lib/supabase'
import { getDb, type SyncTable } from '~/sync/db'
import { enqueue, restore, softDelete } from '~/sync/outbox'

export const tripData = reactive({
  loaded: false,
  trip: null as Trip | null,
  members: [] as Member[],
  places: [] as Place[],
  chapters: [] as Chapter[],
  days: [] as Day[],
  expenses: [] as Expense[],
  settlements: [] as Settlement[],
  transports: [] as Transport[],
  stays: [] as Stay[],
  plans: [] as Plan[],
  attachments: [] as Attachment[],
  polls: [] as Poll[],
  poll_options: [] as PollOption[],
  poll_votes: [] as PollVote[],
  checklist_items: [] as ChecklistItem[],
  country_info: [] as CountryInfo[],
  videos: [] as Video[],
  camera_shots: [] as CameraShot[],
  envelopes: [] as Envelope[],
  roulette_spins: [] as RouletteSpin[],
  game_results: [] as GameResult[],
  meme_games: [] as MemeGame[],
  meme_entries: [] as MemeEntry[],
  meme_votes: [] as MemeVote[],
  foods: [] as Food[],
  wishlist_items: [] as WishlistItem[],
})

type ListKey = Exclude<keyof typeof tripData, 'loaded' | 'trip'>

const SORTS: Partial<Record<ListKey, (a: any, b: any) => number>> = {
  members: (a, b) => a.sort - b.sort,
  chapters: (a, b) => a.sort - b.sort,
  days: (a, b) => (a.date < b.date ? -1 : 1),
  expenses: (a, b) => (a.date === b.date ? (a.created_at ?? a.client_updated_at ?? '') < (b.created_at ?? b.client_updated_at ?? '') ? 1 : -1 : a.date < b.date ? 1 : -1),
  settlements: (a, b) => (a.date < b.date ? 1 : -1),
  transports: (a, b) => (a.depart_at ?? '9999') < (b.depart_at ?? '9999') ? -1 : 1,
  stays: (a, b) => (a.check_in_date ?? '9999') < (b.check_in_date ?? '9999') ? -1 : 1,
  plans: (a, b) => a.sort - b.sort || (a.start_time ?? '').localeCompare(b.start_time ?? ''),
  polls: (a, b) => ((a.created_at ?? a.client_updated_at ?? '') < (b.created_at ?? b.client_updated_at ?? '') ? 1 : -1),
  poll_options: (a, b) => a.sort - b.sort,
  checklist_items: (a, b) => a.sort - b.sort || ((a.created_at ?? '') < (b.created_at ?? '') ? -1 : 1),
  country_info: (a, b) => a.sort - b.sort,
  videos: (a, b) => ((a.created_at ?? a.client_updated_at ?? '') < (b.created_at ?? b.client_updated_at ?? '') ? 1 : -1),
  // Cronológico: es el orden en que se abren en la ceremonia del final.
  camera_shots: (a, b) => (a.shot_at < b.shot_at ? -1 : a.shot_at > b.shot_at ? 1 : a.id < b.id ? -1 : 1),
  envelopes: (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.card_id - b.card_id),
  roulette_spins: (a, b) => (a.reveal_at < b.reveal_at ? 1 : -1),
  game_results: (a, b) => ((a.created_at ?? a.client_updated_at ?? '') < (b.created_at ?? b.client_updated_at ?? '') ? 1 : -1),
  meme_games: (a, b) => ((a.created_at ?? a.client_updated_at ?? '') < (b.created_at ?? b.client_updated_at ?? '') ? 1 : -1),
  // Siempre el mismo orden en los seis celulares
  meme_entries: (a, b) => a.round - b.round || (a.id < b.id ? -1 : 1),
  foods: (a, b) => a.sort - b.sort || a.name.localeCompare(b.name),
  wishlist_items: (a, b) => ((a.created_at ?? a.client_updated_at ?? '') < (b.created_at ?? b.client_updated_at ?? '') ? 1 : -1),
}

let subs: Subscription[] = []
let current = ''

export function loadTripData(tripId: string) {
  if (current === tripId) return
  subs.forEach(s => s.unsubscribe())
  subs = []
  current = tripId
  // Lo de una fecha simulada no puede quedar mezclado con lo real (un sobre "ya contestado").
  if (!useNow().simulated.value) void clearTestRows()
  const db = getDb()
  const lists: ListKey[] = [
    'members', 'places', 'chapters', 'days', 'expenses', 'settlements', 'transports', 'stays', 'plans', 'attachments',
    'polls', 'poll_options', 'poll_votes', 'checklist_items', 'country_info', 'videos', 'camera_shots',
    'envelopes', 'roulette_spins', 'game_results', 'meme_games', 'meme_entries', 'meme_votes', 'foods', 'wishlist_items',
  ]
  // Al cambiar de viaje, lo nuevo entra todo junto cuando llegó cada tabla: nunca se ve
  // mezclado con el viaje anterior ni pasa por la pantalla de carga.
  const staged: Record<string, unknown> = {}
  let pending = lists.length + 1
  const apply = (key: string, value: unknown) => {
    if (current !== tripId) return
    if (pending > 0) {
      if (!(key in staged)) pending--
      staged[key] = value
      if (pending === 0) Object.assign(tripData, staged, { loaded: true })
      return
    }
    ;(tripData as any)[key] = value
  }
  subs.push(liveQuery(() => db.trips.get(tripId)).subscribe(t => apply('trip', (t as unknown as Trip) ?? null)))
  for (const key of lists) {
    subs.push(
      liveQuery(() => (key === 'wishlist_items' ? db.wishlist_items.toCollection() : db.table_(key as SyncTable).where('trip_id').equals(tripId)).filter(r => !r.deleted_at).toArray()).subscribe(rows => {
        const sort = SORTS[key]
        apply(key, sort ? rows.sort(sort) : rows)
      }),
    )
  }
}

/** Guardar (crear o editar) desde la UI: queda en el celular y se manda cuando haya señal. */
export async function saveRow<T extends Record<string, any>>(table: SyncTable, row: T & { id?: string }) {
  const { tripId } = useSession()
  // Lo que ya existe queda en su viaje (la wishlist se edita desde cualquiera).
  const full = { ...row, id: row.id || uuid(), trip_id: row.trip_id || tripId.value }
  const saved = await enqueue(table, full)
  syncSoon()
  return saved
}

/**
 * Igual que saveRow, pero si se está simulando una fecha (/?fecha=) la fila queda solo en
 * este celular: probar la última noche no le puede mandar nada a las demás.
 */
export async function saveTripRow<T extends Record<string, any>>(table: SyncTable, row: T & { id?: string }) {
  const { simulated } = useNow()
  if (!simulated.value && !isTestRow(row)) return saveRow(table, row)
  const { tripId } = useSession()
  return saveTestRow(table, { ...row, id: row.id || uuid(), trip_id: tripId.value })
}

export async function deleteRow(table: SyncTable, row: { id: string; trip_id: string }) {
  // Las de prueba no existen en el servidor: se borran solo acá.
  if (isTestRow(row)) {
    await getDb().table_(table).delete(row.id)
    return
  }
  await softDelete(table, row)
  syncSoon()
}

export async function restoreRow(table: SyncTable, row: { id: string; trip_id: string }) {
  if (isTestRow(row)) {
    await saveTestRow(table, row)
    return
  }
  await restore(table, row)
  syncSoon()
}

export function useTripData() {
  const { memberId } = useSession()
  const memberById = computed(() => new Map(tripData.members.map(m => [m.id, m])))
  const placeById = computed(() => new Map(tripData.places.map(p => [p.id, p])))
  const chapterById = computed(() => new Map(tripData.chapters.map(c => [c.id, c])))
  const dayByDate = computed(() => new Map(tripData.days.map(d => [d.date, d])))
  const me = computed(() => memberById.value.get(memberId.value) ?? null)
  const base = computed(() => tripData.trip?.base_currency ?? 'USD')

  function partyName(id: string) {
    return memberById.value.get(id)?.name ?? '¿?'
  }

  /**
   * La etapa de una fecha. Puede haber dos en paralelo (una parte del grupo en cada ciudad):
   * gana la de quien está usando el celular.
   */
  function chapterForDate(date: string) {
    const day = dayByDate.value.get(date)
    const own = day?.chapter_id ? chapterById.value.get(day.chapter_id) ?? null : null
    if (own && chapterIncludes(own, memberId.value)) return own
    const onDate = tripData.chapters.filter(c => c.start_date <= date && date <= c.end_date)
    return onDate.find(c => chapterIncludes(c, memberId.value)) ?? own ?? onDate[0] ?? null
  }

  function placeForDate(date: string) {
    const day = dayByDate.value.get(date)
    const placeId = day?.place_id ?? chapterForDate(date)?.place_id
    return placeId ? placeById.value.get(placeId) ?? null : null
  }

  function attachmentsFor(ownerId: string) {
    return tripData.attachments.filter(a => a.owner_id === ownerId)
  }

  return {
    data: tripData,
    me,
    base,
    memberById,
    placeById,
    chapterById,
    dayByDate,
    partyName,
    chapterForDate,
    placeForDate,
    attachmentsFor,
  }
}
