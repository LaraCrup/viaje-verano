/** Lo que dejaron los juegos, para la última noche. */
export type GameId = 'impostor' | 'mimica' | 'headsup' | 'meme'

export const GAMES: Record<GameId, { label: string; emoji: string }> = {
  impostor: { label: 'El impostor', emoji: '🕵️' },
  mimica: { label: 'Mímica', emoji: '🎭' },
  headsup: { label: 'Heads Up', emoji: '🤯' },
  meme: { label: 'Make it Meme', emoji: '😂' },
}

export interface ResultLike {
  game: GameId
  scores: Record<string, number>
}

/** Las que ganaron una partida (puede haber empate; si nadie sumó, no ganó nadie). */
export function winners(scores: Record<string, number>): string[] {
  const max = Math.max(0, ...Object.values(scores))
  return max > 0 ? Object.keys(scores).filter(k => scores[k] === max) : []
}

export interface Standing { id: string; wins: number; played: number }

/** Tabla general por partidas ganadas: los puntos de un juego no se pueden comparar con los de otro. */
export function standings(results: ResultLike[]): Standing[] {
  const map = new Map<string, Standing>()
  const get = (id: string) => map.get(id) ?? map.set(id, { id, wins: 0, played: 0 }).get(id)!
  for (const r of results) {
    for (const id of Object.keys(r.scores)) get(id).played++
    for (const id of winners(r.scores)) get(id).wins++
  }
  return [...map.values()].sort((a, b) => b.wins - a.wins || a.played - b.played || (a.id < b.id ? -1 : 1))
}

/** La mejor marca en una sola partida de un juego. */
export function bestScore(results: ResultLike[], game: GameId): { id: string; score: number } | null {
  let best: { id: string; score: number } | null = null
  for (const r of results) {
    if (r.game !== game) continue
    for (const [id, score] of Object.entries(r.scores)) if (score > (best?.score ?? 0)) best = { id, score }
  }
  return best
}

/** Puntos del impostor: si la descubren suma el resto; si zafa, ella se lleva dos. */
export function impostorScores(players: string[], impostor: string, caught: boolean): Record<string, number> {
  return Object.fromEntries(players.map(p => [p, caught ? (p === impostor ? 0 : 1) : p === impostor ? 2 : 0]))
}
