<script setup lang="ts">
/**
 * Heads Up y Mímica comparten todo: mazo, turnos de un minuto y puntaje por persona.
 * Cambia cómo se muestra la palabra.
 */
import type { WordDeck } from '#shared/games/words'
import { winners } from '#shared/games/scores'

const props = defineProps<{ game: 'headsup' | 'mimica'; decks: WordDeck[]; title: string; how: string }>()

const { me, memberById } = useTripData()
const { players: here, saveResult } = useGames()
const { show } = useToast()

type Step = 'setup' | 'ready' | 'playing' | 'turn' | 'end'
const step = ref<Step>('setup')
const deckId = ref(props.decks[0]!.id)
const deck = computed(() => props.decks.find(d => d.id === deckId.value)!)
const chosen = ref<string[]>([])
watch(here, l => (chosen.value = l.map(m => m.id)), { immediate: true })

const order = ref<string[]>([])
const turn = ref(0)
const words = ref<string[]>([])
const scores = ref<Record<string, number>>({})
const last = ref<{ hits: string[]; passed: string[] }>({ hits: [], passed: [] })
const sensor = ref(false)

const current = computed(() => memberById.value.get(order.value[turn.value % Math.max(1, order.value.length)] ?? ''))
const roundDone = computed(() => turn.value + 1 >= order.value.length)
const ranking = computed(() => Object.entries(scores.value).sort((a, b) => b[1] - a[1]))

function begin() {
  order.value = [...chosen.value].sort(() => Math.random() - 0.5)
  turn.value = 0
  scores.value = Object.fromEntries(order.value.map(id => [id, 0]))
  step.value = 'ready'
}

async function start() {
  unlockAudio()
  if (props.game === 'headsup') {
    // El permiso del sensor se pide con un toque; si dice que no, se juega tocando. Chrome puede
    // contestar "prompt" y mandar datos igual: solo "denied" lo apaga (y WordTurn avisa si no llega nada).
    const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined
    try {
      sensor.value = !!D && (!D.requestPermission || (await D.requestPermission()) !== 'denied')
    } catch {
      sensor.value = false
    }
  }
  // En cada turno se mezcla de nuevo: primero las que no salieron, en otro orden.
  words.value = freshWords(props.game, deck.value)
  step.value = 'playing'
}

function cancelled(seen: string[]) {
  markUsed(props.game, deck.value, seen)
  step.value = 'ready'
}

function finished(r: { hits: string[]; passed: string[]; shown: string | null }) {
  last.value = r
  markUsed(props.game, deck.value, [...r.hits, ...r.passed, ...(r.shown ? [r.shown] : [])])
  if (current.value) scores.value[current.value.id] = (scores.value[current.value.id] ?? 0) + r.hits.length
  step.value = 'turn'
}
function next() {
  turn.value++
  step.value = 'ready'
}
async function end() {
  if (Object.values(scores.value).some(n => n > 0)) {
    await saveResult(props.game, { ...scores.value }, { deck: deck.value.label })
    celebrate()
    show('Partida guardada para la última noche', 'ok')
  }
  step.value = 'end'
}
</script>

<template>
  <div>
    <PageHeader :title="title" back="/juegos" />

    <template v-if="step === 'setup'">
      <p class="mb-4 px-1 text-[15px] text-ink-soft">{{ how }}</p>
      <section class="card">
        <p class="field-label">Mazo</p>
        <div class="flex flex-wrap gap-2">
          <button v-for="d in decks" :key="d.id" type="button" class="chip" :aria-pressed="deckId === d.id" @click="deckId = d.id">{{ d.emoji }} {{ d.label }}</button>
        </div>
        <MemberPicker v-model="chosen" class="mt-4" :members="here" multiple label="¿Quiénes juegan?" :me-first="me?.id" />
        <button type="button" class="btn btn-primary btn-block btn-big mt-5" :disabled="chosen.length < 2" @click="begin">Empezar</button>
      </section>
    </template>

    <section v-else-if="step === 'ready'" class="card tape text-center">
      <p class="text-[14px] text-ink-soft">Le toca a</p>
      <MemberAvatar class="mx-auto mt-3" :member="current" :size="84" />
      <p class="mt-3 font-display text-[26px] font-extrabold">{{ current?.name }}</p>
      <p class="mx-auto mt-1 max-w-[32ch] text-[14px] text-ink-soft">
        <template v-if="game === 'headsup'">Celular en la frente, de costado, con la pantalla hacia las demás. Inclinalo hacia adelante si acertaste y hacia atrás para pasar.</template>
        <template v-else>Agarrá el celular, que nadie más vea la pantalla. Tenés un minuto y no podés hablar.</template>
      </p>
      <button type="button" class="btn btn-primary btn-block btn-big mt-5" @click="start">Estoy lista</button>
      <button v-if="turn > 0" type="button" class="btn btn-ghost mt-2" @click="end">Terminar la partida acá</button>
    </section>

    <WordTurn v-else-if="step === 'playing'" :words="words" :forehead="game === 'headsup'" :sensor="sensor" @done="finished" @cancel="cancelled" />

    <template v-else-if="step === 'turn'">
      <section class="card tape text-center">
        <p class="text-[14px] text-ink-soft">{{ current?.name }} sacó</p>
        <p class="font-display text-[56px] font-extrabold leading-none text-primary-dark">{{ last.hits.length }}</p>
        <ul class="mt-4 flex flex-wrap justify-center gap-1.5 text-[14px]">
          <li v-for="w in last.hits" :key="w" class="rounded-full bg-primary-soft px-3 py-1 font-bold text-primary-dark">{{ w }}</li>
          <li v-for="w in last.passed" :key="w" class="rounded-full bg-paper-2 px-3 py-1 text-ink-soft line-through">{{ w }}</li>
        </ul>
      </section>
      <button v-if="roundDone" type="button" class="btn btn-primary btn-block btn-big mt-4" @click="end">Terminar la partida</button>
      <button type="button" class="btn btn-block mt-3" :class="roundDone ? 'btn-secondary' : 'btn-primary btn-big'" @click="next">{{ roundDone ? 'Otra vuelta' : 'Siguiente' }}</button>
    </template>

    <template v-else>
      <section class="card tape">
        <p class="text-center font-display text-[20px] font-extrabold text-primary-dark">
          {{ winners(scores).length ? `Ganó ${winners(scores).map(id => memberById.get(id)?.name).join(' y ')}` : 'No ganó nadie' }}
        </p>
        <ol class="mt-3 divide-y divide-dashed divide-line">
          <li v-for="([id, n]) in ranking" :key="id" class="flex items-center gap-3 py-2">
            <MemberAvatar :member="memberById.get(id)" :size="32" />
            <span class="flex-1 text-[15px] font-bold">{{ memberById.get(id)?.name }}</span>
            <span class="font-display text-[20px] font-extrabold tabular">{{ n }}</span>
          </li>
        </ol>
      </section>
      <button type="button" class="btn btn-primary btn-block btn-big mt-4" @click="step = 'setup'">Jugar otra</button>
    </template>
  </div>
</template>
