/**
 * La ruleta: el sorteo se hace en el celular de la que gira y viaja con la hora exacta en
 * que se tiene que mostrar, así a las seis les aparece el resultado a la vez.
 */
import type { RouletteSpin } from '#shared/types/domain'
import { spin, type SpinMode } from '#shared/roulette/spin'

/** Lo que gira antes de frenar: alcanza para que el sorteo les llegue a todas. */
const SPIN_MS = 5000
/** Si se abre la app un ratito después, el resultado todavía se muestra. */
const LIVE_MS = 25_000

const dismissed = ref(new Set<string>())

export function useRoulette() {
  const { data, me } = useTripData()
  const scope = useScope()
  const { today } = useNow()

  const history = computed(() => data.roulette_spins)

  async function go(mode: SpinMode, pool: string[], purpose: string) {
    await saveTripRow('roulette_spins', {
      mode,
      purpose,
      pool,
      result: spin(mode, pool, purpose, history.value),
      spun_by: me.value?.id ?? null,
      reveal_at: new Date(Date.now() + SPIN_MS).toISOString(),
    })
  }

  /** El sorteo que está girando (o recién frenó) y le toca ver a este celular. */
  function live(nowMs: number): RouletteSpin | null {
    const s = history.value.find(x => {
      const left = Date.parse(x.reveal_at) - nowMs
      return left > -LIVE_MS && left < 60_000 && !dismissed.value.has(x.id)
    })
    if (!s || !me.value) return null
    const here = s.pool.includes(me.value.id) || s.spun_by === me.value.id || scope.membersOnDate(today.value).some(m => m.id === me.value!.id)
    return here ? s : null
  }

  function dismiss(id: string) {
    dismissed.value = new Set([...dismissed.value, id])
  }

  return { history, go, live, dismiss }
}
