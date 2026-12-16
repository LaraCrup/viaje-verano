/**
 * Qué sobre le toca a cada una cada día.
 *
 * Se calcula igual en los seis celulares, sin servidor ni señal:
 * - el mismo día, dos personas nunca reciben el mismo;
 * - a una persona no le toca dos veces el mismo;
 * - las profundas se espacian y no se repite el tipo del día anterior;
 * - los de fecha fija les llegan a todas y reemplazan al del día.
 */
import { pick, seeded, shuffle } from '../rng'
import { CARD_BY_ID, DECK, type Card, type EnvelopeKind } from './deck'

export interface AssignDay {
  date: string
  /** Quiénes viajan ese día. */
  members: string[]
}

export interface AssignInput {
  seed: string
  days: AssignDay[]
  /** Último día en Israel: sale de las etapas. */
  israelEnd: string | null
}

/** Un sobre de un día. `from`: a partir de qué hora local se puede abrir. */
export interface Slot {
  cardId: number
  from: string
}

const WEIGHT: Record<Exclude<EnvelopeKind, 'fija'>, number> = {
  dia: 3, foto: 2, grupo: 2, puntaje: 1.5, profunda: 1.2, tonta: 1.5,
}
/** Días mínimos entre dos profundas para la misma persona. */
const DEEP_GAP = 4

export function fixedSlots(date: string, lastDay: string, input: Pick<AssignInput, 'israelEnd'>): Slot[] {
  const out: Slot[] = []
  if (date.endsWith('-12-31')) out.push({ cardId: 77, from: '16:00' })
  if (date.endsWith('-01-01')) out.push({ cardId: 78, from: '00:00' }, { cardId: 79, from: '08:00' })
  // Si es también su último día de viaje, va el de despedida en lugar del de Israel.
  if (date === input.israelEnd && date !== lastDay) out.push({ cardId: 80, from: '18:00' })
  if (date === lastDay) out.push({ cardId: 82, from: '00:00' })
  return out
}

/** fecha → persona → sobres de ese día. */
export function assignEnvelopes(input: AssignInput): Map<string, Map<string, Slot[]>> {
  const days = [...input.days].sort((a, b) => (a.date < b.date ? -1 : 1))
  const lastDay = new Map<string, string>()
  for (const d of days) for (const m of d.members) lastDay.set(m, d.date)

  const used = new Map<string, Set<number>>()
  const lastKind = new Map<string, EnvelopeKind>()
  const lastDeep = new Map<string, number>()
  const pool = DECK.filter(c => c.kind !== 'fija')
  const out = new Map<string, Map<string, Slot[]>>()

  days.forEach((day, i) => {
    const rng = seeded(`${input.seed}:${day.date}`)
    const today = new Set<number>()
    const byMember = new Map<string, Slot[]>()
    // El orden cambia cada día, para que no elija siempre primero la misma.
    for (const m of shuffle([...day.members].sort(), rng)) {
      const fixed = fixedSlots(day.date, lastDay.get(m)!, input)
      if (fixed.length) {
        byMember.set(m, fixed)
        lastKind.set(m, 'fija')
        continue
      }
      const mine = used.get(m) ?? new Set<number>()
      used.set(m, mine)
      const free = pool.filter(c => !mine.has(c.id) && !today.has(c.id))
      const ideal = free.filter(c =>
        c.kind !== lastKind.get(m)
        && !(c.kind === 'profunda' && i - (lastDeep.get(m) ?? -DEEP_GAP) < DEEP_GAP))
      const card = draw(ideal.length ? ideal : free, rng)
      if (!card) continue
      mine.add(card.id)
      today.add(card.id)
      lastKind.set(m, card.kind)
      if (card.kind === 'profunda') lastDeep.set(m, i)
      byMember.set(m, [{ cardId: card.id, from: '00:00' }])
    }
    out.set(day.date, byMember)
  })
  return out
}

/** Primero el tipo (con su peso) y después la carta, para que un tipo con muchas no tape al resto. */
function draw(cards: Card[], rng: () => number): Card | null {
  if (!cards.length) return null
  const kinds = [...new Set(cards.map(c => c.kind))] as (keyof typeof WEIGHT)[]
  let r = rng() * kinds.reduce((s, k) => s + WEIGHT[k], 0)
  const kind = kinds.find(k => (r -= WEIGHT[k]) < 0) ?? kinds[kinds.length - 1]!
  return pick(cards.filter(c => c.kind === kind), rng)
}

/**
 * Red de seguridad: si cambió el itinerario a mitad del viaje el reparto se recalcula y
 * podría tocarle uno que ya abrió. En ese caso se toma otro que nadie tenga hoy.
 */
export function withoutRepeat(cardId: number, openedBefore: Set<number>, takenToday: Set<number>): number {
  const card = CARD_BY_ID.get(cardId)
  if (!card || card.kind === 'fija' || !openedBefore.has(cardId)) return cardId
  const free = (c: Card) => c.kind !== 'fija' && !openedBefore.has(c.id) && !takenToday.has(c.id)
  return (DECK.find(c => c.kind === card.kind && free(c)) ?? DECK.find(free))?.id ?? cardId
}
