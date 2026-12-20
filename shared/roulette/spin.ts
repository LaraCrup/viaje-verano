/**
 * La ruleta. Siempre al azar: lo que salió antes no cambia lo que sale ahora.
 */
import { shuffle, type Rng } from '../rng'

/** 'dos' ya no se ofrece, pero puede haber sorteos viejos guardados así. */
export type SpinMode = 'una' | 'dos' | 'grupos2' | 'grupos3'

export interface SpinLike {
  mode: SpinMode
  result: string[][]
}

/** La base pide un motivo; la pantalla ya no lo pregunta. */
export const SPIN_PURPOSE = 'Ruleta'

export const isGroups = (m: SpinMode) => m === 'grupos2' || m === 'grupos3'

/** Cuántas veces salió cada una (solo para el Wrapped, no influye en el sorteo). */
export function timesPicked(history: SpinLike[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of history) {
    if (isGroups(s.mode)) continue
    for (const id of s.result.flat()) out[id] = (out[id] ?? 0) + 1
  }
  return out
}

/** Tamaños parejos y sin dejar a nadie sola: 5 de a 2 → [3, 2]; 4 de a 3 → [2, 2]. */
export function groupSizes(n: number, size: 2 | 3): number[] {
  const groups = Math.max(1, size === 2 ? Math.floor(n / 2) : Math.ceil(n / 3))
  return Array.from({ length: groups }, (_, i) => Math.floor(n / groups) + (i < n % groups ? 1 : 0))
}

export function spin(mode: SpinMode, pool: string[], rng: Rng = Math.random): string[][] {
  const order = shuffle(pool, rng)
  if (!isGroups(mode)) return [order.slice(0, mode === 'una' ? 1 : 2)]
  let at = 0
  return groupSizes(pool.length, mode === 'grupos2' ? 2 : 3).map(s => order.slice(at, (at += s)))
}
