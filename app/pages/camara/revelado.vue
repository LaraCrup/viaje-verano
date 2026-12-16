<script setup lang="ts">
/**
 * La ceremonia de la última noche: las fotos se abren de a una, en el orden en
 * que se sacaron, mezcladas las de las seis. La puede ir pasando cualquiera: al
 * revelar una, les aparece a todas.
 */
import type { CameraShot } from '#shared/types/domain'
import { formatDayLong, formatTime, utcLabel } from '#shared/time/tz'
import { revealOrder } from '#shared/camera/roll'
import { mapsUrl } from '~/utils/maps'

const { shots, pending, album, revealOpen, reveal, placeOf, resolvePlaces } = useCamera()
const { data, memberById } = useTripData()

// Antes de la ceremonia, completar los nombres de lugar que falten.
onMounted(() => void resolvePlaces())

const current = ref<CameraShot | null>(null)
const phase = ref<'closed' | 'developing'>('closed')

// La primera vez (y cada vez que alguien más pasa de foto) se engancha con la que toca.
watch(pending, p => {
  if (phase.value === 'closed') current.value = p
}, { immediate: true })

const order = computed(() => revealOrder(shots.value))
const position = computed(() => (current.value ? order.value.findIndex(s => s.id === current.value!.id) + 1 : album.value.length))
const left = computed(() => order.value.filter(s => !s.revealed_at).length)

async function revelar() {
  const s = current.value
  if (!s) return
  phase.value = 'developing'
  haptic('success')
  await reveal(s)
}

function siguiente() {
  phase.value = 'closed'
  current.value = pending.value
  if (!current.value) celebrate()
}

const author = computed(() => (current.value ? memberById.value.get(current.value.member_id) : null))
const when = computed(() => {
  const s = current.value
  if (!s) return ''
  return `${formatTime(s.shot_at, s.tz)} · ${utcLabel(new Date(s.shot_at), s.tz)}`
})
</script>

<template>
  <div>
    <PageHeader title="El revelado" back="/camara" sticker="confetti" />

    <EmptyState v-if="!revealOpen" sticker="heart" text="Esto se abre la última noche del viaje. Falta." >
      <NuxtLink to="/camara" class="link mt-1">Volver a la cámara</NuxtLink>
    </EmptyState>

    <EmptyState v-else-if="!shots.length" sticker="plane" text="No hay ninguna foto en el rollo." />

    <!-- Se revelaron todas -->
    <template v-else-if="!current">
      <section class="card tape text-center">
        <Sticker name="confetti" :size="56" animate />
        <p class="mt-2 font-display text-[20px] font-extrabold text-primary-dark">Se revelaron todas</p>
        <p class="mt-1 text-[14px] text-ink-soft">{{ album.length }} fotos de {{ data.members.length }} personas, 25 días.</p>
        <NuxtLink to="/camara/album" class="btn btn-primary btn-block btn-big mt-4">Ver el álbum</NuxtLink>
      </section>
    </template>

    <!-- La foto que toca -->
    <template v-else>
      <p class="px-1 text-center text-[13px] font-semibold text-ink-soft">
        Foto {{ position }} de {{ order.length }} · faltan {{ left }}
      </p>

      <!-- Sin revelar: no se ve nada -->
      <section v-if="phase === 'closed'" class="mt-3">
        <div class="grid aspect-[4/3] w-full place-items-center rounded-[var(--radius-card)] bg-amethyst text-center">
          <div class="px-6">
            <span class="text-[40px]" aria-hidden="true">🎞️</span>
            <p class="mt-2 font-display text-[18px] font-extrabold text-white">Sin revelar</p>
            <p class="mt-1 text-[14px] text-blush">Nadie sabe qué hay acá adentro.</p>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-block btn-big mt-4" @click="revelar">Revelar esta foto</button>
      </section>

      <!-- Revelándose -->
      <section v-else class="mt-3">
        <ShotPhoto :path="current.storage_path" alt="Foto revelada del viaje" revealing :date="current.date" :rot="-1">
          <div class="rise px-1 pb-1" style="animation-delay: 1800ms">
            <p class="flex items-center gap-2 text-[14px] font-bold">
              <MemberAvatar :member="author" :size="24" />
              {{ author?.name ?? 'Alguien' }}
            </p>
            <p class="mt-1 text-[13px] text-ink-soft first-letter:uppercase">{{ formatDayLong(current.date) }} · {{ when }}</p>
            <p v-if="placeOf(current)" class="text-[13px] font-semibold text-primary-dark">📍 {{ placeOf(current) }}</p>
            <a
              v-if="current.lat != null && current.lon != null"
              :href="mapsUrl({ lat: current.lat, lon: current.lon })"
              target="_blank"
              rel="noopener"
              class="link mt-1 inline-block text-[13px]"
            >Ver el punto exacto</a>
          </div>
        </ShotPhoto>
        <button type="button" class="btn btn-primary btn-block btn-big mt-5" @click="siguiente">
          {{ pending ? 'Siguiente foto' : 'Terminar' }}
        </button>
      </section>
    </template>
  </div>
</template>
