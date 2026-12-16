/** Que no se apague la pantalla a mitad de una partida. Si el celular no lo soporta, no pasa nada. */
export async function keepAwake(): Promise<() => void> {
  try {
    const lock = await navigator.wakeLock?.request('screen')
    return () => void lock?.release().catch(() => {})
  } catch {
    return () => {}
  }
}
