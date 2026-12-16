<script setup lang="ts">
/**
 * El meme con sus textos encima (se superponen acá: la imagen nunca se toca). Con
 * `editable`, cada texto se arrastra a donde va: imgflip no dice dónde está cada cuadro.
 */
import type { MemeBox, MemeTemplate } from '#shared/games/meme'

const props = defineProps<{ template: MemeTemplate; boxes: MemeBox[]; editable?: boolean }>()
const emit = defineEmits<{ move: [{ index: number; x: number; y: number }] }>()

const frame = useTemplateRef<HTMLElement>('frame')
const failed = ref(false)
watch(() => props.template.url, () => (failed.value = false))
let dragging = -1

function down(i: number, e: PointerEvent) {
  if (!props.editable) return
  dragging = i
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (dragging < 0 || !frame.value) return
  const r = frame.value.getBoundingClientRect()
  const clamp = (n: number) => Math.min(0.95, Math.max(0.05, n))
  emit('move', { index: dragging, x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) })
}
function up() {
  dragging = -1
}

/** Texto largo, letra más chica (en % del ancho de la imagen). */
const size = (t: string) => (t.length > 60 ? 4.6 : t.length > 30 ? 5.8 : 7.2)
</script>

<template>
  <figure
    ref="frame"
    class="meme relative mx-auto w-full overflow-hidden rounded-xl bg-paper-2"
    :style="{ aspectRatio: `${template.w} / ${template.h}`, maxWidth: `calc(58dvh * ${template.w / template.h})` }"
  >
    <img :src="template.url" :alt="`Meme: ${template.name}`" class="absolute inset-0 h-full w-full object-cover" draggable="false" @error="failed = true">
    <p v-if="failed" class="absolute inset-0 grid place-items-center text-[14px] text-ink-soft">El meme se ve con señal</p>
    <template v-for="(b, i) in boxes" :key="i">
      <p
        v-if="b.text.trim() || editable"
        class="meme-text absolute w-max max-w-[62%] -translate-x-1/2 -translate-y-1/2 whitespace-pre-line text-center"
        :class="editable ? 'cursor-grab touch-none select-none rounded-md outline-2 outline-dashed outline-white/80' : ''"
        :style="{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, fontSize: `${size(b.text)}cqw` }"
        @pointerdown="down(i, $event)"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
      >{{ b.text.trim() || `Texto ${i + 1}` }}</p>
    </template>
  </figure>
</template>

<style scoped>
.meme { container-type: inline-size; }
.meme-text {
  padding: 0.15em 0.3em;
  font-family: Impact, "Arial Narrow Bold", "Montserrat", sans-serif;
  font-weight: 800;
  line-height: 1.08;
  text-transform: uppercase;
  color: #fff;
  -webkit-text-stroke: 0.14em #000;
  paint-order: stroke fill;
}
</style>
