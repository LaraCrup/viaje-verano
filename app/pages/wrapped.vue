<script setup lang="ts">
// Wrapped del viaje: pantallas tipo stories + resumen exportable como imagen.
import { category } from '#shared/money/categories'
import { formatMoney } from '#shared/money/currency'
import { closestPoll, tally } from '#shared/plans/polls'
import { ranked } from '#shared/money/stats'
import { standings } from '#shared/games/scores'
import { timesPicked } from '#shared/roulette/spin'
import { formatDayLong, formatDayNumeric } from '#shared/time/tz'
import { COUNTRY_FLAGS, COUNTRY_NAMES, topEntry, totalKm, visited } from '#shared/wrapped'

definePageMeta({ layout: false })

const router = useRouter()
const { data, memberById, placeById } = useTripData()
const scope = useScope()
const { currencies, statsByCurrency } = useLedger()

// Sin convertir: el total del grupo va por moneda ("1.200,00 EUR · 3.400,00 ILS").
const groupTotals = computed(() =>
  currencies.value
    .map(c => ({ c, v: statsByCurrency.value[c]?.groupTotal ?? 0 }))
    .filter(x => x.v > 0)
    .map(x => formatMoney(x.v, x.c))
    .join(' · '),
)
// Lo que no depende de la moneda: cuántas veces pagó cada una y la categoría con más gastos.
const timesPaid = computed(() => {
  const out: Record<string, number> = {}
  for (const st of Object.values(statsByCurrency.value)) for (const [k, v] of Object.entries(st.timesPaid)) out[k] = (out[k] ?? 0) + v
  return out
})
const catCount = computed(() => {
  const out: Record<string, number> = {}
  for (const e of scope.expenses.value) if (e.split_mode !== 'personal') out[e.category] = (out[e.category] ?? 0) + 1
  return out
})
const { show } = useToast()

const places = computed(() => placeById.value as Map<string, any>)
const v = computed(() => visited(scope.days.value, places.value))
const km = computed(() => totalKm(scope.transports.value, places.value))
const memberIds = computed(() => new Set(data.members.map(m => m.id)))
const topCat = computed(() => topEntry(catCount.value))
const topPayer = computed(() => topEntry(timesPaid.value, memberIds.value))
const rankingPaid = computed(() => ranked(timesPaid.value).filter(([k]) => memberIds.value.has(k)))
const fiercest = computed(() => {
  const list = scope.polls.value.map(poll => ({
    poll,
    tally: tally(data.poll_options.filter(o => o.poll_id === poll.id).map(o => o.id), data.poll_votes.filter(x => x.poll_id === poll.id)),
  }))
  const p = closestPoll(list)
  if (!p) return null
  const t = list.find(x => x.poll.id === p.id)!.tally
  const opts = data.poll_options.filter(o => o.poll_id === p.id)
  return { poll: p, t, opts }
})
// Lo que se fue juntando todo el viaje: recién aparece la última noche.
const { album } = useCamera()
const photos = computed(() => {
  // Repartidas por todo el viaje, no las primeras seis
  const all = album.value
  const stepBy = Math.max(1, all.length / 6)
  return Array.from({ length: Math.min(6, all.length) }, (_, k) => all[Math.floor(k * stepBy)]!)
})
const { finalDays } = useEnvelopes()
const envelopeRows = computed(() => finalDays.value.flatMap(d => d.rows))
const envelopesLost = computed(() => finalDays.value.reduce((s, d) => s + d.lost, 0))
const bestDay = computed(() => {
  // "Puntuá el día del 1 al 10": el que mejor promedio tuvo
  const by = new Map<string, number[]>()
  for (const r of envelopeRows.value) if (r.card_id === 51 && r.score) by.set(r.date, [...(by.get(r.date) ?? []), r.score])
  return [...by].map(([date, s]) => ({ date, avg: s.reduce((a, b) => a + b, 0) / s.length })).sort((a, b) => b.avg - a.avg)[0] ?? null
})
// Se abre el último día del viaje del grupo, junto con los sobres y las fotos.
const { results: gameResults, revealOpen: isOpen } = useGames()
const gameTable = computed(() => (standings(gameResults.value)))
const wheelTop = computed(() => topEntry(timesPicked(data.roulette_spins), memberIds.value))
const foodsTried = computed(() => scope.foods.value.filter(f => f.tried))

type Slide = { id: string; bg: string; fg?: string }
const slides = computed<Slide[]>(() => {
  if (!isOpen.value) return [{ id: 'cerrado', bg: 'var(--color-amethyst)' }]
  const s: Slide[] = [
    { id: 'intro', bg: 'var(--color-berry)' },
    { id: 'lugares', bg: 'var(--color-grape)' },
    { id: 'km', bg: 'var(--color-violet-deep)' },
    { id: 'gasto', bg: 'var(--color-amethyst)' },
  ]
  if (topCat.value) s.push({ id: 'categoria', bg: 'var(--color-primary-dark)' })
  if (topPayer.value) s.push({ id: 'pagadora', bg: 'var(--color-violet-deep)' })
  if (fiercest.value) s.push({ id: 'votacion', bg: 'var(--color-grape)' })
  if (wheelTop.value) s.push({ id: 'ruleta', bg: 'var(--color-primary-dark)' })
  if (foodsTried.value.length) s.push({ id: 'comidas', bg: 'var(--color-berry)' })
  if (gameTable.value.length) s.push({ id: 'juegos', bg: 'var(--color-violet-deep)' })
  if (envelopeRows.value.length) s.push({ id: 'sobres', bg: 'var(--color-grape)' })
  if (photos.value.length) s.push({ id: 'fotos', bg: 'var(--color-amethyst)' })
  s.push({ id: 'fin', bg: 'var(--color-berry)' })
  return s
})

const i = ref(0)
const current = computed(() => slides.value[i.value]!)
function next() {
  if (i.value < slides.value.length - 1) i.value++
}
function prev() {
  if (i.value > 0) i.value--
}
function onTap(e: MouseEvent) {
  const x = e.clientX / window.innerWidth
  x < 0.33 ? prev() : next()
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowRight') next()
  if (e.key === 'ArrowLeft') prev()
  if (e.key === 'Escape') router.back()
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

// ---- Exportar como imagen (dibujado en canvas, sin librerías) ----
async function exportImage() {
  await document.fonts.ready
  const W = 1080
  const H = 1920
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = themeColor('paper')
  g.fillRect(0, 0, W, H)
  g.strokeStyle = themeColor('dot')
  g.lineWidth = 2
  for (let x = 0; x < W; x += 54) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke() }
  for (let y = 0; y < H; y += 54) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke() }
  // Cintas de colores de los capítulos
  scope.chapters.value.forEach((ch, k) => {
    g.save()
    g.translate(140 + k * 200, 120)
    g.rotate((k % 2 ? 4 : -4) * Math.PI / 180)
    g.fillStyle = ch.color
    g.fillRect(-80, -26, 160, 52)
    g.restore()
  })
  g.fillStyle = themeColor('amethyst')
  g.textAlign = 'center'
  g.font = '800 86px "Shantell Sans"'
  g.fillText('Nuestro viaje', W / 2, 300)
  g.font = '600 40px Montserrat'
  g.fillStyle = themeColor('grape')
  if (data.trip) g.fillText(`${formatDayNumeric(data.trip.start_date)}/${data.trip.start_date.slice(0, 4)} → ${formatDayNumeric(data.trip.end_date)}/${data.trip.end_date.slice(0, 4)}`, W / 2, 370)

  const rows: [string, string][] = [
    ['🌍', `${v.value.countries.length} países · ${v.value.cities.length} ciudades`],
    ['✈️', `${km.value.toLocaleString('es-AR')} km de traslados (aprox.)`],
    ['💸', `${groupTotals.value} gastados en grupo`],
  ]
  if (topCat.value) rows.push([category(topCat.value[0]).emoji, `Categoría top: ${category(topCat.value[0]).label}`])
  if (topPayer.value) rows.push(['🏆', `La que más veces pagó: ${memberById.value.get(topPayer.value[0])?.name}`])
  if (fiercest.value) rows.push(['🗳️', `La más peleada: ${fiercest.value.poll.question}`])

  let y = 560
  for (const [emoji, text] of rows) {
    g.fillStyle = '#ffffff'
    g.strokeStyle = themeColor('amethyst')
    g.lineWidth = 5
    g.beginPath()
    g.roundRect(80, y - 90, W - 160, 150, 28)
    g.fill()
    g.stroke()
    g.textAlign = 'left'
    g.font = '70px sans-serif'
    g.fillStyle = themeColor('amethyst')
    g.fillText(emoji, 120, y + 10)
    g.font = '700 40px Montserrat'
    const max = W - 360
    let line = text
    while (g.measureText(line).width > max && line.length > 4) line = `${line.slice(0, -2)}…`
    g.fillText(line, 230, y + 4)
    y += 190
  }
  g.textAlign = 'center'
  g.font = '700 60px "Shantell Sans"'
  g.fillStyle = themeColor('berry')
  g.fillText(data.members.map(m => m.name).join(' · '), W / 2, H - 160, W - 120)

  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'))
  if (!blob) return
  const file = new File([blob], 'wrapped-viaje.png', { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Nuestro viaje' })
      return
    } catch { /* cancelado */ }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'wrapped-viaje.png'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  show('Imagen descargada 📸')
}
</script>

<template>
  <div class="fixed inset-0 z-40 flex flex-col text-white transition-colors duration-300" :style="{ background: current.bg }">
    <!-- Progreso -->
    <div class="flex gap-1 px-3 pt-[max(env(safe-area-inset-top),12px)]" aria-hidden="true">
      <span v-for="(s, k) in slides" :key="s.id" class="h-1 flex-1 rounded-full" :class="k <= i ? 'bg-white' : 'bg-white/35'" />
    </div>
    <div class="flex items-center justify-between px-3 pt-2">
      <p class="text-[14px] font-bold opacity-90">Wrapped del viaje</p>
      <button type="button" class="grid h-11 w-11 place-items-center rounded-full text-[26px] leading-none" aria-label="Cerrar" @click="router.back()">×</button>
    </div>

    <!-- Contenido: tocar a la izquierda vuelve, a la derecha avanza -->
    <button type="button" class="flex flex-1 flex-col items-center justify-center px-8 text-center" :aria-label="isOpen ? `Historia ${i + 1} de ${slides.length}. Tocá para seguir.` : undefined" @click="onTap">
      <div :key="current.id" class="rise flex w-full max-w-105 flex-col items-center gap-4" aria-live="polite">
        <template v-if="!data.loaded || !data.days.length">
          <Sticker name="plane" :size="80" animate />
          <p class="text-[16px]">Juntando los recuerdos…</p>
        </template>
        <template v-else-if="current.id === 'cerrado'">
          <p class="text-[64px]" aria-hidden="true">🔒</p>
          <h1 class="text-[20px] text-white">Todavía no</h1>
          <p class="text-[16px] opacity-95">El Wrapped se abre el {{ formatDayLong(data.trip!.end_date) }}, la última noche del viaje.</p>
        </template>
        <template v-else-if="current.id === 'intro'">
          <Sticker name="plane" :size="96" animate />
          <h1 class="text-[20px] text-white">{{ scope.days.value.length }} días. {{ data.members.length }} amigas.</h1>
          <p class="text-[16px] opacity-95">Esto fue nuestro viaje en números.</p>
        </template>

        <template v-else-if="current.id === 'lugares'">
          <p class="text-[40px]">{{ v.countries.map(c => COUNTRY_FLAGS[c] ?? '🏳️').join(' ') }}</p>
          <h1 class="text-[20px] text-white">{{ v.countries.length }} países, {{ v.cities.length }} ciudades</h1>
          <p class="text-[16px] opacity-95">{{ v.countries.map(c => COUNTRY_NAMES[c] ?? c).join(' · ') }}</p>
          <p class="text-[15px] opacity-90">{{ v.cities.join(', ') }}</p>
        </template>

        <template v-else-if="current.id === 'km'">
          <Sticker name="plane" :size="80" :rot="-20" animate />
          <h1 class="text-[20px] text-white tabular">{{ km.toLocaleString('es-AR') }} km</h1>
          <p class="text-[16px] opacity-95">de traslados en línea recta (aprox.), entre aviones y micros.</p>
        </template>

        <template v-else-if="current.id === 'gasto'">
          <Sticker name="heart" :size="80" animate />
          <h1 class="text-[20px] text-white tabular">{{ groupTotals }}</h1>
          <p class="text-[16px] opacity-95">gastados entre todas, en {{ scope.expenses.value.length }} gastos.</p>
        </template>

        <template v-else-if="current.id === 'categoria' && topCat">
          <p class="text-[64px]" aria-hidden="true">{{ category(topCat[0]).emoji }}</p>
          <h1 class="text-[20px] text-white">{{ category(topCat[0]).label }}</h1>
          <p class="text-[16px] opacity-95">fue la categoría top: {{ topCat[1] }} gasto{{ topCat[1] === 1 ? '' : 's' }}.</p>
        </template>

        <template v-else-if="current.id === 'pagadora' && topPayer">
          <MemberAvatar :member="memberById.get(topPayer[0])" :size="96" />
          <h1 class="text-[20px] text-white">{{ memberById.get(topPayer[0])?.name }}</h1>
          <p class="text-[16px] opacity-95">fue la que más veces sacó la billetera: {{ topPayer[1] }} veces.</p>
          <ol class="mt-2 w-full space-y-1 text-left text-[15px]">
            <li v-for="([id, n], k) in rankingPaid.slice(0, 6)" :key="id" class="flex justify-between rounded-lg bg-white/15 px-3 py-1.5">
              <span>{{ k + 1 }}. {{ memberById.get(id)?.name }}</span><span class="font-extrabold tabular">{{ n }}</span>
            </li>
          </ol>
        </template>

        <template v-else-if="current.id === 'votacion' && fiercest">
          <p class="text-[56px]" aria-hidden="true">🗳️</p>
          <p class="text-[15px] opacity-90">La votación más peleada</p>
          <h1 class="text-[20px] text-white">{{ fiercest.poll.question }}</h1>
          <ul class="w-full space-y-1 text-[15px]">
            <li v-for="o in fiercest.opts" :key="o.id" class="flex justify-between rounded-lg bg-white/15 px-3 py-1.5">
              <span>{{ o.label }}</span><span class="font-extrabold tabular">{{ fiercest.t.counts[o.id] }}</span>
            </li>
          </ul>
        </template>

        <template v-else-if="current.id === 'fotos'">
          <h1 class="text-[20px] text-white">{{ album.length }} fotos a ciegas</h1>
          <div class="grid w-full grid-cols-2 gap-3">
            <ShotPhoto v-for="(p, k) in photos" :key="p.id" :path="p.storage_path" alt="Foto de la cámara descartable" :date="p.date" :rot="k % 2 ? 3 : -3" />
          </div>
        </template>

        <template v-else-if="current.id === 'ruleta' && wheelTop">
          <MemberAvatar :member="memberById.get(wheelTop[0])" :size="96" />
          <h1 class="text-[20px] text-white">{{ memberById.get(wheelTop[0])?.name }}</h1>
          <p class="text-[16px] opacity-95">es a la que más veces eligió la ruleta: {{ wheelTop[1] }} {{ wheelTop[1] === 1 ? 'vez' : 'veces' }}.</p>
        </template>

        <template v-else-if="current.id === 'comidas'">
          <p class="text-[64px]" aria-hidden="true">🍽️</p>
          <h1 class="text-[20px] text-white">{{ foodsTried.length }} {{ foodsTried.length === 1 ? 'comida probada' : 'comidas probadas' }}</h1>
          <p class="text-[15px] opacity-95">{{ foodsTried.slice(0, 12).map(f => f.name).join(' · ') }}</p>
        </template>

        <template v-else-if="current.id === 'juegos'">
          <MemberAvatar :member="memberById.get(gameTable[0]!.id)" :size="96" />
          <h1 class="text-[20px] text-white">{{ memberById.get(gameTable[0]!.id)?.name }} ganó más partidas</h1>
          <ol class="mt-1 w-full space-y-1 text-left text-[15px]">
            <li v-for="(g, k) in gameTable" :key="g.id" class="flex justify-between rounded-lg bg-white/15 px-3 py-1.5">
              <span>{{ k + 1 }}. {{ memberById.get(g.id)?.name }}</span><span class="font-extrabold tabular">{{ g.wins }} de {{ g.played }}</span>
            </li>
          </ol>
        </template>

        <template v-else-if="current.id === 'sobres'">
          <p class="text-[64px]" aria-hidden="true">💌</p>
          <h1 class="text-[20px] text-white">{{ envelopeRows.length }} sobres contestados</h1>
          <p class="text-[16px] opacity-95">y {{ envelopesLost }} perdidos a la medianoche.</p>
          <p v-if="bestDay" class="rounded-lg bg-white/15 px-4 py-2 text-[15px]">El día mejor puntuado: {{ formatDayLong(bestDay.date) }}, con {{ bestDay.avg.toLocaleString('es-AR', { maximumFractionDigits: 1 }) }}</p>
        </template>

        <template v-else-if="current.id === 'fin'">
          <Sticker name="confetti" :size="96" animate />
          <h1 class="text-[20px] text-white">¡Gracias por este viaje!</h1>
          <p class="text-[16px] opacity-95">{{ data.members.map(m => m.name).join(' · ') }}</p>
        </template>
      </div>
    </button>

    <div v-if="isOpen" class="safe-bottom flex gap-2 px-4 pb-3">
      <button type="button" class="btn btn-secondary flex-1 text-ink" @click="exportImage">Compartir imagen</button>
      <button v-if="i < slides.length - 1" type="button" class="btn btn-secondary flex-1 text-ink" @click="next">Siguiente</button>
      <button v-else type="button" class="btn btn-secondary flex-1 text-ink" @click="i = 0">Ver de nuevo</button>
    </div>
  </div>
</template>
