/**
 * De coordenadas a nombre de lugar, con Nominatim (OpenStreetMap): gratis y sin
 * API key, igual que el clima.
 *
 * Nominatim pide no pasarse de un pedido por segundo, así que van de a uno y en
 * fila. Solo se consulta con señal; sin señal la foto se queda con el GPS crudo
 * y el nombre se completa la próxima vez que haya wifi.
 */
import { cityOf, placeLabel, type ReversePlace } from '#shared/camera/place'

const ENDPOINT = 'https://nominatim.openstreetmap.org/reverse'
const GAP_MS = 1100

let queue: Promise<unknown> = Promise.resolve()

function inQueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn)
  queue = next.then(() => new Promise(r => setTimeout(r, GAP_MS)), () => new Promise(r => setTimeout(r, GAP_MS)))
  return next
}

export interface ResolvedPlace {
  label: string | null
  city: string | null
}

export async function reverseGeocode(lat: number, lon: number): Promise<ResolvedPlace | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null
  return inQueue(async () => {
    try {
      const url = new URL(ENDPOINT)
      url.search = new URLSearchParams({
        format: 'jsonv2',
        lat: String(lat),
        lon: String(lon),
        zoom: '18',
        'accept-language': 'es',
      }).toString()
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
      if (!res.ok) return null
      const p = (await res.json()) as ReversePlace
      return { label: placeLabel(p), city: cityOf(p) }
    } catch {
      return null // sin señal o Nominatim caído: se reintenta en otro momento
    }
  })
}

/** Dónde estoy ahora. El GPS funciona sin señal, así que esto anda en el medio de la nada. */
export function currentPosition(): Promise<{ lat: number; lon: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null)
  return new Promise(resolve => {
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 },
    )
  })
}
