<script setup lang="ts">
/**
 * La cámara descartable: se dispara a ciegas.
 *
 * La imagen de la cámara existe (hace falta para sacar la foto) pero nunca se
 * muestra: el <video> va tapado por el cuerpo de la cámara. Al disparar hay
 * flash y vibración, y la foto se guarda sin que nadie la vea.
 */
import { formatDayLong } from '#shared/time/tz'

const { roll, shotToday, myShots, revealOpen, album, shoot, resolvePlaces } = useCamera()
const { today } = useNow()
const { data } = useTripData()
const { show } = useToast()

type State = 'idle' | 'opening' | 'ready' | 'error'
const state = ref<State>('idle')
const error = ref('')
const flashing = ref(false)
const saving = ref(false)
const video = useTemplateRef<HTMLVideoElement>('video')
let stream: MediaStream | null = null
let position: { lat: number; lon: number } | null = null

const total = computed(() => myShots.value.length)

async function open() {
  state.value = 'opening'
  error.value = ''
  // El permiso del GPS se pide ahora, junto con el de la cámara, y no al disparar:
  // la primera foto no se puede quedar esperando un cartel.
  void currentPosition().then(p => (position = p))
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      audio: false,
    })
    state.value = 'ready'
    await nextTick()
    if (video.value) {
      video.value.srcObject = stream
      await video.value.play().catch(() => {})
    }
  } catch (e) {
    const name = (e as Error).name
    error.value = name === 'NotAllowedError'
      ? 'No diste permiso para usar la cámara. Se activa desde los ajustes del celular.'
      : 'Este celular no deja sacar la foto a ciegas desde la app.'
    state.value = 'error'
  }
}

function close() {
  stream?.getTracks().forEach(t => t.stop())
  stream = null
  state.value = 'idle'
}
onBeforeUnmount(close)

async function fire() {
  const v = video.value
  if (!v || saving.value || !roll.value.canShoot) return
  saving.value = true
  // Flash y vibración: lo único que pasa en pantalla.
  flashing.value = true
  haptic('success')
  setTimeout(() => (flashing.value = false), 220)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = v.videoWidth || 1600
    canvas.height = v.videoHeight || 1200
    canvas.getContext('2d')!.drawImage(v, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.92))
    if (!blob) throw new Error('No salió')
    // La posición más fresca posible, pero sin trabar el disparo.
    const fresh = await Promise.race([currentPosition(), new Promise<null>(r => setTimeout(() => r(null), 1500))])
    const saved = await shoot(blob, fresh ?? position)
    if (!saved) throw new Error('Sin rollo')
    show(`Foto ${total.value} guardada. No la ves hasta el final 🤫`, 'ok')
    if (!roll.value.canShoot) close()
  } catch {
    show('No se pudo guardar la foto. Probá de nuevo.', 'warn')
  } finally {
    saving.value = false
  }
}

/** Salida de emergencia: si el celular no deja la cámara propia, se usa la nativa (y ahí sí se ve la foto). */
async function fromFile(ev: Event) {
  const f = (ev.target as HTMLInputElement).files?.[0]
  if (!f) return
  saving.value = true
  try {
    const p = await currentPosition()
    const saved = await shoot(f, p)
    show(saved ? 'Foto guardada 📸' : 'No te queda rollo', saved ? 'ok' : 'warn')
  } finally {
    saving.value = false
    ;(ev.target as HTMLInputElement).value = ''
  }
}

onMounted(() => void resolvePlaces())
</script>

<template>
  <div>
    <PageHeader title="Cámara descartable" back="/mas" sticker="confetti" />

    <!-- El flash tapa toda la pantalla un instante -->
    <div v-if="flashing" class="pointer-events-none fixed inset-0 z-50 bg-white" aria-hidden="true" />

    <!-- Cámara abierta: no se ve nada, solo el disparador -->
    <template v-if="state === 'ready'">
      <section class="relative overflow-hidden rounded-[var(--radius-card)] bg-amethyst">
        <!-- La imagen de la cámara: tiene que estar en pantalla para poder sacar la foto, pero va invisible -->
        <video ref="video" class="absolute inset-0 h-full w-full object-cover opacity-0" autoplay muted playsinline aria-hidden="true" />
        <div class="relative grid min-h-[320px] place-items-center p-6 text-center">
          <div>
            <p class="font-display text-[18px] font-extrabold text-white">Apuntá y dispará</p>
            <p class="mx-auto mt-1 max-w-[26ch] text-[14px] text-blush">
              No vas a ver nada. Ni ahora ni después: se revela la última noche.
            </p>
            <button
              type="button"
              class="mx-auto mt-6 grid h-24 w-24 place-items-center rounded-full bg-white shadow-[0_0_0_6px_rgb(255_255_255/0.25)] active:scale-95"
              :disabled="saving || !roll.canShoot"
              aria-label="Sacar la foto"
              @click="fire"
            >
              <span class="h-18 w-18 rounded-full bg-primary" />
            </button>
            <p class="mt-5 text-[13px] text-blush">
              {{ roll.left }} {{ roll.left === 1 ? 'foto' : 'fotos' }} en el rollo
            </p>
          </div>
        </div>
      </section>
      <button type="button" class="btn btn-secondary btn-block mt-3" @click="close">Guardar la cámara</button>
    </template>

    <!-- Cámara cerrada -->
    <template v-else>
      <section class="card tape">
        <p class="eyebrow">{{ formatDayLong(today) }}</p>
        <p class="mt-1 font-display text-[20px] font-extrabold text-primary-dark">
          {{ roll.left }} {{ roll.left === 1 ? 'foto' : 'fotos' }} en el rollo
        </p>
        <p class="mt-1 text-[14px] text-ink-soft">
          <template v-if="roll.days === 0">El rollo arranca el primer día del viaje.</template>
          <template v-else-if="!roll.left">Ya usaste todas. Mañana se suma otra.</template>
          <template v-else-if="shotToday">Hoy sacaste {{ shotToday }}. Te quedan de los días que no usaste.</template>
          <template v-else>Una por cada día de viaje. Las que no usás se acumulan.</template>
        </p>

        <button
          v-if="roll.canShoot"
          type="button"
          class="btn btn-primary btn-block btn-big mt-4"
          :disabled="state === 'opening'"
          @click="open"
        >
          {{ state === 'opening' ? 'Abriendo…' : 'Abrir la cámara' }}
        </button>

        <p v-if="state === 'error'" class="mt-3 rounded-2xl bg-bad-soft p-3 text-[14px] text-bad">
          {{ error }}
          <label class="link mt-2 block cursor-pointer">
            Sacarla con la cámara del celular (vas a ver la foto)
            <input type="file" accept="image/*" capture="environment" class="sr-only" @change="fromFile">
          </label>
        </p>
      </section>

      <!-- Lo que ya sacaste, sin mostrar nada -->
      <section v-if="total">
        <h2 class="section-title">Tu rollo</h2>
        <div class="card">
          <p class="text-[15px]">
            <span class="font-display text-[22px] font-extrabold text-primary-dark">{{ total }}</span>
            {{ total === 1 ? 'foto sacada' : 'fotos sacadas' }}
          </p>
          <ul class="mt-3 flex flex-wrap gap-1.5">
            <li
              v-for="s in myShots"
              :key="s.id"
              class="grid h-11 w-9 place-items-center rounded bg-amethyst text-[11px] font-bold text-blush"
              :title="`Sacada el ${s.date}`"
            >🎞️</li>
          </ul>
          <p class="mt-3 text-[13px] text-ink-soft">
            Están guardadas y subidas, pero tapadas. Ni vos podés verlas hasta la última noche.
          </p>
        </div>
      </section>

      <!-- El final -->
      <section v-if="revealOpen">
        <h2 class="section-title">Llegó la noche</h2>
        <NuxtLink to="/camara/revelado" class="btn btn-primary btn-block btn-big">Revelar las fotos ✨</NuxtLink>
        <NuxtLink v-if="album.length" to="/camara/album" class="btn btn-secondary btn-block mt-2">Ver el álbum</NuxtLink>
      </section>
      <p v-else-if="data.trip" class="mt-6 px-1 text-center text-[13px] text-ink-soft">
        Se revelan todas juntas el {{ formatDayLong(data.trip.end_date) }}.
      </p>
    </template>
  </div>
</template>
