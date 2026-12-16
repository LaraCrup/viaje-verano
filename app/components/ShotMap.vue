<script setup lang="ts">
/**
 * El mapa de una ciudad con las fotos pinchadas donde se sacaron.
 *
 * Sin librería de mapas: mosaicos de OpenStreetMap puestos en una grilla y cada
 * foto encima, en su coordenada. El cálculo vive en #shared/camera/map.
 */
import type { CameraShot } from '#shared/types/domain'
import { miniMap } from '#shared/camera/map'

const props = defineProps<{ shots: CameraShot[] }>()

const withGps = computed(() => props.shots.filter(s => s.lat != null && s.lon != null))
const map = computed(() => miniMap(withGps.value.map(s => ({ lat: s.lat!, lon: s.lon! }))))

// El lienzo se dibuja en 768×560 y se achica a lo que mida la pantalla.
const box = useTemplateRef<HTMLElement>('box')
const scale = ref(0.5)
let ro: ResizeObserver | null = null
onMounted(() => {
  if (!box.value || !map.value) return
  ro = new ResizeObserver(([e]) => {
    if (e) scale.value = e.contentRect.width / map.value!.width
  })
  ro.observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

function tileUrl(t: { x: number; y: number; z: number }) {
  return `https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`
}
</script>

<template>
  <figure v-if="map" class="overflow-hidden rounded-[var(--radius-card)] bg-paper-2 shadow-[var(--shadow-paper)]">
    <div ref="box" class="relative w-full overflow-hidden" :style="{ height: `${map.height * scale}px` }">
      <div
        class="absolute left-0 top-0 origin-top-left"
        :style="{ width: `${map.width}px`, height: `${map.height}px`, transform: `scale(${scale})` }"
      >
        <img
          v-for="t in map.tiles"
          :key="`${t.z}/${t.x}/${t.y}`"
          :src="tileUrl(t)"
          alt=""
          loading="lazy"
          class="absolute max-w-none"
          :style="{ left: `${t.left}px`, top: `${t.top}px`, width: '256px', height: '256px' }"
        >
        <!-- Las fotos, pinchadas -->
        <div
          v-for="(s, i) in withGps"
          :key="s.id"
          class="absolute -translate-x-1/2 -translate-y-full"
          :style="{ left: `${map.pins[i]!.left}px`, top: `${map.pins[i]!.top}px` }"
        >
          <FileThumb :path="s.storage_path" :size="72" />
          <span class="mx-auto block h-3 w-0.5 bg-primary" aria-hidden="true" />
        </div>
      </div>
    </div>
    <figcaption class="px-3 py-1.5 text-[11px] text-ink-soft">
      {{ withGps.length }} {{ withGps.length === 1 ? 'foto ubicada' : 'fotos ubicadas' }} · mapa © OpenStreetMap
    </figcaption>
  </figure>
</template>
