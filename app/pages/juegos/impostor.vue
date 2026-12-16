<script setup lang="ts">
// El impostor: todas saben la palabra menos una. Se juega con un solo celular, sin señal.
import { impostorScores } from '#shared/games/scores'
import { IMPOSTOR } from '#shared/games/words'
import { pick, shuffle } from '#shared/rng'

const { me, memberById } = useTripData()
const { players: here, saveResult } = useGames()

type Step = 'setup' | 'pass' | 'talk' | 'reveal' | 'end'
const step = ref<Step>('setup')
const deckId = ref('todos')
const chosen = ref<string[]>([])
watch(here, l => (chosen.value = l.map(m => m.id)), { immediate: true })

const word = ref('')
const deckLabel = ref('')
const impostor = ref('')
const starter = ref('')
const turn = ref(0)
const peeking = ref(false)
const peeked = ref(false)
const caught = ref(false)

const current = computed(() => memberById.value.get(chosen.value[turn.value] ?? ''))
const name = (id: string) => memberById.value.get(id)?.name ?? ''

function begin() {
  const deck = deckId.value === 'todos' ? pick(IMPOSTOR) : IMPOSTOR.find(d => d.id === deckId.value)!
  word.value = freshWords('impostor', deck)[0]!
  markUsed('impostor', deck, [word.value])
  deckLabel.value = deck.label
  impostor.value = pick(chosen.value)
  starter.value = shuffle(chosen.value)[0]!
  turn.value = 0
  peeked.value = false
  step.value = 'pass'
}
function peek(on: boolean) {
  if (on && !peeking.value) haptic('light')
  peeking.value = on
  if (on) peeked.value = true
}
function next() {
  peeking.value = false
  peeked.value = false
  if (turn.value + 1 < chosen.value.length) turn.value++
  else step.value = 'talk'
}
async function finish(wasCaught: boolean) {
  caught.value = wasCaught
  await saveResult('impostor', impostorScores(chosen.value, impostor.value, wasCaught), { word: word.value, impostor: impostor.value, caught: wasCaught })
  celebrate()
  step.value = 'end'
}
</script>

<template>
  <div>
    <PageHeader title="El impostor" back="/juegos" />

    <template v-if="step === 'setup'">
      <p class="mb-4 px-1 text-[15px] text-ink-soft">Todas ven la palabra menos una. Cada una dice una pista y al final votan quién es la impostora. Anda sin señal.</p>
      <section class="card">
        <p class="field-label">Palabras</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="chip" :aria-pressed="deckId === 'todos'" @click="deckId = 'todos'">🎲 Sorpresa</button>
          <button v-for="d in IMPOSTOR" :key="d.id" type="button" class="chip" :aria-pressed="deckId === d.id" @click="deckId = d.id">{{ d.emoji }} {{ d.label }}</button>
        </div>
        <MemberPicker v-model="chosen" class="mt-4" :members="here" multiple label="¿Quiénes juegan?" :me-first="me?.id" />
        <p v-if="chosen.length < 3" class="mt-2 text-[13px] font-semibold text-warn">Hacen falta al menos 3.</p>
        <button type="button" class="btn btn-primary btn-block btn-big mt-5" :disabled="chosen.length < 3" @click="begin">Repartir</button>
      </section>
    </template>

    <section v-else-if="step === 'pass'" class="card tape text-center">
      <p class="text-[14px] text-ink-soft">Pasale el celular a</p>
      <MemberAvatar class="mx-auto mt-3" :member="current" :size="72" />
      <p class="mt-2 font-display text-[24px] font-extrabold">{{ current?.name }}</p>
      <button
        type="button"
        class="mt-4 grid min-h-40 w-full touch-none select-none place-items-center rounded-[var(--radius-card)] px-4"
        :class="peeking ? 'bg-amethyst text-white' : 'bg-paper-2 text-ink'"
        style="-webkit-touch-callout: none"
        @pointerdown.prevent="peek(true)"
        @pointerup="peek(false)"
        @pointerleave="peek(false)"
        @pointercancel="peek(false)"
        @keydown.space.prevent="peek(true)"
        @keyup.space="peek(false)"
        @contextmenu.prevent
      >
        <span v-if="!peeking" class="font-display text-[18px] font-extrabold">Mantené apretado para ver</span>
        <span v-else-if="chosen[turn] === impostor">
          <span class="block font-display text-[28px] font-extrabold text-blush">Sos la impostora</span>
          <span class="mt-1 block text-[14px]">Es de: {{ deckLabel }}. Que no se note.</span>
        </span>
        <span v-else>
          <span class="block text-[14px] text-blush">La palabra es</span>
          <span class="block font-display text-[30px] font-extrabold leading-tight">{{ word }}</span>
        </span>
      </button>
      <button type="button" class="btn btn-primary btn-block btn-big mt-4" :disabled="!peeked || peeking" @click="next">
        {{ turn + 1 < chosen.length ? `Listo, pasar a ${name(chosen[turn + 1]!)}` : 'Listo, ya vieron todas' }}
      </button>
    </section>

    <section v-else-if="step === 'talk'" class="card tape text-center">
      <p class="text-[14px] text-ink-soft">Arranca</p>
      <MemberAvatar class="mx-auto mt-3" :member="memberById.get(starter)" :size="72" />
      <p class="mt-2 font-display text-[24px] font-extrabold">{{ name(starter) }}</p>
      <p class="mx-auto mt-2 max-w-[32ch] text-[15px] text-ink-soft">Cada una dice una sola palabra como pista. Den las vueltas que quieran y voten.</p>
      <button type="button" class="btn btn-primary btn-block btn-big mt-5" @click="step = 'reveal'">Ya votamos</button>
    </section>

    <section v-else-if="step === 'reveal'" class="card tape text-center">
      <p class="text-[14px] text-ink-soft">La impostora era</p>
      <MemberAvatar class="tab-pop mx-auto mt-3" :member="memberById.get(impostor)" :size="84" />
      <p class="mt-2 font-display text-[28px] font-extrabold text-primary-dark">{{ name(impostor) }}</p>
      <p class="text-[15px]">La palabra era <b>{{ word }}</b></p>
      <p class="mt-5 font-bold">¿La descubrieron?</p>
      <div class="mt-2 flex gap-3">
        <button type="button" class="btn btn-secondary btn-big flex-1" @click="finish(false)">No, zafó</button>
        <button type="button" class="btn btn-primary btn-big flex-1" @click="finish(true)">Sí</button>
      </div>
    </section>

    <section v-else class="card tape text-center">
      <p class="text-[44px]" aria-hidden="true">{{ caught ? '🔎' : '🕵️' }}</p>
      <p class="font-display text-[22px] font-extrabold text-primary-dark">{{ caught ? 'La descubrieron' : `${name(impostor)} las engañó a todas` }}</p>
      <p class="mt-1 text-[14px] text-ink-soft">{{ caught ? 'Un punto para cada una, menos para la impostora.' : 'Dos puntos para la impostora.' }}</p>
      <button type="button" class="btn btn-primary btn-block btn-big mt-5" @click="begin">Otra ronda</button>
      <button type="button" class="btn btn-ghost mt-2" @click="step = 'setup'">Cambiar jugadoras o palabras</button>
    </section>
  </div>
</template>
