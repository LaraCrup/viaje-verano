<script setup lang="ts">
// La rueda: un gajo por persona, que frena justo en la que salió.
import type { Member } from '#shared/types/domain'

const props = defineProps<{ members: Member[]; winner: string; ms: number }>()

const seg = computed(() => 360 / props.members.length)
const angle = ref(0)
const idx = props.members.findIndex(m => m.id === props.winner)
// Que no frene siempre en el medio del gajo
const nudge = (Math.random() - 0.5) * 0.6

onMounted(() => requestAnimationFrame(() => requestAnimationFrame(() => {
  angle.value = 360 * 7 - (idx + 0.5 + nudge) * seg.value
})))

const point = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180
  return `${(100 + r * Math.cos(a)).toFixed(2)} ${(100 + r * Math.sin(a)).toFixed(2)}`
}
const slice = (i: number) => `M100 100 L${point(i * seg.value, 94)} A94 94 0 ${seg.value > 180 ? 1 : 0} 1 ${point((i + 1) * seg.value, 94)} Z`
</script>

<template>
  <div class="relative mx-auto w-full max-w-[300px]" aria-hidden="true">
    <div class="absolute -top-1 left-1/2 z-10 h-0 w-0 -translate-x-1/2 border-x-[12px] border-t-[20px] border-x-transparent border-t-white" />
    <svg viewBox="0 0 200 200" :style="{ transform: `rotate(${angle}deg)`, transition: `transform ${ms}ms cubic-bezier(0.12, 0.7, 0.12, 1)` }">
      <circle cx="100" cy="100" r="98" fill="#fff" />
      <g v-for="(m, i) in members" :key="m.id">
        <path :d="slice(i)" :fill="m.color" stroke="#fff" stroke-width="2" />
        <text
          x="100" y="38" text-anchor="middle" font-size="13" font-weight="800" class="font-display"
          :fill="textOn(m.color)" :transform="`rotate(${(i + 0.5) * seg} 100 100)`"
        >{{ m.name }}</text>
      </g>
      <circle cx="100" cy="100" r="11" fill="#fff" />
    </svg>
  </div>
</template>
