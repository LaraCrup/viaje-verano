<script setup lang="ts">
/**
 * El álbum del final: solo las fotos ya reveladas, ordenadas por ciudad, y el
 * mapa de cada ciudad con las fotos pinchadas donde se sacaron.
 */
import type { CameraShot } from '#shared/types/domain'
import { formatDayShort, formatTime } from '#shared/time/tz'

const { album, revealOpen, placeOf, resolvePlaces } = useCamera()
const { data, memberById, chapterForDate } = useTripData()

// Si alguna foto quedó sin nombre de lugar (se sacó sin señal), se completa acá.
onMounted(() => void resolvePlaces())

/** Sin ninguna foto con GPS no hay mapa que dibujar. */
function hasGps(shots: CameraShot[]) {
  return shots.some(s => s.lat != null && s.lon != null)
}

interface Group {
  key: string
  name: string
  accent: string | null
  shots: CameraShot[]
}

/** Por etapa (Israel, Madrid, Niza, Roma). Si a una foto le falta la etapa, se saca de la fecha. */
const groups = computed<Group[]>(() => {
  const byKey = new Map<string, Group>()
  for (const s of album.value) {
    const ch = (s.chapter_id ? data.chapters.find(c => c.id === s.chapter_id) : null) ?? chapterForDate(s.date)
    const key = ch?.id ?? 'sin-etapa'
    if (!byKey.has(key)) byKey.set(key, { key, name: ch?.name ?? 'Suelta por ahí', accent: ch?.accent ?? null, shots: [] })
    byKey.get(key)!.shots.push(s)
  }
  const order = data.chapters.map(c => c.id)
  return [...byKey.values()].sort((a, b) => {
    const ia = order.indexOf(a.key)
    const ib = order.indexOf(b.key)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
  })
})
</script>

<template>
  <div>
    <PageHeader title="El álbum" back="/camara" sticker="heart" :subtitle="album.length ? `${album.length} fotos reveladas` : undefined" />

    <EmptyState
      v-if="!album.length"
      sticker="plane"
      :text="revealOpen ? 'Todavía no se reveló ninguna. Empezá por el revelado.' : 'Las fotos se revelan la última noche del viaje.'"
    >
      <NuxtLink v-if="revealOpen" to="/camara/revelado" class="btn btn-primary mt-2">Ir al revelado</NuxtLink>
    </EmptyState>

    <section v-for="g in groups" :key="g.key">
      <h2 class="section-title">{{ g.name }} <span class="font-sans text-[13px] font-semibold text-ink-soft">· {{ g.shots.length }}</span></h2>

      <ShotMap v-if="hasGps(g.shots)" :shots="g.shots" class="mb-4" />

      <ul class="space-y-5">
        <li v-for="(s, i) in g.shots" :key="s.id">
          <ShotPhoto :path="s.storage_path" :alt="`Foto en ${g.name}`" :date="s.date" :rot="i % 2 ? 1 : -1">
            <div class="px-1 pb-1">
              <p class="flex items-center gap-2 text-[14px] font-bold">
                <MemberAvatar :member="memberById.get(s.member_id)" :size="22" />
                {{ memberById.get(s.member_id)?.name ?? 'Alguien' }}
                <span class="font-normal text-ink-soft">· {{ formatDayShort(s.date) }} {{ formatTime(s.shot_at, s.tz) }}</span>
              </p>
              <p v-if="placeOf(s)" class="text-[13px] font-semibold text-primary-dark">📍 {{ placeOf(s) }}</p>
            </div>
          </ShotPhoto>
        </li>
      </ul>
    </section>
  </div>
</template>
