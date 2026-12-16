import { describe, expect, it } from 'vitest'
import { seeded } from '../rng'
import { groupSizes, spin, timesPicked, type SpinLike, type SpinMode } from './spin'

const SIX = ['a', 'b', 'c', 'd', 'e', 'f']

function play(mode: SpinMode, pool: string[], times: number, purpose = 'Quién paga', seed = 'x') {
  const rng = seeded(seed)
  const history: SpinLike[] = []
  for (let i = 0; i < times; i++) history.push({ mode, purpose, result: spin(mode, pool, purpose, history, rng) })
  return history
}

describe('ruleta', () => {
  it('no repite hasta que les tocó a todas', () => {
    for (let s = 0; s < 20; s++) {
      const h = play('una', SIX, 12, 'Quién paga', `s${s}`)
      expect(new Set(h.slice(0, 6).flatMap(x => x.result.flat())).size).toBe(6)
      expect(Object.values(timesPicked(h, 'quién paga ')).every(n => n === 2)).toBe(true)
    }
  })

  it('cada motivo lleva su propia cuenta', () => {
    const h: SpinLike[] = [{ mode: 'una', purpose: 'Quién elige', result: [['a']] }]
    expect(timesPicked(h, 'Quién paga')).toEqual({})
  })

  it('de a dos salen dos distintas', () => {
    for (const x of play('dos', SIX, 9)) expect(new Set(x.result[0]).size).toBe(2)
  })

  it('las duplas no se repiten mientras haya combinaciones nuevas', () => {
    for (let s = 0; s < 20; s++) {
      // 6 personas dan 15 duplas: 3 noches de a 2 siempre se pueden armar sin repetir.
      const pairs = play('grupos2', SIX, 3, 'Habitaciones', `s${s}`).flatMap(x => x.result.map(g => [...g].sort().join()))
      expect(new Set(pairs).size).toBe(9)
    }
  })

  it('en los grupos están todas una sola vez, y nadie queda sola', () => {
    for (const mode of ['grupos2', 'grupos3'] as const) for (const n of [4, 5, 6]) {
      const g = spin(mode, SIX.slice(0, n), 'x', [], seeded('z'))
      expect(g.flat().sort()).toEqual(SIX.slice(0, n))
      expect(Math.min(...g.map(x => x.length))).toBeGreaterThan(1)
      expect(g.length).toBeGreaterThan(1)
    }
  })

  it('tamaños', () => {
    expect(groupSizes(6, 2)).toEqual([2, 2, 2])
    expect(groupSizes(5, 2)).toEqual([3, 2])
    expect(groupSizes(6, 3)).toEqual([3, 3])
    expect(groupSizes(5, 3)).toEqual([3, 2])
    expect(groupSizes(4, 3)).toEqual([2, 2])
  })
})
