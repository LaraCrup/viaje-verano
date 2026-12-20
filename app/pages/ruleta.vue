<script setup lang="ts">
// Ruleta: se elige entre quiénes y si sale una o las divide en parejas o tríos. Siempre al azar.
import type { SpinMode } from '#shared/roulette/spin'

const { data, me, memberById } = useTripData()
const scope = useScope()
const { today } = useNow()
const { history, go, live } = useRoulette()
const { show } = useToast()

const here = computed(() => {
  const m = scope.membersOnDate(today.value)
  return m.length ? m : data.members
})
const pool = ref<string[]>([])
watch(here, list => (pool.value = list.map(m => m.id)), { immediate: true })

const MODES: { value: SpinMode; label: string; min: number }[] = [
  { value: 'una', label: 'Que salga una', min: 2 },
  { value: 'grupos2', label: 'En parejas', min: 4 },
  { value: 'grupos3', label: 'En tríos', min: 4 },
]
const mode = ref<SpinMode>('una')
const min = computed(() => MODES.find(m => m.value === mode.value)!.min)
const ready = computed(() => pool.value.length >= min.value)

const spinning = ref(false)
async function spinIt() {
  if (!ready.value || spinning.value) return
  spinning.value = true
  haptic('success')
  try {
    await go(mode.value, pool.value)
    if (!navigator.onLine) show('Sin señal: a las demás les llega cuando vuelva.', 'info')
  } finally {
    setTimeout(() => (spinning.value = false), 1500)
  }
}

// El que está girando no se muestra en el historial hasta que frena.
const past = computed(() => history.value.filter(s => s.id !== live(Date.now())?.id).slice(0, 12))
const names = (ids: string[]) => ids.map(id => memberById.value.get(id)?.name ?? '¿?').join(ids.length > 2 ? ', ' : ' y ')
const when = (iso: string) => new Date(iso).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
async function remove(s: (typeof data.roulette_spins)[number]) {
  await deleteRow('roulette_spins', s)
  show('Sorteo borrado', 'info', { label: 'Deshacer', run: () => void restoreRow('roulette_spins', s) })
}
</script>

<template>
  <div>
    <PageHeader title="Ruleta" back="/mas" sticker="confetti" />

    <section class="card">
      <MemberPicker v-model="pool" :members="here" multiple label="¿Entre quiénes?" :me-first="me?.id" />

      <fieldset class="mt-4">
        <legend class="field-label">¿Cómo?</legend>
        <div class="flex flex-wrap gap-2">
          <button v-for="m in MODES" :key="m.value" type="button" class="chip" :aria-pressed="mode === m.value" @click="mode = m.value">{{ m.label }}</button>
        </div>
      </fieldset>
      <p v-if="!ready" class="mt-2 text-[13px] font-semibold text-warn">Hacen falta al menos {{ min }}.</p>

      <button type="button" class="btn btn-primary btn-block btn-big mt-5" :disabled="!ready || spinning" @click="spinIt">Girar</button>
      <p class="mt-3 text-center text-[13px] text-ink-soft">El resultado les aparece a todas al mismo tiempo.</p>
    </section>

    <section v-if="past.length">
      <h2 class="section-title">Lo que ya salió</h2>
      <ul class="card divide-y divide-dashed divide-line p-0">
        <li v-for="s in past" :key="s.id" class="flex items-center gap-2 py-2 pl-4 pr-2">
          <div class="min-w-0 flex-1">
            <p class="text-[12px] text-ink-soft">{{ when(s.reveal_at) }}</p>
            <p class="text-[15px] font-semibold">{{ s.result.map(names).join(' · ') }}</p>
          </div>
          <button type="button" class="grid h-11 w-11 shrink-0 place-items-center rounded-full" :aria-label="`Borrar el sorteo del ${when(s.reveal_at)}`" @click="remove(s)"><NavIcon name="trash" :size="16" class="text-ink-soft" /></button>
        </li>
      </ul>
    </section>
  </div>
</template>
