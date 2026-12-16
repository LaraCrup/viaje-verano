import { describe, expect, it } from 'vitest'
import { cityOf, fullPlace, placeLabel } from './place'

describe('nombre del lugar de la foto', () => {
  it('usa el nombre del punto cuando lo hay', () => {
    const p = {
      name: 'Annette',
      category: 'amenity',
      type: 'restaurant',
      address: { road: 'Rue Halévy', suburb: 'Quartier Jean-Médecin', city: 'Niza', country: 'Francia' },
    }
    expect(placeLabel(p)).toBe('Annette')
    expect(cityOf(p)).toBe('Niza')
  })

  it('cae a la calle cuando el punto no tiene nombre', () => {
    // Caso real: el GPS del Coliseo pega en un desfibrilador sin nombre.
    const p = {
      name: '',
      category: 'emergency',
      type: 'defibrillator',
      address: { road: 'Piazza del Colosseo', quarter: 'Celio', city: 'Roma' },
    }
    expect(placeLabel(p)).toBe('Piazza del Colosseo')
  })

  it('ignora los puntos que no son lugares aunque tengan nombre', () => {
    const p = { name: 'Desfibrilador 12', category: 'emergency', address: { road: 'Via dei Fori', city: 'Roma' } }
    expect(placeLabel(p)).toBe('Via dei Fori')
  })

  it('si no hay calle usa el barrio y después la ciudad', () => {
    expect(placeLabel({ address: { quarter: 'Celio', city: 'Roma' } })).toBe('Celio')
    expect(placeLabel({ address: { city: 'Roma' } })).toBe('Roma')
  })

  it('sin nada, null (la app pone la ciudad de la etapa)', () => {
    expect(placeLabel(null)).toBeNull()
    expect(placeLabel({})).toBeNull()
    expect(cityOf({})).toBeNull()
  })

  it('la ciudad sale de cualquiera de los campos de OSM', () => {
    expect(cityOf({ address: { town: 'Cesarea' } })).toBe('Cesarea')
    expect(cityOf({ address: { village: 'Peki’in' } })).toBe('Peki’in')
    expect(cityOf({ address: { municipality: 'Niza' } })).toBe('Niza')
  })
})

describe('la línea de abajo de la foto', () => {
  it('junta punto y ciudad', () => {
    expect(fullPlace('Annette', 'Niza')).toBe('Annette · Niza')
  })

  it('no repite cuando el punto es la ciudad', () => {
    expect(fullPlace('Roma', 'Roma')).toBe('Roma')
  })

  it('aguanta que falte cualquiera de los dos', () => {
    expect(fullPlace(null, 'Roma')).toBe('Roma')
    expect(fullPlace('Annette', null)).toBe('Annette')
    expect(fullPlace(null, null)).toBeNull()
  })
})
