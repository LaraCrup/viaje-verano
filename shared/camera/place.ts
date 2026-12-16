/**
 * El nombre del lugar donde se sacó la foto.
 *
 * El GPS anda sin señal, así que el punto queda guardado en el momento del
 * disparo; el nombre se averigua después, con wifi, contra Nominatim (OpenStreetMap).
 * Si en ese punto no hay nada con nombre, se cae a la calle, al barrio y por
 * último a la ciudad: siempre queda algo para poner abajo de la foto.
 */

export interface ReverseAddress {
  road?: string
  pedestrian?: string
  neighbourhood?: string
  quarter?: string
  suburb?: string
  city?: string
  town?: string
  village?: string
  municipality?: string
  country?: string
}

export interface ReversePlace {
  name?: string
  category?: string
  type?: string
  address?: ReverseAddress
}

/** Cosas que tienen nombre pero no son un lugar donde estuviste (un desfibrilador, un poste). */
const NOT_A_PLACE = new Set(['emergency', 'barrier', 'traffic_calming', 'man_made', 'power', 'waste_basket', 'bench', 'street_lamp'])

export function cityOf(p: ReversePlace | null | undefined): string | null {
  const a = p?.address
  return a?.city || a?.town || a?.village || a?.municipality || null
}

/**
 * Qué se escribe abajo de la foto. Devuelve null si no se pudo averiguar nada
 * (ahí la app usa la ciudad de la etapa).
 */
export function placeLabel(p: ReversePlace | null | undefined): string | null {
  if (!p) return null
  const a = p.address ?? {}
  const named = p.name?.trim()
  if (named && !NOT_A_PLACE.has(p.category ?? '')) return named
  return a.road || a.pedestrian || a.quarter || a.neighbourhood || a.suburb || cityOf(p) || null
}

/** "Annette · Niza" — el punto y la ciudad, sin repetirse si son lo mismo. */
export function fullPlace(label: string | null, city: string | null): string | null {
  if (!label) return city
  if (!city || label === city) return label
  return `${label} · ${city}`
}
