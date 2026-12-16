/**
 * Heads Up: el celular va en la frente, con la pantalla hacia las demás.
 *
 * En vez de mirar beta o gamma sueltos (que saltan cuando el celular está parado de
 * costado), se calcula hacia dónde apunta la pantalla: 1 = al techo, 0 = al frente,
 * −1 = al piso. Anda igual con el celular vertical u horizontal.
 */
export type Tilt = 'acerto' | 'paso'

export function screenFacing(beta: number, gamma: number): number {
  const rad = Math.PI / 180
  return Math.cos(beta * rad) * Math.cos(gamma * rad)
}

const TRIGGER = 0.6
const REST = 0.35

/** Da un gesto por inclinación: hay que volver al frente para que cuente otro. */
export function createTiltDetector() {
  // Arranca desarmado: si el celular está apoyado en la mesa no tiene que contar nada.
  let armed = false
  return (beta: number | null, gamma: number | null): Tilt | null => {
    if (beta == null || gamma == null) return null
    const z = screenFacing(beta, gamma)
    if (Math.abs(z) < REST) {
      armed = true
      return null
    }
    if (!armed || Math.abs(z) < TRIGGER) return null
    armed = false
    return z < 0 ? 'acerto' : 'paso'
  }
}
