/**
 * El rollo de la cámara descartable.
 *
 * - Te toca una foto por cada día que estés en el viaje (según tus etapas).
 * - Las que no usás no se pierden: se acumulan. Si pasaste tres días sin sacar
 *   ninguna, el cuarto día tenés cuatro.
 * - Antes de salir no hay rollo, y después de volver ya no se dispara.
 * - El revelado es una sola ceremonia colectiva: las fotos se abren en el orden
 *   en que se sacaron, sin importar de quién sean.
 */
import { daysBetween } from '../time/trip'

export interface ShotLike {
  id: string
  member_id: string
  shot_at: string
  revealed_at: string | null
}

export interface RollState {
  /** Días de viaje transcurridos (incluido hoy). */
  days: number
  /** Fotos ya sacadas. */
  used: number
  /** Cuántas te quedan para usar hoy. */
  left: number
  /** Si hoy se puede disparar. */
  canShoot: boolean
}

/** Cuántas fotos te habilitó el viaje hasta hoy (0 antes de salir, el total al volver). */
export function daysOnTrip(today: string, window: { start: string; end: string }): number {
  if (today < window.start) return 0
  const last = today > window.end ? window.end : today
  return daysBetween(window.start, last) + 1
}

export function rollState(today: string, window: { start: string; end: string } | null, used: number): RollState {
  if (!window) return { days: 0, used, left: 0, canShoot: false }
  const days = daysOnTrip(today, window)
  const left = Math.max(0, days - used)
  // Terminado el viaje el rollo se cierra: lo que sobró queda sin usar.
  const during = today >= window.start && today <= window.end
  return { days, used, left, canShoot: during && left > 0 }
}

/** Las de una persona, de la más nueva a la más vieja. */
export function shotsOf<T extends ShotLike>(shots: T[], memberId: string): T[] {
  return shots.filter(s => s.member_id === memberId).sort((a, b) => (a.shot_at < b.shot_at ? 1 : -1))
}

/** Orden de la ceremonia: cronológico, todas mezcladas. */
export function revealOrder<T extends ShotLike>(shots: T[]): T[] {
  return [...shots].sort((a, b) => (a.shot_at < b.shot_at ? -1 : a.shot_at > b.shot_at ? 1 : a.id < b.id ? -1 : 1))
}

/** La próxima foto sin revelar, o null si ya se abrieron todas. */
export function nextToReveal<T extends ShotLike>(shots: T[]): T | null {
  return revealOrder(shots).find(s => !s.revealed_at) ?? null
}

export function revealed<T extends ShotLike>(shots: T[]): T[] {
  return revealOrder(shots).filter(s => s.revealed_at)
}

/**
 * Cuándo se abre el sobre: la ceremonia es de todas juntas, así que se destraba
 * el último día del viaje del grupo (no el de cada una), para no espoilearle el
 * final a la que todavía está viajando.
 */
export function canReveal(today: string, tripEnd: string | null | undefined): boolean {
  return !!tripEnd && today >= tripEnd
}
