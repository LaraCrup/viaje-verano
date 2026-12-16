<script setup lang="ts">
/**
 * La última noche: se abren todos los sobres, día por día. Las despedidas (el sobre del
 * último día de cada una) quedan para el final, que es cuando se leen en voz alta.
 */
import type { Envelope } from '#shared/types/domain'
import { KIND_INFO } from '#shared/envelopes/deck'
import { formatDayLong } from '#shared/time/tz'

const GOODBYE = 82

const { revealOpen, finalDays } = useEnvelopes()
const { data, memberById, chapterForDate } = useTripData()
const { state } = useSync()

const days = computed(() => finalDays.value.map(d => ({ ...d, rows: d.rows.filter(r => r.card_id !== GOODBYE) })).filter(d => d.rows.length || d.lost))
const goodbyes = computed(() => finalDays.value.flatMap(d => d.rows.filter(r => r.card_id === GOODBYE)))
const total = computed(() => finalDays.value.reduce((s, d) => s + d.rows.length, 0))

/** Por dónde van: la portada (-1), los días y las despedidas al final. */
const step = ref(-1)
const last = computed(() => days.value.length)
const day = computed(() => days.value[step.value] ?? null)
const opened = ref(new Set<string>())

function go(n: number) {
  step.value = Math.max(-1, Math.min(last.value, n))
  haptic('light')
  window.scrollTo({ top: 0 })
  if (step.value === last.value) celebrate()
}
function openRow(r: Envelope) {
  opened.value = new Set([...opened.value, r.id])
  haptic('success')
}
const shown = computed(() => (step.value === last.value ? goodbyes.value : day.value?.rows ?? []))
const allOpen = computed(() => shown.value.every(r => opened.value.has(r.id)))
function openAll() {
  opened.value = new Set([...opened.value, ...shown.value.map(r => r.id)])
  haptic('success')
}
</script>

<template>
  <div>
    <PageHeader title="Los sobres" back="/sobres" sticker="confetti" />

    <EmptyState v-if="!revealOpen" sticker="heart" text="Esto se abre la última noche del viaje. Falta.">
      <NuxtLink to="/sobres" class="link mt-1">Volver a los sobres</NuxtLink>
    </EmptyState>

    <!-- Portada -->
    <section v-else-if="step === -1" class="card tape text-center">
      <p class="text-[44px]" aria-hidden="true">💌</p>
      <p class="mt-1 font-display text-[22px] font-extrabold text-primary-dark">{{ total }} sobres</p>
      <p class="mx-auto mt-1 max-w-[30ch] text-[15px] text-ink-soft">
        Todo lo que escribieron las {{ data.members.length }} durante el viaje. Nadie leyó nada todavía.
      </p>
      <button type="button" class="btn btn-primary btn-block btn-big mt-5" :disabled="!total" @click="go(0)">Empezar por el primer día</button>
      <p class="mt-3 text-[13px] text-ink-soft">
        {{ state.online ? 'Si falta alguna, que abra la app con señal y aparece acá.' : 'Estás sin señal: capaz faltan los de alguna.' }}
      </p>
    </section>

    <template v-else>
      <p class="px-1 text-center text-[13px] font-semibold text-ink-soft">{{ step === last ? 'Lo último' : `Día ${step + 1} de ${last}` }}</p>
      <h2 class="mt-1 text-center first-letter:uppercase">
        <template v-if="step === last">Para leer en voz alta</template>
        <template v-else>{{ formatDayLong(day!.date) }} · {{ chapterForDate(day!.date)?.name }}</template>
      </h2>

      <ul class="mt-4 space-y-3">
        <li v-for="r in shown" :key="r.id">
          <button v-if="!opened.has(r.id)" type="button" class="card flex w-full items-center gap-3 text-left" @click="openRow(r)">
            <MemberAvatar :member="memberById.get(r.member_id)" :size="40" />
            <span class="min-w-0 flex-1 text-[15px] font-bold">El de {{ memberById.get(r.member_id)?.name }}</span>
            <span class="text-[24px]" aria-hidden="true">💌</span>
          </button>
          <article v-else class="card rise">
            <p class="flex items-center gap-2 text-[14px] font-bold">
              <MemberAvatar :member="memberById.get(r.member_id)" :size="28" />
              <span class="min-w-0 flex-1">{{ memberById.get(r.member_id)?.name }}</span>
              <span class="text-[16px]" aria-hidden="true">{{ KIND_INFO[r.kind].emoji }}</span>
            </p>
            <p class="mt-2 text-[14px] text-ink-soft">{{ r.prompt }}</p>
            <p v-if="r.score != null" class="mt-1 font-display text-[30px] font-extrabold leading-none text-primary-dark">{{ r.score }}<span class="text-[15px] text-ink-soft"> / 10</span></p>
            <p v-if="r.answer" class="mt-1 whitespace-pre-line font-display text-[18px] font-semibold leading-snug">{{ r.answer }}</p>
            <div v-if="r.photo_paths.length" class="mt-3 space-y-3">
              <ShotPhoto v-for="p in r.photo_paths" :key="p" :path="p" :alt="r.prompt" :date="r.date" />
            </div>
          </article>
        </li>
      </ul>

      <p v-if="day?.lost" class="mt-3 text-center text-[13px] text-ink-soft">
        {{ day.lost === 1 ? 'Un sobre se perdió' : `${day.lost} sobres se perdieron` }} esa medianoche.
      </p>
      <p v-if="step === last && !goodbyes.length" class="mt-4 text-center text-[15px] text-ink-soft">
        Nadie contestó el último sobre todavía. Está en <NuxtLink to="/sobres" class="link">Sobres del día</NuxtLink>.
      </p>

      <div class="mt-5 space-y-2">
        <button v-if="!allOpen && step !== last" type="button" class="btn btn-secondary btn-block" @click="openAll">Abrir los de este día</button>
        <div class="flex gap-2">
          <button type="button" class="btn btn-secondary flex-1" @click="go(step - 1)">Anterior</button>
          <button v-if="step < last" type="button" class="btn btn-primary flex-[2]" @click="go(step + 1)">{{ step === last - 1 ? 'Lo último' : 'Día siguiente' }}</button>
          <NuxtLink v-else to="/wrapped" class="btn btn-primary flex-[2]">Ir al Wrapped ✨</NuxtLink>
        </div>
      </div>
    </template>
  </div>
</template>
