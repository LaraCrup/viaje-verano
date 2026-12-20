<script setup lang="ts">
/**
 * Lo que aparece solo, estés en la pantalla que estés: la ruleta girando (a todas a la
 * vez) y la invitación a una partida de Make it Meme.
 */
import type { Member } from '#shared/types/domain'
import { isGroups } from '#shared/roulette/spin'

const route = useRoute()
const { data, me, memberById } = useTripData()
const { live, dismiss } = useRoulette()

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval>
onMounted(() => (timer = setInterval(() => (now.value = Date.now()), 150)))
onBeforeUnmount(() => clearInterval(timer))

const spin = computed(() => live(now.value))
const done = computed(() => !!spin.value && now.value >= Date.parse(spin.value.reveal_at))
const pool = computed(() => (spin.value?.pool ?? []).map(id => memberById.value.get(id)).filter(Boolean) as Member[])
const groups = computed(() => (spin.value?.result ?? []).map(g => g.map(id => memberById.value.get(id)).filter(Boolean) as Member[]))
const by = computed(() => memberById.value.get(spin.value?.spun_by ?? ''))

// Cuánto le queda por girar al momento de aparecer (a la que le llegó tarde, gira menos).
const ms = ref(0)
watch(() => spin.value?.id, () => {
  if (spin.value) ms.value = Math.max(0, Date.parse(spin.value.reveal_at) - Date.now())
}, { immediate: true })
watch(done, v => {
  if (!v) return
  haptic('success')
  celebrate()
})

/** Mientras gira, en cada lugar van pasando caras. */
function rolling(g: number, i: number): Member | undefined {
  return pool.value[(Math.floor(now.value / 150) + g * 2 + i) % Math.max(1, pool.value.length)]
}

// ---- Invitación a jugar ----
const closed = ref('')
const invite = computed(() => {
  if (route.path.startsWith('/juegos/meme')) return null
  const g = data.meme_games.find(x => x.status === 'playing' && me.value && x.players.includes(me.value.id))
  const at = g ? Date.parse(g.client_updated_at ?? g.created_at ?? '') : 0
  return g && g.id !== closed.value && now.value - at < 45 * 60_000 ? g : null
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="spin"
      class="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-amethyst px-6 text-center text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Ruleta"
    >
      <div>
        <p class="font-display text-[24px] font-extrabold">{{ !by ? 'Gira la ruleta' : by.id === me?.id ? 'Giraste la ruleta' : `${by.name} giró la ruleta` }}</p>
      </div>

      <template v-if="spin.mode === 'una'">
        <SpinWheel :key="spin.id" :members="pool" :winner="spin.result[0]![0]!" :ms="ms" />
        <p class="min-h-10 font-display text-[30px] font-extrabold leading-tight" aria-live="assertive">
          <span v-if="done" class="tab-pop inline-block">¡{{ groups[0]?.[0]?.name }}!</span>
        </p>
      </template>

      <ul v-else class="w-full max-w-[340px] space-y-3">
        <li v-for="(g, k) in groups" :key="k" class="rounded-[var(--radius-card)] bg-white/12 p-4">
          <p v-if="isGroups(spin.mode)" class="mb-2 text-[12px] font-bold uppercase tracking-wide text-blush">{{ spin.mode === 'grupos2' ? 'Pareja' : 'Trío' }} {{ k + 1 }}</p>
          <div class="flex flex-wrap justify-center gap-4">
            <div v-for="(m, i) in g" :key="m.id" class="w-18">
              <MemberAvatar class="mx-auto" :class="done ? 'tab-pop' : ''" :member="done ? m : rolling(k, i)" :size="52" />
              <p class="mt-1.5 text-[14px] font-bold">{{ done ? m.name : '…' }}</p>
            </div>
          </div>
        </li>
      </ul>

      <button type="button" class="btn btn-secondary min-w-40" :class="done ? '' : 'invisible'" @click="dismiss(spin.id)">Listo</button>
    </div>
  </Teleport>

  <!-- Arriba y en el flujo de la página: no tapa ningún botón, y se puede cerrar -->
  <div v-if="invite" class="sticky top-0 z-20 flex items-center bg-amethyst pl-4 pr-1 pt-[env(safe-area-inset-top)] text-white">
    <NuxtLink to="/juegos/meme" class="flex min-h-12 min-w-0 flex-1 items-center gap-2 text-[14px] font-bold">
      <span class="text-[20px]" aria-hidden="true">😂</span>
      <span class="min-w-0 flex-1">Hay un Make it Meme en juego</span>
      <span class="badge bg-white text-ink">Entrar</span>
    </NuxtLink>
    <button type="button" class="grid h-11 w-11 place-items-center rounded-full text-[22px] leading-none" aria-label="Cerrar la invitación" @click="closed = invite.id">×</button>
  </div>
</template>
