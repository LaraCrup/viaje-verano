<script setup lang="ts">
/**
 * Make it Meme: cada una en su celular, con un meme distinto. Se escribe, se vota y se
 * repite tres rondas.
 */
import type { MemeGame } from '#shared/types/domain'
import { defaultBoxes, MAX_PASSES, memeScores, VOTES, type MemeBox } from '#shared/games/meme'
import { winners } from '#shared/games/scores'

const { data, me, memberById } = useTripData()
const { players: here } = useGames()
const { state } = useSync()
const { show } = useToast()
const { game, phase, waiting, roundEntries, myEntry, myVote, scores, points, create, myTemplate, submit, vote, skipWaiting, next, cancel, entriesOf } = useMeme()

const name = (id: string) => memberById.value.get(id)?.name ?? '¿?'

// ---- Crear ----
const chosen = ref<string[]>([])
watch(here, l => (chosen.value = l.map(m => m.id)), { immediate: true })
const creating = ref(false)
async function start() {
  creating.value = true
  lastGame.value = null
  try {
    await create(chosen.value)
  } catch {
    show('No llegaron los memes. Fijate la señal y probá de nuevo.', 'warn')
  } finally {
    creating.value = false
  }
}

// ---- Escribir ---- (lo que va escribiendo se guarda por si se cierra la app)
const pass = ref(0)
const boxes = ref<MemeBox[]>([])
const template = computed(() => myTemplate(pass.value))
const draftKey = computed(() => (game.value ? `viaje-meme-${game.value.id}-${game.value.round}` : ''))
watch(draftKey, key => {
  if (!key) return
  let d: { pass: number; boxes: MemeBox[] } | null = null
  try {
    d = JSON.parse(sessionStorage.getItem(key) ?? 'null')
  } catch { /* sin storage */ }
  pass.value = d?.pass ?? 0
  boxes.value = d?.boxes ?? defaultBoxes(myTemplate(pass.value)?.boxes ?? 2)
}, { immediate: true })
watch([pass, boxes], () => {
  try {
    if (draftKey.value) sessionStorage.setItem(draftKey.value, JSON.stringify({ pass: pass.value, boxes: boxes.value }))
  } catch { /* sin storage */ }
}, { deep: true })

function skip() {
  if (pass.value >= MAX_PASSES) return
  pass.value++
  boxes.value = defaultBoxes(template.value?.boxes ?? 2)
  haptic('light')
}
const hasText = computed(() => boxes.value.some(b => b.text.trim()))
async function send() {
  if (!template.value || !hasText.value) return
  await submit(template.value, boxes.value.map(b => ({ ...b, text: b.text.trim() })), pass.value)
  haptic('success')
}

// ---- Votar ---- (de a uno; se manda todo junto al final)
const myVotes = ref<Record<string, number>>({})
watch(() => [game.value?.id, game.value?.round], () => (myVotes.value = {}))
const toVote = computed(() => roundEntries.value.filter(e => e.member_id !== me.value?.id))
const voting = computed(() => toVote.value.find(e => !(e.id in myVotes.value)) ?? null)
async function cast(v: number) {
  if (!voting.value) return
  haptic('light')
  myVotes.value = { ...myVotes.value, [voting.value.id]: v }
  if (!voting.value) await vote(myVotes.value)
}

// ---- Resultados ----
const byPoints = computed(() => [...roundEntries.value].sort((a, b) => points(b) - points(a)))
const ranking = computed(() => Object.entries(scores.value).sort((a, b) => b[1] - a[1]))

// Con mala señal el tiempo real se corta y acá todas esperan a todas: mientras hay partida,
// se pregunta igual cada unos segundos.
let refresh: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  refresh = setInterval(() => {
    if (game.value && document.visibilityState === 'visible') void refreshTables(['meme_games', 'meme_entries', 'meme_votes']).catch(() => {})
  }, 4000)
})
onBeforeUnmount(() => clearInterval(refresh))

// La partida terminada desaparece de "en juego": se guarda para mostrar quién ganó.
const lastGame = ref<MemeGame | null>(null)
watch(game, (g, old) => {
  if (g) lastGame.value = null
  else if (old) {
    const ended = data.meme_games.find(x => x.id === old.id)
    if (ended?.status === 'done') {
      lastGame.value = ended
      celebrate()
    }
  }
})
const lastScores = computed(() => {
  const g = lastGame.value
  return g ? memeScores(g.players, entriesOf(g), data.meme_votes.filter(v => v.game_id === g.id)) : {}
})

const askCancel = ref(false)
async function doCancel() {
  askCancel.value = false
  await cancel()
  show('Partida cancelada')
}
</script>

<template>
  <div>
    <PageHeader title="Make it Meme" back="/juegos" :subtitle="game && phase !== 'done' ? `Ronda ${game.round} de ${game.rounds}` : undefined" />

    <p v-if="!state.online" class="mb-4 rounded-2xl bg-warn-soft p-3 text-[14px] font-semibold text-warn">Este juego necesita señal. Sin conexión están Heads Up, Mímica y El impostor.</p>

    <!-- Sin partida -->
    <template v-if="!game">
      <section v-if="lastGame" class="card tape mb-4">
        <p class="text-center font-display text-[20px] font-extrabold text-primary-dark">
          {{ winners(lastScores).length ? `Ganó ${winners(lastScores).map(name).join(' y ')}` : 'No ganó nadie' }}
        </p>
        <ol class="mt-3 divide-y divide-dashed divide-line">
          <li v-for="([id, n]) in Object.entries(lastScores).sort((a, b) => b[1] - a[1])" :key="id" class="flex items-center gap-3 py-2">
            <MemberAvatar :member="memberById.get(id)" :size="32" />
            <span class="flex-1 text-[15px] font-bold">{{ name(id) }}</span>
            <span class="font-display text-[20px] font-extrabold tabular">{{ n }}</span>
          </li>
        </ol>
      </section>
      <p v-else class="mb-4 px-1 text-[15px] text-ink-soft">Cada una en su celular, con un meme distinto. Escriben, votan y suman puntos. Son tres rondas.</p>
      <section class="card">
        <MemberPicker v-model="chosen" :members="here" multiple label="¿Quiénes juegan?" :me-first="me?.id" />
        <p v-if="chosen.length < 3" class="mt-2 text-[13px] font-semibold text-warn">Hacen falta al menos 3.</p>
        <p v-else-if="me && !chosen.includes(me.id)" class="mt-2 text-[13px] font-semibold text-warn">Para armarla tenés que jugar vos también.</p>
        <button type="button" class="btn btn-primary btn-block btn-big mt-5" :disabled="creating || !state.online || chosen.length < 3 || !me || !chosen.includes(me.id)" @click="start">
          {{ creating ? 'Buscando memes…' : 'Armar la partida' }}
        </button>
        <p class="mt-3 text-center text-[13px] text-ink-soft">A las demás les aparece la invitación en la app.</p>
      </section>
    </template>

    <!-- Escribir -->
    <template v-else-if="phase === 'write' && !myEntry && template">
      <MemeImage :template="template" :boxes="boxes" editable @move="m => Object.assign(boxes[m.index]!, { x: m.x, y: m.y })" />
      <p class="mt-2 text-center text-[13px] text-ink-soft">Arrastrá cada texto a donde va.</p>
      <form class="mt-3 space-y-2" @submit.prevent="send">
        <div v-for="(b, i) in boxes" :key="i">
          <label :for="`box-${i}`" class="sr-only">Texto {{ i + 1 }}</label>
          <input :id="`box-${i}`" v-model="b.text" class="input" maxlength="100" :placeholder="`Texto ${i + 1}`" autocomplete="off">
        </div>
        <div class="flex gap-2 pt-1">
          <button type="button" class="btn btn-secondary flex-1" :disabled="pass >= MAX_PASSES" @click="skip">Pasar ({{ MAX_PASSES - pass }})</button>
          <button type="submit" class="btn btn-primary flex-[2]" :disabled="!hasText">Mandar</button>
        </div>
      </form>
    </template>

    <!-- Votar -->
    <template v-else-if="phase === 'vote' && !myVote && voting">
      <p class="mb-2 text-center text-[13px] font-semibold text-ink-soft">Meme {{ Object.keys(myVotes).length + 1 }} de {{ toVote.length }}</p>
      <MemeImage :key="voting.id" class="rise" :template="voting.template" :boxes="voting.boxes" />
      <div class="mt-4 grid grid-cols-3 gap-2">
        <button v-for="v in VOTES" :key="v.value" type="button" class="card grid place-items-center gap-1 px-1 py-3 text-[13px] font-bold" @click="cast(v.value)">
          <span class="text-[28px] leading-none" aria-hidden="true">{{ v.emoji }}</span>{{ v.label }}
        </button>
      </div>
    </template>

    <!-- Resultados de la ronda -->
    <template v-else-if="phase === 'results'">
      <EmptyState v-if="!byPoints.length" text="En esta ronda no mandó nadie." />
      <ul class="space-y-5">
        <li v-for="(e, k) in byPoints" :key="e.id">
          <p class="mb-2 flex items-center gap-2 px-1 text-[15px] font-bold">
            <MemberAvatar :member="memberById.get(e.member_id)" :size="28" />
            <span class="flex-1">{{ name(e.member_id) }}</span>
            <span class="badge" :class="k === 0 && points(e) ? 'bg-primary text-white' : 'bg-paper-2'">{{ points(e) }} {{ points(e) === 1 ? 'punto' : 'puntos' }}</span>
          </p>
          <MemeImage :template="e.template" :boxes="e.boxes" />
        </li>
      </ul>
      <h2 class="section-title">Van así</h2>
      <ul class="card flex flex-wrap gap-x-4 gap-y-2">
        <li v-for="([id, n]) in ranking" :key="id" class="flex items-center gap-1.5 text-[15px] font-bold"><MemberAvatar :member="memberById.get(id)" :size="28" /> {{ n }}</li>
      </ul>
      <button type="button" class="btn btn-primary btn-block btn-big mt-5" @click="next">{{ game.round < game.rounds ? 'Siguiente ronda' : 'Terminar la partida' }}</button>
    </template>

    <!-- Esperando a las demás -->
    <section v-else class="card tape text-center">
      <p class="text-[40px]" aria-hidden="true">{{ phase === 'write' ? '✍️' : '🗳️' }}</p>
      <p class="font-display text-[19px] font-extrabold">{{ phase === 'write' ? 'Mandaste el tuyo' : 'Ya votaste' }}</p>
      <p class="mt-1 text-[14px] text-ink-soft">Falta{{ waiting.length > 1 ? 'n' : '' }} {{ waiting.map(name).join(', ') }}</p>
      <button type="button" class="btn btn-ghost mt-3" @click="skipWaiting">Seguir sin {{ waiting.length > 1 ? 'ellas' : 'ella' }}</button>
    </section>

    <div v-if="game" class="mt-6 text-center">
      <button v-if="!askCancel" type="button" class="min-h-11 px-3 text-[14px] font-semibold text-ink-soft" @click="askCancel = true">Cancelar la partida</button>
      <p v-else class="text-[14px]">
        ¿Cancelarla para todas?
        <button type="button" class="link ml-2 min-h-11" @click="doCancel">Sí, cancelar</button>
        <button type="button" class="ml-3 min-h-11 font-semibold text-ink-soft" @click="askCancel = false">No</button>
      </p>
    </div>
  </div>
</template>
