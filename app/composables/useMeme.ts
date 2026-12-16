/** Make it Meme: la partida en curso y lo que puede hacer cada celular. Solo con señal. */
import type { MemeEntry, MemeGame } from '#shared/types/domain'
import {
  entryPoints, MAX_PASSES, memePhase, memeScores, parseTemplates, templateFor, waitingFor, type MemeBox, type MemeTemplate,
} from '#shared/games/meme'
import { shuffle, slotId } from '#shared/rng'

const API = 'https://api.imgflip.com/get_memes'

async function fetchTemplates(): Promise<MemeTemplate[]> {
  const res = await fetch(API, { signal: AbortSignal.timeout(12_000) })
  return parseTemplates(await res.json())
}

export function useMeme() {
  const { data, me } = useTripData()
  const { results, saveResult } = useGames()

  const game = computed<MemeGame | null>(() => data.meme_games.find(g => g.status === 'playing' && !!me.value && g.players.includes(me.value.id)) ?? null)
  const entriesOf = (g: MemeGame) => data.meme_entries.filter(e => e.game_id === g.id)
  const votesOf = (g: MemeGame) => data.meme_votes.filter(v => v.game_id === g.id)

  const entries = computed(() => (game.value ? entriesOf(game.value) : []))
  const votes = computed(() => (game.value ? votesOf(game.value) : []))
  const phase = computed(() => (game.value ? memePhase(game.value, entries.value, votes.value) : null))
  const waiting = computed(() => (game.value && phase.value ? waitingFor(game.value, entries.value, votes.value, phase.value) : []))
  const roundEntries = computed(() => entries.value.filter(e => e.round === game.value?.round))
  const myEntry = computed(() => roundEntries.value.find(e => e.member_id === me.value?.id) ?? null)
  const myVote = computed(() => votes.value.find(v => v.round === game.value?.round && v.member_id === me.value?.id) ?? null)
  const scores = computed(() => (game.value ? memeScores(game.value.players, entries.value, votes.value) : {}))
  const points = (e: MemeEntry) => entryPoints(e, data.meme_votes.filter(v => v.game_id === e.game_id))

  async function create(players: string[]) {
    const templates = shuffle(await fetchTemplates())
    if (templates.length < players.length * (MAX_PASSES + 1)) throw new Error('No llegaron los memes. Probá de nuevo.')
    await saveRow('meme_games', { host_id: me.value!.id, players, rounds: 3, templates, round: 1, force: null, status: 'playing' })
  }

  const myTemplate = (pass: number) => (game.value && me.value ? templateFor(game.value.templates, game.value.players, me.value.id, game.value.round, pass) : null)

  async function submit(template: MemeTemplate, boxes: MemeBox[], passes: number) {
    const g = game.value
    if (!g || !me.value) return
    await saveRow('meme_entries', { id: slotId(g.id, me.value.id, g.round), game_id: g.id, round: g.round, member_id: me.value.id, template, boxes, passes })
  }
  async function vote(v: Record<string, number>) {
    const g = game.value
    if (!g || !me.value) return
    await saveRow('meme_votes', { id: slotId(g.id, me.value.id, g.round), game_id: g.id, round: g.round, member_id: me.value.id, votes: v })
  }

  /** Seguir sin las que faltan (se quedaron sin señal, se durmieron). */
  async function skipWaiting() {
    const g = game.value
    if (!g || (phase.value !== 'write' && phase.value !== 'vote')) return
    await saveRow('meme_games', { ...g, force: { round: g.round, phase: phase.value === 'write' ? 'vote' : 'results' } })
  }

  async function next() {
    const g = game.value
    if (!g || phase.value !== 'results') return
    if (g.round < g.rounds) {
      await saveRow('meme_games', { ...g, round: g.round + 1 })
      return
    }
    const final = { ...scores.value }
    await saveRow('meme_games', { ...g, status: 'done' })
    // El id es el de la partida: si dos la terminan a la vez, queda una sola vez.
    if (Object.values(final).some(n => n > 0) && !results.value.some(r => r.id === g.id)) await saveResult('meme', final, {}, g.id)
  }

  async function cancel() {
    if (game.value) await saveRow('meme_games', { ...game.value, status: 'cancelled' })
  }

  /** Los memes más votados de todo el viaje. */
  const hallOfFame = computed(() =>
    data.meme_entries
      .filter(e => data.meme_games.find(g => g.id === e.game_id)?.status === 'done')
      .map(e => ({ entry: e, points: points(e) }))
      .filter(x => x.points > 0)
      .sort((a, b) => b.points - a.points),
  )

  return { game, phase, waiting, entries, roundEntries, myEntry, myVote, scores, points, create, myTemplate, submit, vote, skipWaiting, next, cancel, hallOfFame, entriesOf }
}
