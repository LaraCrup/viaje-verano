/** Sonidos cortos de los juegos: con el celular en la frente no se ve la pantalla. */
let ctx: AudioContext | null = null

/** Hay que llamarlo desde un toque: si no, el iPhone no deja sonar nada. */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext()
    void ctx.resume()
  } catch {
    ctx = null
  }
}

export function beep(kind: 'ok' | 'pass' | 'tick' | 'end') {
  if (!ctx || ctx.state !== 'running') return
  const [from, to, secs] = { ok: [660, 990, 0.18], pass: [330, 220, 0.18], tick: [520, 520, 0.07], end: [440, 180, 0.7] }[kind] as [number, number, number]
  const t = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.setValueAtTime(from, t)
  osc.frequency.exponentialRampToValueAtTime(to, t + secs)
  gain.gain.setValueAtTime(0.25, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + secs)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + secs)
}
