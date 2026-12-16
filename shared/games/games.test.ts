import { describe, expect, it } from 'vitest'
import { seeded, shuffle, slotId } from '../rng'
import { defaultBoxes, entryPoints, MAX_PASSES, memePhase, memeScores, parseTemplates, templateFor, waitingFor, type MemeGameLike } from './meme'
import { bestScore, impostorScores, standings, winners } from './scores'
import { createTiltDetector } from './tilt'
import { IMPOSTOR, HEADSUP, MIMICA } from './words'

describe('inclinar el celular', () => {
  it('adelante acierta, atrás pasa, y hay que volver al frente entre uno y otro', () => {
    const d = createTiltDetector()
    expect(d(90, 0)).toBeNull() // en la frente
    expect(d(170, 0)).toBe('acerto') // pantalla al piso
    expect(d(175, 0)).toBeNull() // sigue abajo: no cuenta dos veces
    expect(d(90, 0)).toBeNull()
    expect(d(10, 0)).toBe('paso') // pantalla al techo
  })
  it('también de costado', () => {
    const d = createTiltDetector()
    expect(d(0, 89)).toBeNull()
    expect(d(180, 20)).toBe('acerto')
    expect(d(0, -88)).toBeNull()
    expect(d(0, -20)).toBe('paso')
  })
  it('apoyado en la mesa antes de empezar no cuenta', () => {
    const d = createTiltDetector()
    expect(d(0, 0)).toBeNull()
    expect(d(180, 0)).toBeNull()
  })
  it('sin sensor no hace nada', () => expect(createTiltDetector()(null, null)).toBeNull())
})

const P = ['a', 'b', 'c']
const game = (o: Partial<MemeGameLike> = {}): MemeGameLike => ({ players: P, rounds: 3, round: 1, force: null, status: 'playing', ...o })
const entry = (m: string, round = 1) => ({ id: `e${round}${m}`, round, member_id: m })
const vote = (m: string, votes: Record<string, number>, round = 1) => ({ round, member_id: m, votes })

describe('make it meme', () => {
  it('avanza cuando mandaron todas', () => {
    expect(memePhase(game(), [entry('a'), entry('b')], [])).toBe('write')
    expect(memePhase(game(), P.map(p => entry(p)), [])).toBe('vote')
    expect(memePhase(game(), P.map(p => entry(p)), P.map(p => vote(p, {})))).toBe('results')
    expect(memePhase(game({ status: 'done' }), [], [])).toBe('done')
  })
  it('lo de una ronda no cuenta para la siguiente', () => {
    expect(memePhase(game({ round: 2 }), P.map(p => entry(p)), P.map(p => vote(p, {})))).toBe('write')
  })
  it('se puede seguir sin la que no tiene señal, y solo en esa ronda', () => {
    const e = [entry('a'), entry('b')]
    expect(memePhase(game({ force: { round: 1, phase: 'vote' } }), e, [])).toBe('vote')
    expect(memePhase(game({ force: { round: 1, phase: 'vote' } }), [], [])).toBe('results')
    expect(memePhase(game({ force: { round: 1, phase: 'results' } }), e, [])).toBe('results')
    expect(memePhase(game({ round: 2, force: { round: 1, phase: 'vote' } }), e, [])).toBe('write')
  })
  it('si hay un solo meme, su autora no tiene qué votar', () => {
    expect(memePhase(game({ force: { round: 1, phase: 'vote' } }), [entry('a')], [vote('b', {}), vote('c', {})])).toBe('results')
  })
  it('dice a quién se espera', () => {
    expect(waitingFor(game(), [entry('a')], [], 'write')).toEqual(['b', 'c'])
    expect(waitingFor(game(), [], [vote('b', {})], 'vote')).toEqual(['a', 'c'])
  })
  it('suma puntos sin contar el voto propio', () => {
    const entries = [entry('a'), entry('b'), entry('a', 2)]
    const votes = [vote('a', { e1a: 2, e1b: 1 }), vote('b', { e1a: 2 }), vote('c', { e1a: 1, e1b: 0 }), vote('c', { e2a: 2 }, 2)]
    expect(entryPoints(entries[0]!, votes)).toBe(3)
    expect(memeScores(P, entries, votes)).toEqual({ a: 5, b: 1, c: 0 })
  })
  it('en una ronda nunca aparece el mismo meme dos veces, ni pasando', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f']
    const t = Array.from({ length: 90 }, (_, i) => ({ id: String(i), name: '', url: '', w: 1, h: 1, boxes: 2 }))
    for (const round of [1, 2, 3]) {
      const ids = six.flatMap(m => Array.from({ length: MAX_PASSES + 1 }, (_, p) => templateFor(t, six, m, round, p)!.id))
      expect(new Set(ids).size).toBe(36)
    }
    expect(templateFor(t, six, 'otra', 1, 0)).toBeNull()
  })
  it('reparte los textos adentro de la imagen', () => {
    for (const n of [1, 2, 3, 4]) {
      const b = defaultBoxes(n)
      expect(b).toHaveLength(n)
      expect(b.every(x => x.y > 0 && x.y < 1)).toBe(true)
    }
  })
  it('lee la respuesta de imgflip y descarta lo raro', () => {
    const ok = { id: '1', name: 'Drake', url: 'https://i.imgflip.com/a.jpg', width: 10, height: 10, box_count: 2 }
    expect(parseTemplates({ success: true, data: { memes: [ok, { ...ok, url: 'http://otro.com/a.jpg' }, { ...ok, box_count: 7 }] } })).toHaveLength(1)
    expect(parseTemplates({ success: false })).toEqual([])
    expect(parseTemplates(null)).toEqual([])
  })
})

describe('puntajes', () => {
  it('ganadoras con empate y sin puntos', () => {
    expect(winners({ a: 3, b: 3, c: 1 })).toEqual(['a', 'b'])
    expect(winners({ a: 0 })).toEqual([])
  })
  it('tabla general por partidas ganadas', () => {
    const t = standings([{ game: 'headsup', scores: { a: 9, b: 2 } }, { game: 'impostor', scores: { a: 0, b: 2 } }, { game: 'meme', scores: { a: 3, b: 5 } }])
    expect(t).toEqual([{ id: 'b', wins: 2, played: 3 }, { id: 'a', wins: 1, played: 3 }])
  })
  it('mejor marca de un juego', () => {
    expect(bestScore([{ game: 'headsup', scores: { a: 4, b: 7 } }, { game: 'mimica', scores: { a: 9 } }], 'headsup')).toEqual({ id: 'b', score: 7 })
    expect(bestScore([], 'meme')).toBeNull()
  })
  it('impostor', () => {
    expect(impostorScores(P, 'a', true)).toEqual({ a: 0, b: 1, c: 1 })
    expect(impostorScores(P, 'a', false)).toEqual({ a: 2, b: 0, c: 0 })
  })
})

describe('mazos de palabras', () => {
  it('sin repetidas y con cantidad para todo el viaje', () => {
    for (const deck of [...HEADSUP, ...IMPOSTOR, ...MIMICA]) {
      expect(new Set(deck.words.map(w => w.toLowerCase())).size, deck.label).toBe(deck.words.length)
      expect(deck.words.length, deck.label).toBeGreaterThanOrEqual(20)
    }
    expect(HEADSUP).toHaveLength(5)
  })
})

describe('azar con semilla e ids', () => {
  it('misma semilla, mismo orden', () => {
    expect(shuffle(P, seeded('x'))).toEqual(shuffle(P, seeded('x')))
  })
  it('ids válidos y distintos por persona y número', () => {
    const base = '11111111-2222-4333-8444-555555555555'
    const ids = ['00000000-0000-4000-a000-000000000101', '00000000-0000-4000-a000-000000000102'].flatMap(m => [0, 1, 2].map(s => slotId(base, m, s)))
    expect(new Set(ids).size).toBe(6)
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  })
})
