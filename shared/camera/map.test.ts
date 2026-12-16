import { describe, expect, it } from 'vitest'
import { fitZoom, miniMap, project, TILE } from './map'

const COLISEO = { lat: 41.8902, lon: 12.4922 }
const VATICANO = { lat: 41.9022, lon: 12.4539 }
const NIZA = { lat: 43.6961, lon: 7.2655 }

describe('proyección del mapa', () => {
  it('el centro del mundo cae en el medio', () => {
    const p = project({ lat: 0, lon: 0 }, 0)
    expect(p.x).toBeCloseTo(TILE / 2)
    expect(p.y).toBeCloseTo(TILE / 2)
  })

  it('más al este es más a la derecha, más al norte es más arriba', () => {
    const roma = project(COLISEO, 12)
    const niza = project(NIZA, 12)
    expect(roma.x).toBeGreaterThan(niza.x) // Roma está al este de Niza
    expect(roma.y).toBeGreaterThan(niza.y) // y más al sur, o sea más abajo
  })

  it('no explota en los polos', () => {
    expect(Number.isFinite(project({ lat: 90, lon: 0 }, 5).y)).toBe(true)
    expect(Number.isFinite(project({ lat: -90, lon: 0 }, 5).y)).toBe(true)
  })
})

describe('encuadre', () => {
  it('una sola foto se muestra bien de cerca', () => {
    expect(fitZoom([COLISEO], 768, 560)).toBe(17)
  })

  it('dos puntos lejos obligan a alejarse', () => {
    const cerca = fitZoom([COLISEO, VATICANO], 768, 560)
    const lejos = fitZoom([COLISEO, NIZA], 768, 560)
    expect(lejos).toBeLessThan(cerca)
  })

  it('todos los puntos entran en el lienzo', () => {
    const m = miniMap([COLISEO, VATICANO], 768, 560)!
    for (const pin of m.pins) {
      expect(pin.left).toBeGreaterThanOrEqual(0)
      expect(pin.left).toBeLessThanOrEqual(768)
      expect(pin.top).toBeGreaterThanOrEqual(0)
      expect(pin.top).toBeLessThanOrEqual(560)
    }
  })
})

describe('mosaicos', () => {
  it('sin fotos con GPS no hay mapa', () => {
    expect(miniMap([])).toBeNull()
  })

  it('cubre todo el lienzo y nada queda sin mosaico', () => {
    const m = miniMap([COLISEO, VATICANO], 768, 560)!
    expect(m.tiles.length).toBeGreaterThan(0)
    const right = Math.max(...m.tiles.map(t => t.left + TILE))
    const bottom = Math.max(...m.tiles.map(t => t.top + TILE))
    expect(Math.min(...m.tiles.map(t => t.left))).toBeLessThanOrEqual(0)
    expect(Math.min(...m.tiles.map(t => t.top))).toBeLessThanOrEqual(0)
    expect(right).toBeGreaterThanOrEqual(m.width)
    expect(bottom).toBeGreaterThanOrEqual(m.height)
  })

  it('los mosaicos existen de verdad (dentro del mundo)', () => {
    const m = miniMap([COLISEO], 768, 560)!
    const count = 2 ** m.zoom
    for (const t of m.tiles) {
      expect(t.x).toBeGreaterThanOrEqual(0)
      expect(t.x).toBeLessThan(count)
      expect(t.y).toBeGreaterThanOrEqual(0)
      expect(t.y).toBeLessThan(count)
    }
  })

  it('una foto queda centrada', () => {
    const m = miniMap([COLISEO], 768, 560)!
    expect(m.pins[0]!.left).toBeCloseTo(384)
    expect(m.pins[0]!.top).toBeCloseTo(280)
  })
})
