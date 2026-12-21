<script setup lang="ts">
/**
 * Un sobre de hoy: cerrado, abierto para contestar, o ya contestado (se puede corregir
 * hasta la medianoche).
 */
import { KIND_INFO } from '#shared/envelopes/deck'
import type { TodayEnvelope } from '~/composables/useEnvelopes'

const props = defineProps<{ env: TodayEnvelope }>()
const { open, answer, addPhotos, removePhoto } = useEnvelopes()
const { show } = useToast()

const row = computed(() => props.env.row)
const kind = computed(() => KIND_INFO[props.env.card.kind])
const photosWanted = computed(() => props.env.card.photos ?? 0)
const photos = computed(() => row.value?.photo_paths ?? [])

const text = ref('')
const score = ref<number | null>(null)
const editing = ref(false)
const busy = ref(false)
watch(() => row.value?.id, () => {
  text.value = row.value?.answer ?? ''
  score.value = row.value?.score ?? null
}, { immediate: true })

const answered = computed(() => !!row.value?.answered_at && !editing.value)
const complete = computed(() => {
  if (photosWanted.value) return photos.value.length > 0
  if (props.env.card.score) return score.value != null
  return text.value.trim().length > 0
})

async function tap() {
  haptic('success')
  await open(props.env)
}
async function save() {
  if (!row.value || !complete.value) return
  const ok = await answer(row.value, { answer: text.value.trim() || null, score: score.value })
  editing.value = false
  show(ok ? 'Sobre cerrado. Se abre la última noche 🤫' : 'Pasó la medianoche: este sobre ya se cerró.', ok ? 'ok' : 'warn')
}
async function onPhotos(ev: Event) {
  const input = ev.target as HTMLInputElement
  const files = [...(input.files ?? [])].slice(0, photosWanted.value - photos.value.length)
  if (!row.value || !files.length) return
  busy.value = true
  try {
    if (!(await addPhotos(row.value, files))) show('Pasó la medianoche: este sobre ya se cerró.', 'warn')
  } finally {
    busy.value = false
    input.value = ''
  }
}
</script>

<template>
  <!-- Todavía no llegó -->
  <section v-if="!env.ready && !row" class="card text-center text-ink-soft">
    <p class="text-[28px]" aria-hidden="true">⏳</p>
    <p class="mt-1 text-[15px]">Te llega un sobre hoy a las {{ env.from }}.</p>
  </section>

  <!-- Cerrado -->
  <button v-else-if="!row" type="button" class="group block w-full text-left" @click="tap">
    <span class="relative block aspect-8/5 overflow-hidden rounded-(--radius-card) bg-[color-mix(in_srgb,var(--color-blush)_50%,white)] shadow-(--shadow-lift) transition-transform group-active:scale-[0.98]">
      <svg viewBox="0 0 320 200" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
        <path d="M0 200 L130 98 L160 118 L190 98 L320 200 Z" style="fill:color-mix(in srgb, var(--color-blush) 30%, white)" />
        <path d="M0 0 L160 122 L320 0 Z" style="fill:var(--color-blush)" />
        <path d="M0 0 L160 122 L320 0" fill="none" stroke="#fff" stroke-width="2" opacity="0.7" />
      </svg>
      <span class="absolute left-1/2 top-[56%] grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-primary text-[26px] shadow-[0_3px_0_var(--color-primary-edge)]" aria-hidden="true">💌</span>
      <span class="absolute inset-x-0 bottom-3 text-center font-display text-[17px] font-extrabold text-ink">Tocá para abrirlo</span>
    </span>
  </button>

  <!-- Contestado -->
  <section v-else-if="answered" class="card tape text-center">
    <p class="text-[30px]" aria-hidden="true">💌</p>
    <p class="mt-1 font-display text-[17px] font-extrabold">Listo, cerrado</p>
    <p class="mx-auto mt-1 max-w-[30ch] text-[14px] text-ink-soft">“{{ env.prompt }}”</p>
    <button type="button" class="btn btn-ghost mt-1" @click="editing = true">Corregir (hasta la medianoche)</button>
  </section>

  <!-- Abierto -->
  <form v-else class="card tape rise" :style="{ '--tape': kind.color }" @submit.prevent="save">
    <span class="badge text-white" :style="{ background: kind.color }">{{ kind.emoji }} {{ kind.label }}</span>
    <p class="mt-3 font-display text-[20px] font-extrabold leading-snug">{{ env.prompt }}</p>

    <div v-if="photosWanted" class="mt-4">
      <div class="flex flex-wrap gap-2">
        <div v-for="p in photos" :key="p" class="relative">
          <FileThumb :path="p" :size="92" />
          <button type="button" class="absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full bg-ink text-[16px] text-white" aria-label="Sacar esta foto" @click="removePhoto(row, p)">×</button>
        </div>
        <label v-if="photos.length < photosWanted" class="grid h-23 w-23 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-line text-center text-[13px] font-bold text-ink-soft">
          {{ busy ? 'Guardando…' : '+ Foto' }}
          <input type="file" accept="image/*" class="sr-only" :multiple="photosWanted > 1" :disabled="busy" @change="onPhotos">
        </label>
      </div>
      <p class="mt-2 text-[13px] text-ink-soft">También entra al rollo, sin gastarte la foto del día.</p>
    </div>

    <fieldset v-if="env.card.score" class="mt-4">
      <legend class="sr-only">Puntaje</legend>
      <div class="grid grid-cols-5 gap-2">
        <button v-for="n in 10" :key="n" type="button" class="chip justify-center px-0 text-[16px]" :aria-pressed="score === n" @click="score = n">{{ n }}</button>
      </div>
    </fieldset>

    <label :for="`env-${env.id}`" class="sr-only">Tu respuesta</label>
    <textarea
      :id="`env-${env.id}`"
      v-model="text"
      class="input mt-4"
      :rows="photosWanted || env.card.score ? 2 : 4"
      maxlength="2000"
      :placeholder="photosWanted || env.card.score ? 'Si querés, contá algo más…' : 'Escribí acá…'"
    />
    <button type="submit" class="btn btn-primary btn-block btn-big mt-3" :disabled="!complete || busy">Cerrar el sobre</button>
    <p class="mt-3 text-center text-[13px] text-ink-soft">Si no lo contestás antes de la medianoche, se pierde.</p>
  </form>
</template>
