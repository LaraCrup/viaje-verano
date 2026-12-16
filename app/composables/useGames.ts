/** Partidas: lo que sale de cada juego queda guardado para la última noche. */
import type { GameResult } from '#shared/types/domain'
import { canReveal } from '#shared/camera/roll'
import type { GameId } from '#shared/games/scores'
import type { WordDeck } from '#shared/games/words'
import { shuffle } from '#shared/rng'

const KEY = 'viaje-palabras'

/** Palabras que ya salieron en este celular, para no repetir en todo el viaje. */
function readUsed(): Record<string, string[]> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}

/** Las palabras del mazo mezcladas, con las que ya salieron al final. */
export function freshWords(game: GameId, deck: WordDeck): string[] {
  const used = new Set(readUsed()[`${game}:${deck.id}`] ?? [])
  return [...shuffle(deck.words.filter(w => !used.has(w))), ...shuffle(deck.words.filter(w => used.has(w)))]
}

export function markUsed(game: GameId, deck: WordDeck, words: string[]) {
  const all = readUsed()
  const key = `${game}:${deck.id}`
  const next = [...new Set([...(all[key] ?? []), ...words])]
  // Cuando salieron todas, el mazo arranca de nuevo, dejando para el final las que recién salieron.
  all[key] = next.length >= deck.words.length ? words : next
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* sin storage: puede repetir */
  }
}

export function useGames() {
  const { data } = useTripData()
  const scope = useScope()
  const { today } = useNow()

  const results = computed(() => data.game_results as GameResult[])
  /** La tabla general se abre la última noche, como todo lo demás. */
  const revealOpen = computed(() => canReveal(today.value, data.trip?.end_date))
  /** Las que están hoy (antes o después del viaje, todas). */
  const players = computed(() => {
    const here = scope.membersOnDate(today.value)
    return here.length ? here : data.members
  })

  async function saveResult(game: GameId, scores: Record<string, number>, detail: Record<string, unknown>, id?: string) {
    await saveTripRow('game_results', { ...(id ? { id } : {}), game, date: today.value, players: Object.keys(scores), scores, detail })
  }

  return { results, revealOpen, players, saveResult }
}
