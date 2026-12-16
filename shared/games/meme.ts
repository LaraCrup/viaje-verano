/**
 * Make it Meme. La etapa de la partida no se guarda: se deduce de lo que ya mandó cada
 * una. Así no hay un celular que "dirija" y ninguno se puede quedar en otra pantalla.
 */
export interface MemeTemplate {
  id: string
  name: string
  url: string
  w: number
  h: number
  boxes: number
}

export interface MemeBox {
  text: string
  /** Centro del texto, de 0 a 1. */
  x: number
  y: number
}

export interface MemeGameLike {
  players: string[]
  rounds: number
  round: number
  force: { round: number; phase: 'vote' | 'results' } | null
  status: 'playing' | 'done' | 'cancelled'
}
export interface MemeEntryLike { id: string; round: number; member_id: string }
export interface MemeVoteLike { round: number; member_id: string; votes: Record<string, number> }

export type MemePhase = 'write' | 'vote' | 'results' | 'done'

export const MAX_PASSES = 5
/** Más textos que esto no entran en la pantalla de un celular. */
export const MAX_BOXES = 4
export const VOTES = [
  { value: 2, label: 'Me gustó', emoji: '😂' },
  { value: 1, label: 'Normal', emoji: '😐' },
  { value: 0, label: 'No me gustó', emoji: '👎' },
] as const

export function memePhase(game: MemeGameLike, entries: MemeEntryLike[], votes: MemeVoteLike[]): MemePhase {
  if (game.status !== 'playing') return 'done'
  const forced = game.force?.round === game.round ? game.force.phase : null
  if (forced === 'results') return 'results'
  const round = entries.filter(e => e.round === game.round && game.players.includes(e.member_id))
  if (!forced && round.length < game.players.length) return 'write'
  // Vota la que tenga al menos un meme ajeno para votar.
  const voters = game.players.filter(p => round.some(e => e.member_id !== p))
  const voted = new Set(votes.filter(v => v.round === game.round).map(v => v.member_id))
  return voters.every(p => voted.has(p)) ? 'results' : 'vote'
}

/** A quiénes se espera en esta etapa. */
export function waitingFor(game: MemeGameLike, entries: MemeEntryLike[], votes: MemeVoteLike[], phase: MemePhase): string[] {
  const list = phase === 'write' ? entries : phase === 'vote' ? votes : null
  if (!list) return []
  const done = new Set(list.filter(x => x.round === game.round).map(x => x.member_id))
  return game.players.filter(p => !done.has(p))
}

/** Puntos de un meme. El voto propio no cuenta. */
export function entryPoints(entry: MemeEntryLike, votes: MemeVoteLike[]): number {
  return votes.reduce((s, v) => (v.round === entry.round && v.member_id !== entry.member_id ? s + (v.votes[entry.id] ?? 0) : s), 0)
}

export function memeScores(players: string[], entries: MemeEntryLike[], votes: MemeVoteLike[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(players.map(p => [p, 0]))
  for (const e of entries) if (e.member_id in out) out[e.member_id]! += entryPoints(e, votes)
  return out
}

/**
 * El meme que le toca a cada una según la ronda y cuántas veces pasó. Con el mazo mezclado,
 * en una misma ronda nunca le aparece a una el que tiene (o tuvo) otra.
 */
export function templateFor(templates: MemeTemplate[], players: string[], memberId: string, round: number, pass: number): MemeTemplate | null {
  const i = players.indexOf(memberId)
  if (i < 0 || !templates.length) return null
  const n = players.length
  return templates[((round - 1) * n * (MAX_PASSES + 1) + pass * n + i) % templates.length]!
}

/** Dónde arranca cada texto (después se puede arrastrar): repartidos de arriba a abajo. */
export function defaultBoxes(count: number): MemeBox[] {
  const n = Math.max(1, count)
  return Array.from({ length: n }, (_, i) => ({ text: '', x: 0.5, y: n === 1 ? 0.88 : 0.12 + (0.76 * i) / (n - 1) }))
}

/** Respuesta de api.imgflip.com/get_memes → solo lo que hace falta. */
export function parseTemplates(json: any): MemeTemplate[] {
  const memes = json?.success ? json.data?.memes : null
  if (!Array.isArray(memes)) return []
  return memes
    .filter(m => m?.id && /^https:\/\/i\.imgflip\.com\//.test(m.url) && m.width > 0 && m.height > 0)
    .map(m => ({ id: String(m.id), name: String(m.name), url: m.url, w: m.width, h: m.height, boxes: Number(m.box_count) || 2 }))
    .filter(m => m.boxes <= MAX_BOXES)
}
