<script setup lang="ts">
/**
 * Un turno de 60 segundos con cartas. Dos maneras de mostrarlo:
 * - frente: el celular en la frente, de costado. Inclinar adelante = acertó, atrás = paso.
 *   Si el sensor no anda, otra toca la mitad de la pantalla.
 * - mano: la que actúa ve la palabra y va tocando los botones.
 */
import { createTiltDetector } from '#shared/games/tilt'

const props = defineProps<{ words: string[]; forehead?: boolean; sensor?: boolean }>()
/** `shown`: la que quedó en pantalla sin resolver. No suma, pero las demás ya la vieron. */
const emit = defineEmits<{ done: [{ hits: string[]; passed: string[]; shown: string | null }]; cancel: [seen: string[]] }>()

const SECONDS = 60
const COUNTDOWN = 3

const startedAt = ref(Date.now() + COUNTDOWN * 1000)
const now = ref(Date.now())
const i = ref(0)
const hits = ref<string[]>([])
const passed = ref<string[]>([])
const flash = ref<'ok' | 'pass' | null>(null)
const sensorAlive = ref(false)
const finished = ref(false)

const before = computed(() => Math.ceil((startedAt.value - now.value) / 1000))
const left = computed(() => Math.max(0, Math.ceil(SECONDS - (now.value - startedAt.value) / 1000)))
const word = computed(() => props.words[i.value] ?? null)

// La pantalla está fija en vertical: se gira el contenido. Si el celular ya giró solo, no hace falta.
const landscape = ref(false)
const mq = window.matchMedia('(orientation: landscape)')
const onMq = () => (landscape.value = mq.matches)

function act(ok: boolean) {
  if (finished.value || before.value > 0 || flash.value || !word.value) return
  ;(ok ? hits : passed).value.push(word.value)
  flash.value = ok ? 'ok' : 'pass'
  beep(flash.value)
  haptic(ok ? 'success' : 'light')
  setTimeout(() => {
    flash.value = null
    i.value++
    if (!word.value) finish()
  }, props.forehead ? 650 : 250)
}

function finish() {
  if (finished.value) return
  finished.value = true
  beep('end')
  haptic('warn')
  emit('done', { hits: hits.value, passed: passed.value, shown: flash.value ? null : word.value })
}

const detect = createTiltDetector()
function onTilt(e: DeviceOrientationEvent) {
  if (e.beta == null) return
  sensorAlive.value = true
  const t = detect(e.beta, e.gamma)
  if (t) act(t === 'acerto')
}

let timer: ReturnType<typeof setInterval>
let release = () => {}
onMounted(async () => {
  onMq()
  mq.addEventListener('change', onMq)
  if (props.forehead && props.sensor) window.addEventListener('deviceorientation', onTilt)
  let lastTick = 99
  timer = setInterval(() => {
    now.value = Date.now()
    const t = before.value > 0 ? before.value : left.value
    if (t !== lastTick && (before.value > 0 || left.value <= 5) && t > 0) beep('tick')
    lastTick = t
    if (before.value <= 0 && left.value <= 0) finish()
  }, 100)
  release = await keepAwake()
})
onBeforeUnmount(() => {
  clearInterval(timer)
  mq.removeEventListener('change', onMq)
  window.removeEventListener('deviceorientation', onTilt)
  release()
})
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 overflow-hidden text-white transition-colors duration-150"
      :class="flash === 'ok' ? 'bg-primary' : flash === 'pass' ? 'bg-grape' : 'bg-amethyst'"
    >
      <div
        class="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center px-10 text-center"
        :style="forehead && !landscape
          ? { width: '100dvh', height: '100dvw', rotate: '90deg' }
          : { width: '100dvw', height: '100dvh' }"
      >
        <template v-if="before > 0">
          <p class="text-[18px] font-bold text-blush">{{ forehead ? 'Ponételo en la frente, de costado' : 'Preparate' }}</p>
          <p class="font-display text-[110px] font-extrabold leading-none">{{ before }}</p>
        </template>

        <template v-else>
          <p class="absolute top-[max(env(safe-area-inset-top),16px)] font-display text-[24px] font-extrabold tabular" :class="left <= 10 ? 'text-blush' : 'text-white/75'">{{ left }}</p>
          <p class="font-display font-extrabold leading-[1.05]" :class="(word ?? '').length > 22 ? 'text-[40px]' : 'text-[56px]'" aria-live="polite">
            {{ flash === 'ok' ? '¡Bien!' : flash === 'pass' ? 'Paso' : word }}
          </p>

          <!-- En la frente: cada mitad de la pantalla es un botón, para la que está enfrente -->
          <template v-if="forehead">
            <button type="button" class="absolute inset-y-0 left-0 flex w-1/2 items-end p-6 text-[15px] font-bold text-white/60" aria-label="Paso" @click="act(false)">← Paso</button>
            <button type="button" class="absolute inset-y-0 right-0 flex w-1/2 items-end justify-end p-6 text-[15px] font-bold text-white/60" aria-label="Acertó" @click="act(true)">Acertó →</button>
            <p v-if="!sensorAlive" class="pointer-events-none absolute bottom-14 text-[14px] text-blush">Que otra toque la pantalla: este celular no detecta la inclinación.</p>
          </template>
          <div v-else class="safe-bottom absolute inset-x-5 bottom-4 flex gap-3">
            <button type="button" class="btn btn-secondary btn-big flex-1" @click="act(false)">Paso</button>
            <button type="button" class="btn btn-primary btn-big flex-[2]" @click="act(true)">Acertaron</button>
          </div>
        </template>

        <button type="button" class="absolute right-4 top-[max(env(safe-area-inset-top),12px)] z-10 grid h-11 w-11 place-items-center rounded-full text-[26px] leading-none" aria-label="Cortar el turno" @click="emit('cancel', [...hits, ...passed, ...(before <= 0 && word ? [word] : [])])">×</button>
      </div>
    </div>
  </Teleport>
</template>
