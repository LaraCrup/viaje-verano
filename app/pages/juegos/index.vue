<script setup lang="ts">
// Los juegos para tiempos muertos y, la última noche, la tabla general.
import { bestScore, GAMES, standings, type GameId } from '#shared/games/scores'
import { formatDayLong } from '#shared/time/tz'

const { data, memberById } = useTripData()
const { results, revealOpen } = useGames()
const { hallOfFame } = useMeme()

const LIST: { id: GameId; to: string; text: string; signal?: boolean }[] = [
  { id: 'headsup', to: '/juegos/headsup', text: 'La palabra en la frente' },
  { id: 'impostor', to: '/juegos/impostor', text: 'Todas saben la palabra menos una' },
  { id: 'mimica', to: '/juegos/mimica', text: 'Actuar sin hablar' },
  { id: 'meme', to: '/juegos/meme', text: 'Cada una en su celular, con un meme distinto', signal: true },
]
const table = computed(() => standings(results.value))
const records = computed(() => LIST.map(g => ({ ...g, best: bestScore(results.value, g.id) })).filter(g => g.best))
const top = computed(() => hallOfFame.value.slice(0, 3))
</script>

<template>
  <div>
    <PageHeader title="Juegos" back="/mas" sticker="star" />

    <ul class="space-y-3">
      <li v-for="g in LIST" :key="g.id">
        <NuxtLink :to="g.to" class="card flex items-center gap-3">
          <span class="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary-soft text-[24px]" aria-hidden="true">{{ GAMES[g.id].emoji }}</span>
          <span class="min-w-0 flex-1">
            <span class="block font-display text-[17px] font-extrabold">{{ GAMES[g.id].label }}</span>
            <span class="block text-[14px] text-ink-soft">{{ g.text }}</span>
          </span>
          <span v-if="g.signal" class="badge bg-paper-2 text-ink-soft">Con señal</span>
          <NavIcon v-else name="chevron" :size="18" class="text-ink-soft" />
        </NuxtLink>
      </li>
    </ul>

    <section v-if="results.length">
      <h2 class="section-title">Lo que dejaron los juegos</h2>
      <div v-if="!revealOpen" class="card text-[15px]">
        <p><span class="font-display text-[22px] font-extrabold text-primary-dark">{{ results.length }}</span> {{ results.length === 1 ? 'partida guardada' : 'partidas guardadas' }}</p>
        <p v-if="data.trip" class="mt-1 text-[13px] text-ink-soft">Quién ganó más se ve el {{ formatDayLong(data.trip.end_date) }}.</p>
      </div>
      <template v-else>
        <ol class="card divide-y divide-dashed divide-line py-1">
          <li v-for="(s, k) in table" :key="s.id" class="flex items-center gap-3 py-2.5">
            <span class="w-5 text-center font-display font-extrabold text-ink-soft">{{ k + 1 }}</span>
            <MemberAvatar :member="memberById.get(s.id)" :size="34" />
            <span class="flex-1 text-[15px] font-bold">{{ memberById.get(s.id)?.name }}</span>
            <span class="text-right text-[14px]"><b class="font-display text-[18px]">{{ s.wins }}</b> {{ s.wins === 1 ? 'ganada' : 'ganadas' }}<span class="block text-[12px] text-ink-soft">de {{ s.played }}</span></span>
          </li>
        </ol>
        <ul v-if="records.length" class="card mt-3 space-y-2 text-[14px]">
          <li v-for="r in records" :key="r.id"><span aria-hidden="true">{{ GAMES[r.id].emoji }}</span> Récord de {{ GAMES[r.id].label }}: <b>{{ memberById.get(r.best!.id)?.name }}</b>, con {{ r.best!.score }}</li>
        </ul>
      </template>
    </section>

    <section v-if="revealOpen && top.length">
      <h2 class="section-title">Los mejores memes del viaje</h2>
      <ul class="space-y-5">
        <li v-for="x in top" :key="x.entry.id">
          <p class="mb-2 flex items-center gap-2 px-1 text-[14px] font-bold">
            <MemberAvatar :member="memberById.get(x.entry.member_id)" :size="26" /> {{ memberById.get(x.entry.member_id)?.name }} · {{ x.points }} puntos
          </p>
          <MemeImage :template="x.entry.template" :boxes="x.entry.boxes" />
        </li>
      </ul>
    </section>
  </div>
</template>
