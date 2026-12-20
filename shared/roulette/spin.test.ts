import { describe, expect, it } from 'vitest'
import { seeded } from '../rng'
import { groupSizes, spin } from './spin'

const SIX = ['a', 'b', 'c', 'd', 'e', 'f']

describe('ruleta', () => {
  it('es al azar: la misma puede salir dos veces seguidas, y salen todas parecido', () => {
    const rng = seeded('x')
    const results = Array.from({ length: 6000 }, () => spin('una', SIX, rng)[0]![0]!)
    expect(results.some((r, i) => i > 0 && r === results[i - 1])).toBe(true)
    for (const id of SIX) {
      const n = results.filter(r => r === id).length
      expect(n).toBeGreaterThan(850)
      expect(n).toBeLessThan(1150)
    }
  })

  it('en parejas y tríos están todas una sola vez, y nadie queda sola', () => {
    for (const mode of ['grupos2', 'grupos3'] as const) for (const n of [4, 5, 6]) {
      const g = spin(mode, SIX.slice(0, n), seeded('z'))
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
