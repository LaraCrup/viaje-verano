import { describe, expect, it } from 'vitest'
import { canReveal, daysOnTrip, nextToReveal, revealed, revealOrder, rollState, shotsOf } from './roll'

const w = { start: '2026-12-21', end: '2027-01-14' }

function shot(id: string, member_id: string, shot_at: string, revealed_at: string | null = null) {
  return { id, member_id, shot_at, revealed_at }
}

describe('rollo de la cámara', () => {
  it('no hay rollo antes de salir', () => {
    expect(daysOnTrip('2026-12-14', w)).toBe(0)
    const r = rollState('2026-12-14', w, 0)
    expect(r).toMatchObject({ days: 0, left: 0, canShoot: false })
  })

  it('el primer día ya trae una foto', () => {
    expect(daysOnTrip('2026-12-21', w)).toBe(1)
    expect(rollState('2026-12-21', w, 0)).toMatchObject({ days: 1, left: 1, canShoot: true })
  })

  it('las que no usás se acumulan', () => {
    // Cuarto día de viaje sin haber sacado ninguna: tiene las cuatro.
    expect(rollState('2026-12-24', w, 0).left).toBe(4)
    // Sacó dos: le quedan dos.
    expect(rollState('2026-12-24', w, 2).left).toBe(2)
  })

  it('al día se puede sacar más de una, pero no más de las que tenés', () => {
    const r = rollState('2026-12-24', w, 4)
    expect(r.left).toBe(0)
    expect(r.canShoot).toBe(false)
  })

  it('nunca da negativo', () => {
    expect(rollState('2026-12-21', w, 7).left).toBe(0)
  })

  it('al volver el rollo se cierra aunque hayan sobrado fotos', () => {
    const r = rollState('2027-01-20', w, 3)
    expect(r.days).toBe(25) // el viaje entero
    expect(r.left).toBe(22)
    expect(r.canShoot).toBe(false)
  })

  it('sin etapas cargadas todavía no se dispara', () => {
    expect(rollState('2026-12-21', null, 0).canShoot).toBe(false)
  })

  it('el rollo es de cada una: cuenta solo sus fotos', () => {
    const shots = [
      shot('a', 'lara', '2026-12-21T18:00:00Z'),
      shot('b', 'juli', '2026-12-21T19:00:00Z'),
      shot('c', 'lara', '2026-12-22T10:00:00Z'),
    ]
    const mine = shotsOf(shots, 'lara')
    expect(mine.map(s => s.id)).toEqual(['c', 'a']) // de la más nueva a la más vieja
    expect(rollState('2026-12-22', w, mine.length).left).toBe(0)
  })
})

describe('ceremonia del revelado', () => {
  const shots = [
    shot('c', 'lara', '2026-12-23T10:00:00Z'),
    shot('a', 'juli', '2026-12-21T18:00:00Z', '2027-01-14T22:00:00Z'),
    shot('b', 'lara', '2026-12-22T09:00:00Z'),
  ]

  it('se abren en el orden en que se sacaron, de todas mezcladas', () => {
    expect(revealOrder(shots).map(s => s.id)).toEqual(['a', 'b', 'c'])
  })

  it('la próxima es la más vieja sin revelar', () => {
    expect(nextToReveal(shots)?.id).toBe('b')
  })

  it('cuando están todas reveladas no queda ninguna', () => {
    const todas = shots.map(s => ({ ...s, revealed_at: '2027-01-14T22:00:00Z' }))
    expect(nextToReveal(todas)).toBeNull()
    expect(revealed(todas).map(s => s.id)).toEqual(['a', 'b', 'c'])
  })

  it('el álbum solo muestra las ya reveladas', () => {
    expect(revealed(shots).map(s => s.id)).toEqual(['a'])
  })

  it('empate de hora: desempata el id, así todos los celulares ven el mismo orden', () => {
    const iguales = [shot('z', 'juli', '2026-12-21T18:00:00Z'), shot('a', 'lara', '2026-12-21T18:00:00Z')]
    expect(revealOrder(iguales).map(s => s.id)).toEqual(['a', 'z'])
  })

  it('se destraba el último día del viaje del grupo, no antes', () => {
    expect(canReveal('2027-01-13', '2027-01-14')).toBe(false)
    expect(canReveal('2027-01-14', '2027-01-14')).toBe(true)
    expect(canReveal('2027-01-20', '2027-01-14')).toBe(true)
    expect(canReveal('2027-01-14', null)).toBe(false)
  })
})
