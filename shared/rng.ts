/**
 * Azar con semilla: con el mismo texto sale siempre la misma secuencia. Así los seis
 * celulares llegan al mismo reparto sin hablarse, aunque no haya señal.
 */
export type Rng = () => number

export function seeded(text: string): Rng {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(list: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

export function pick<T>(list: readonly T[], rng: Rng = Math.random): T {
  return list[Math.floor(rng() * list.length)]!
}

/**
 * Id fijo para "una fila por persona y por número" (sobre 2 del día, ronda 3 de la partida):
 * dos celulares de la misma persona arman el mismo id y no se duplica nada.
 */
export function slotId(baseUuid: string, memberUuid: string, slot: number): string {
  const n = (slot % 256).toString(16).padStart(2, '0')
  return `${baseUuid.slice(0, 14)}${n}${baseUuid.slice(16, 24)}${memberUuid.replace(/-/g, '').slice(-12)}`
}
