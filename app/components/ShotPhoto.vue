<script setup lang="ts">
/**
 * Una foto de la cámara descartable: rollo vencido, grano, viñeta y una
 * entrada de luz en la esquina. Con `revealing` entra lavada y va agarrando
 * color, como el papel saliendo de la química.
 */
import { fileUrl } from '~/sync/files'

const props = defineProps<{
  path: string
  alt: string
  revealing?: boolean
  rot?: number
  /** Fecha de la foto, para el fechador de la esquina. */
  date?: string
}>()

/** "12 01 '27", como lo escribía una cámara de los 90. */
const stamp = computed(() => {
  if (!props.date) return null
  const [y, m, d] = props.date.split('-')
  return `${d} ${m} '${y!.slice(2)}`
})
const url = ref<string | null>(null)

async function load() {
  url.value = await fileUrl(props.path)
}
onMounted(load)
watch(() => props.path, load)
onBeforeUnmount(() => url.value && URL.revokeObjectURL(url.value))
</script>

<template>
  <figure
    class="relative bg-[#fdfaf4] p-2 pb-3 shadow-[0_6px_14px_-8px_rgb(70_45_20/0.45)]"
    :style="{ transform: `rotate(${rot ?? 0}deg)` }"
  >
    <div class="relative overflow-hidden bg-[#1a1208]">
      <img
        v-if="url"
        :src="url"
        :alt="alt"
        class="analog aspect-[4/3] w-full object-cover"
        :class="revealing ? 'revelando' : ''"
      >
      <div v-else class="grid aspect-[4/3] w-full place-items-center bg-paper-2 text-[14px] text-ink-soft">
        La foto se ve con señal
      </div>
      <template v-if="url">
        <div class="vignette pointer-events-none absolute inset-0" aria-hidden="true" />
        <div class="leak pointer-events-none absolute inset-0" :class="revealing ? 'revelando' : ''" aria-hidden="true" />
        <div class="grain pointer-events-none absolute inset-0" aria-hidden="true" />
        <p v-if="stamp" class="datestamp pointer-events-none absolute bottom-2 right-2.5 text-[13px] font-bold" aria-hidden="true">
          {{ stamp }}
        </p>
      </template>
    </div>
    <figcaption v-if="$slots.default" class="pt-2"><slot /></figcaption>
  </figure>
</template>
