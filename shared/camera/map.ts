/**
 * El mapa de cada ciudad con las fotos pinchadas.
 *
 * Sin librería de mapas: se arma una grilla de "mosaicos" de OpenStreetMap y se
 * pone cada foto en su lugar, calculando todo con la proyección de siempre
 * (Web Mercator, la misma que usan Google Maps y OSM).
 *
 * Acá adentro no hay nada del navegador, así que se puede testear solo.
 */

export const TILE = 256
/** Más cerca que esto no tiene sentido: el GPS del celular tiene unos metros de error. */
const MAX_ZOOM = 17
const MIN_ZOOM = 2

export interface Point {
  lat: number
  lon: number
}

export interface MiniMap {
  zoom: number
  /** Qué mosaicos pedir y dónde va cada uno dentro del lienzo. */
  tiles: { x: number; y: number; z: number; left: number; top: number }[]
  width: number
  height: number
  /** Dónde cae cada punto dentro del lienzo, en el mismo orden que vinieron. */
  pins: { left: number; top: number }[]
}

/** Coordenadas en píxeles del mundo entero a ese zoom. */
export function project(p: Point, zoom: number): { x: number; y: number } {
  const n = TILE * 2 ** zoom
  const lat = Math.max(-85.05112878, Math.min(85.05112878, p.lat))
  const sin = Math.sin((lat * Math.PI) / 180)
  return {
    x: ((p.lon + 180) / 360) * n,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * n,
  }
}

/** El zoom más cercano con el que todos los puntos entran en el lienzo. */
export function fitZoom(points: Point[], width: number, height: number, padding = 48): number {
  if (points.length < 2) return MAX_ZOOM
  for (let z = MAX_ZOOM; z > MIN_ZOOM; z--) {
    const xs = points.map(p => project(p, z).x)
    const ys = points.map(p => project(p, z).y)
    const w = Math.max(...xs) - Math.min(...xs)
    const h = Math.max(...ys) - Math.min(...ys)
    if (w <= width - 2 * padding && h <= height - 2 * padding) return z
  }
  return MIN_ZOOM
}

/**
 * Arma el mapa: elige el zoom, centra en las fotos y devuelve los mosaicos y
 * las posiciones. Si no hay ningún punto con GPS, devuelve null.
 */
export function miniMap(points: Point[], width = 768, height = 560): MiniMap | null {
  if (!points.length) return null
  const zoom = fitZoom(points, width, height)
  const pts = points.map(p => project(p, zoom))
  const centerX = (Math.min(...pts.map(p => p.x)) + Math.max(...pts.map(p => p.x))) / 2
  const centerY = (Math.min(...pts.map(p => p.y)) + Math.max(...pts.map(p => p.y))) / 2
  const originX = centerX - width / 2
  const originY = centerY - height / 2

  const count = 2 ** zoom
  const tiles: MiniMap['tiles'] = []
  for (let ty = Math.floor(originY / TILE); ty <= Math.floor((originY + height - 1) / TILE); ty++) {
    if (ty < 0 || ty >= count) continue // arriba del polo norte o abajo del sur: no hay mosaico
    for (let tx = Math.floor(originX / TILE); tx <= Math.floor((originX + width - 1) / TILE); tx++) {
      tiles.push({
        x: ((tx % count) + count) % count, // la vuelta al mundo por el meridiano 180
        y: ty,
        z: zoom,
        left: tx * TILE - originX,
        top: ty * TILE - originY,
      })
    }
  }

  return {
    zoom,
    tiles,
    width,
    height,
    pins: pts.map(p => ({ left: p.x - originX, top: p.y - originY })),
  }
}
