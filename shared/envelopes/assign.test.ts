import { describe, expect, it } from 'vitest'
import { dateRange } from '../time/trip'
import { assignEnvelopes, withoutRepeat, type AssignInput } from './assign'
import { CARD_BY_ID, DECK } from './deck'

const ALL = ['wile', 'lara', 'juli', 'ivi', 'meli', 'solcha']
const input = (seed = 'viaje'): AssignInput => ({
  seed,
  israelEnd: '2027-01-01',
  days: dateRange('2026-12-21', '2027-01-14').map(date => ({
    date,
    members: ALL.filter(m => !(m === 'meli' && date > '2027-01-01') && !(m === 'solcha' && date > '2027-01-10')),
  })),
})
const cardsOf = (r: ReturnType<typeof assignEnvelopes>, m: string) =>
  [...r.entries()].map(([date, by]) => ({ date, cards: (by.get(m) ?? []).map(s => CARD_BY_ID.get(s.cardId)!) }))

describe('mazo', () => {
  it('58 cartas con id único', () => {
    expect(DECK).toHaveLength(58)
    expect(CARD_BY_ID.size).toBe(58)
  })
})

describe('reparto de sobres', () => {
  // Muchas semillas: las reglas tienen que valer siempre, no en un sorteo con suerte.
  const runs = Array.from({ length: 60 }, (_, i) => assignEnvelopes(input(`s${i}`)))

  it('es el mismo en todos los celulares, sin importar el orden en que lleguen los datos', () => {
    const shuffled = input()
    shuffled.days = [...shuffled.days].reverse().map(d => ({ ...d, members: [...d.members].reverse() }))
    const plain = (r: ReturnType<typeof assignEnvelopes>) => [...r].map(([d, m]) => [d, [...m].sort()])
    expect(plain(assignEnvelopes(shuffled))).toEqual(plain(assignEnvelopes(input())))
  })

  it('cada una recibe algo todos los días que viaja, y nada después', () => {
    for (const r of runs) {
      for (const d of input().days) for (const m of ALL) expect(!!r.get(d.date)!.get(m)?.length).toBe(d.members.includes(m))
    }
  })

  it('el mismo día no hay dos iguales (salvo los de fecha fija)', () => {
    for (const r of runs) for (const by of r.values()) {
      const ids = [...by.values()].flat().map(s => s.cardId).filter(id => CARD_BY_ID.get(id)!.kind !== 'fija')
      expect(new Set(ids).size).toBe(ids.length)
    }
  })

  it('a una persona no le toca dos veces el mismo', () => {
    for (const r of runs) for (const m of ALL) {
      const ids = cardsOf(r, m).flatMap(x => x.cards.map(c => c.id))
      expect(new Set(ids).size).toBe(ids.length)
    }
  })

  it('sin repetir tipo y con las profundas espaciadas', () => {
    for (const r of runs) for (const m of ALL) {
      let prev = ''
      let deep = -99
      cardsOf(r, m).forEach(({ cards }, i) => {
        for (const c of cards) {
          if (c.kind === 'fija') continue
          expect(c.kind).not.toBe(prev)
          if (c.kind === 'profunda') {
            expect(i - deep).toBeGreaterThanOrEqual(4)
            deep = i
          }
        }
        prev = cards[0]?.kind ?? ''
      })
    }
  })

  it('los de fecha fija caen donde tienen que caer', () => {
    const r = runs[0]!
    const ids = (date: string, m: string) => r.get(date)!.get(m)!.map(s => s.cardId)
    expect(ids('2026-12-31', 'lara')).toEqual([77])
    expect(ids('2027-01-01', 'lara')).toEqual([78, 79, 80])
    expect(ids('2027-01-14', 'lara')).toEqual([82])
    // Meli se vuelve desde Israel y Solcha desde Niza: se despiden ese día.
    expect(ids('2027-01-01', 'meli')).toEqual([78, 79, 82])
    expect(ids('2027-01-10', 'solcha')).toEqual([82])
  })
})

describe('sin repetir si cambió el itinerario', () => {
  it('deja el que toca si nunca lo abrió', () => expect(withoutRepeat(5, new Set([1]), new Set())).toBe(5))
  it('busca otro del mismo tipo, que nadie tenga hoy', () => {
    const id = withoutRepeat(1, new Set([1, 2]), new Set([3]))
    expect([1, 2, 3]).not.toContain(id)
    expect(CARD_BY_ID.get(id)!.kind).toBe('dia')
  })
})
