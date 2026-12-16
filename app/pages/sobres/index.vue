<script setup lang="ts">
// El sobre de hoy y el rastro de los anteriores (sin mostrar nada hasta la última noche).
import { formatDayLong, formatDayShort } from '#shared/time/tz'

const { todays, history, revealOpen } = useEnvelopes()
const { data } = useTripData()
const scope = useScope()
const { today } = useNow()

const done = computed(() => history.value.reduce((s, h) => s + h.done, 0))
const lost = computed(() => history.value.reduce((s, h) => s + h.total - h.done, 0))
const before = computed(() => !!scope.window.value && today.value < scope.window.value.start)
</script>

<template>
  <div>
    <PageHeader title="Sobres del día" back="/mas" sticker="heart" />

    <NuxtLink v-if="revealOpen" to="/sobres/final" class="mb-4 flex items-center gap-3 rounded-[var(--radius-card)] bg-amethyst p-4 text-white">
      <span class="text-[24px]" aria-hidden="true">💌</span>
      <span class="min-w-0 flex-1">
        <span class="block font-display font-extrabold">Es la última noche</span>
        <span class="block text-[14px] text-blush">Abran todos los sobres, día por día.</span>
      </span>
      <NavIcon name="chevron" :size="18" class="text-blush" />
    </NuxtLink>

    <div v-if="todays.length" class="space-y-4">
      <EnvelopeCard v-for="e in todays" :key="`${e.id}-${today}`" :env="e" />
    </div>
    <EmptyState v-else-if="before && scope.window.value" sticker="plane" :text="`El primer sobre te llega el ${formatDayLong(scope.window.value.start)}. Cada día, uno distinto para cada una.`" />
    <EmptyState v-else-if="!revealOpen" sticker="heart" text="No te quedan sobres. Se abren todos juntos la última noche del viaje." />

    <section v-if="history.length">
      <h2 class="section-title">Los tuyos hasta hoy</h2>
      <div class="card">
        <ul class="flex flex-wrap gap-1.5">
          <li
            v-for="h in history"
            :key="h.date"
            class="grid h-12 w-12 place-items-center rounded-lg text-center text-[11px] font-bold leading-tight"
            :class="h.done ? 'bg-primary-soft text-primary-dark' : 'border-2 border-dashed border-line text-ink-soft'"
            :title="`${formatDayShort(h.date)}: ${h.done ? 'contestado' : 'se perdió'}`"
          >
            <span><span aria-hidden="true">{{ h.done ? '💌' : '·' }}</span><br>{{ Number(h.date.slice(8)) }}/{{ Number(h.date.slice(5, 7)) }}</span>
            <span class="sr-only">{{ h.done ? 'contestado' : 'se perdió' }}</span>
          </li>
        </ul>
        <p class="mt-3 text-[14px]">
          <span class="font-bold">{{ done }}</span> {{ done === 1 ? 'guardado' : 'guardados' }}<template v-if="lost"> · <span class="font-bold">{{ lost }}</span> {{ lost === 1 ? 'se perdió' : 'se perdieron' }}</template>
        </p>
      </div>
    </section>

    <p v-if="!revealOpen && data.trip" class="mt-6 px-1 text-center text-[13px] text-ink-soft">
      Nadie ve lo que contestó nadie hasta el {{ formatDayLong(data.trip.end_date) }}.
    </p>
  </div>
</template>
