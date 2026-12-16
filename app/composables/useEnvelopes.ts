/**
 * Los sobres del día.
 *
 * Cada día, uno distinto para cada una. Se contesta antes de medianoche o se pierde, y
 * nadie vuelve a ver nada hasta la última noche: los de las demás ni siquiera bajan a
 * este celular antes (lo controla la base).
 */
import type { Envelope } from '#shared/types/domain'
import { canReveal } from '#shared/camera/roll'
import { assignEnvelopes, withoutRepeat } from '#shared/envelopes/assign'
import { CARD_BY_ID, type Card } from '#shared/envelopes/deck'
import { slotId } from '#shared/rng'
import { formatTime, localParts } from '#shared/time/tz'
import { storeFile } from '~/sync/files'

export interface TodayEnvelope {
  id: string
  card: Card
  prompt: string
  /** A partir de qué hora se puede abrir ("16:00"). */
  from: string
  ready: boolean
  row: Envelope | null
}

export function useEnvelopes() {
  const { data, me, dayByDate, chapterForDate, placeForDate } = useTripData()
  const scope = useScope()
  const { tripId } = useSession()
  const { now, today, simulated } = useNow()

  const assignment = computed(() => {
    const inCountry = (code: string) => data.chapters.filter(c => data.places.find(p => p.id === c.place_id)?.country === code)
    return assignEnvelopes({
      seed: tripId.value,
      israelEnd: inCountry('IL').map(c => c.end_date).sort().at(-1) ?? null,
      days: data.days.map(d => ({
        date: d.date,
        members: scope.membersOnDate(d.date).map(m => m.id),
      })),
    })
  })

  const mine = computed(() => data.envelopes.filter(e => e.member_id === me.value?.id))
  const hm = computed(() => `${String(now.value.getHours()).padStart(2, '0')}:${String(now.value.getMinutes()).padStart(2, '0')}`)

  const todays = computed<TodayEnvelope[]>(() => {
    const day = dayByDate.value.get(today.value)
    const byMember = assignment.value.get(today.value)
    if (!me.value || !day || !byMember) return []
    const openedBefore = new Set(mine.value.filter(e => e.date !== today.value).map(e => e.card_id))
    const taken = new Set([...byMember.values()].flat().map(s => s.cardId))
    return (byMember.get(me.value.id) ?? []).map((s, i) => {
      const id = slotId(day.id, me.value!.id, i)
      const row = mine.value.find(e => e.id === id) ?? null
      const card = (row && CARD_BY_ID.get(row.card_id)) ?? CARD_BY_ID.get(withoutRepeat(s.cardId, openedBefore, taken))!
      return { id, card, prompt: row?.prompt ?? card.text, from: s.from, ready: hm.value >= s.from, row }
    })
  })
  /** Los que ya se pueden abrir y todavía no contestó. */
  const pendingToday = computed(() => todays.value.filter(t => t.ready && !t.row?.answered_at))

  /** Sus días ya pasados: cuántos contestó y cuántos se perdieron. */
  const history = computed(() => {
    if (!me.value) return []
    return [...assignment.value]
      .filter(([date, by]) => date < today.value && by.get(me.value!.id)?.length)
      .map(([date, by]) => {
        const total = by.get(me.value!.id)!.length
        const done = mine.value.filter(e => e.date === date && e.answered_at).length
        return { date, total, done: Math.min(done, total) }
      })
  })

  async function open(t: TodayEnvelope) {
    if (t.row || !t.ready || !me.value) return
    await saveTripRow('envelopes', {
      id: t.id, member_id: me.value.id, date: today.value, card_id: t.card.id, kind: t.card.kind, prompt: t.card.text,
      answer: null, score: null, photo_paths: [], opened_at: new Date().toISOString(), answered_at: null,
    })
  }

  /** Guarda la respuesta. false = ya pasó la medianoche y el sobre se cerró. */
  async function answer(row: Envelope, patch: { answer: string | null; score: number | null }): Promise<boolean> {
    if (row.date !== today.value) return false
    const current = mine.value.find(e => e.id === row.id) ?? row
    await saveTripRow('envelopes', { ...current, ...patch, answered_at: current.answered_at ?? new Date().toISOString() })
    return true
  }

  /** Suma fotos al sobre, y las mismas al rollo (sin gastar la del día). */
  async function addPhotos(row: Envelope, files: File[]): Promise<boolean> {
    if (row.date !== today.value) return false
    const place = placeForDate(row.date)
    const tz = place?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    const paths: string[] = []
    for (const file of files) {
      const stored = await storeFile(tripId.value, 'sobres', file, { localOnly: !!simulated.value })
      paths.push(stored.path)
      // La hora es la de la foto si es de hoy; si la eligió de otro día, la de ahora.
      const taken = new Date(file.lastModified)
      const shotAt = localParts(taken, tz).date === row.date ? taken : now.value
      await saveTripRow('camera_shots', {
        member_id: row.member_id, date: row.date, shot_at: shotAt.toISOString(), tz, storage_path: stored.path,
        lat: null, lon: null, place_label: null, place_id: place?.id ?? null, chapter_id: chapterForDate(row.date)?.id ?? null,
        revealed_at: null, envelope_id: row.id,
      })
    }
    const current = mine.value.find(e => e.id === row.id) ?? row
    await saveTripRow('envelopes', { ...current, photo_paths: [...current.photo_paths, ...paths] })
    return true
  }

  async function removePhoto(row: Envelope, path: string) {
    const current = mine.value.find(e => e.id === row.id) ?? row
    await saveTripRow('envelopes', { ...current, photo_paths: current.photo_paths.filter(p => p !== path) })
    const shot = data.camera_shots.find(s => s.storage_path === path)
    if (shot) await deleteRow('camera_shots', shot)
  }

  // ---- La última noche ----

  const revealOpen = computed(() => canReveal(today.value, data.trip?.end_date))
  /** Día por día, lo que contestaron todas. Vacío hasta la última noche. */
  const finalDays = computed(() => {
    if (!revealOpen.value) return []
    return [...assignment.value]
      .filter(([date]) => date <= today.value)
      .map(([date, by]) => {
        const rows = data.envelopes.filter(e => e.date === date && e.answered_at)
        const total = [...by.values()].flat().length
        return { date, rows, lost: Math.max(0, total - rows.length) }
      })
      .filter(d => d.rows.length || d.lost)
  })

  const localTime = (iso: string, date: string) => formatTime(iso, placeForDate(date)?.tz ?? 'UTC')

  return { assignment, mine, todays, pendingToday, history, open, answer, addPhotos, removePhoto, revealOpen, finalDays, localTime }
}
