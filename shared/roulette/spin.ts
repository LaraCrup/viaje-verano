/**
 * La ruleta. El azar es de verdad, pero con memoria: no vuelve a tocarle a una hasta que
 * les tocó a todas, y los grupos se arman con las que menos veces estuvieron juntas.
 */
import { shuffle, type Rng } from '../rng'

export type SpinMode = 'una' | 'dos' | 'grupos2' | 'grupos3'

export interface SpinLike {
  mode: SpinMode
  purpose: string
  result: string[][]
}

/** La pantalla hoy sortea siempre a una y con un solo motivo. */
export const SPIN_PURPOSE = 'Ruleta'

export const isGroups = (m: SpinMode) => m === 'grupos2' || m === 'grupos3'
const samePurpose = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Cuántas veces le tocó a cada una para esto mismo ("Quién paga"). */
export function timesPicked(history: SpinLike[], purpose: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of history) {
    if (isGroups(s.mode) || !samePurpose(s.purpose, purpose)) continue
    for (const id of s.result.flat()) out[id] = (out[id] ?? 0) + 1
  }
  return out
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** Cuántas veces estuvo junta cada dupla, en cualquier sorteo de grupos. */
export function timesTogether(history: SpinLike[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const s of history) {
    if (!isGroups(s.mode)) continue
    for (const g of s.result) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const k = pairKey(g[i]!, g[j]!)
      out.set(k, (out.get(k) ?? 0) + 1)
    }
  }
  return out
}

/** Tamaños parejos y sin dejar a nadie sola: 5 de a 2 → [3, 2]; 4 de a 3 → [2, 2]. */
export function groupSizes(n: number, size: 2 | 3): number[] {
  const groups = Math.max(1, size === 2 ? Math.floor(n / 2) : Math.ceil(n / 3))
  return Array.from({ length: groups }, (_, i) => Math.floor(n / groups) + (i < n % groups ? 1 : 0))
}

function pickFew(pool: string[], n: number, times: Record<string, number>, rng: Rng): string[] {
  // Se mezcla y después se ordena por veces: entre las que están empatadas decide el azar.
  return shuffle(pool, rng).sort((a, b) => (times[a] ?? 0) - (times[b] ?? 0)).slice(0, n)
}

function makeGroups(pool: string[], size: 2 | 3, together: Map<string, number>, rng: Rng): string[][] {
  const sizes = groupSizes(pool.length, size)
  let best: string[][] = []
  let bestCost = Infinity
  for (let t = 0; t < 300 && bestCost > 0; t++) {
    const order = shuffle(pool, rng)
    let at = 0
    let cost = 0
    const groups = sizes.map(s => order.slice(at, (at += s)))
    for (const g of groups) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      cost += (together.get(pairKey(g[i]!, g[j]!)) ?? 0) ** 2
    }
    if (cost < bestCost) {
      best = groups
      bestCost = cost
    }
  }
  return best
}

export function spin(mode: SpinMode, pool: string[], purpose: string, history: SpinLike[], rng: Rng = Math.random): string[][] {
  if (isGroups(mode)) return makeGroups(pool, mode === 'grupos2' ? 2 : 3, timesTogether(history), rng)
  return [pickFew(pool, mode === 'una' ? 1 : 2, timesPicked(history, purpose), rng)]
}
