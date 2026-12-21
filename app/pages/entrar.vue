<script setup lang="ts">
definePageMeta({ layout: 'bare' })

const route = useRoute()
const router = useRouter()
const { session, signIn, canSignOut, signOut } = useSession()

// Volver a donde la mandaron a entrar (la autorización del MCP).
const next = computed(() => (typeof route.query.next === 'string' && route.query.next.startsWith('/') ? route.query.next : ''))

const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  const err = await signIn(email.value, password.value)
  busy.value = false
  if (err) {
    error.value = err
    password.value = ''
    return
  }
  router.replace(next.value || '/')
}

async function switchAccount() {
  if (!(await canSignOut())) {
    error.value = 'Todavía hay cambios sin mandar desde este celular. Conectate un momento para que se manden y después cambiá de cuenta.'
    return
  }
  await signOut()
}
</script>

<template>
  <div class="flex min-h-[90dvh] flex-col">
    <!-- Los stickers van a los costados, nunca encima del título -->
    <div class="mb-6 mt-4 flex items-center gap-2">
      <Sticker name="plane" :size="48" :rot="-12" class="self-start" />
      <h1 class="min-w-0 flex-1 text-center text-[20px] text-balance">{{ session?.name ?? 'Nuestros viajes' }}</h1>
      <Sticker name="star" :size="40" :rot="14" class="self-end" />
    </div>

    <!-- Ya tiene sesión -->
    <div v-if="session && !next" class="card tape mt-4">
      <p class="text-[15px]">Ya entraste en este celular.</p>
      <NuxtLink to="/" class="btn btn-primary btn-block mt-4">Ir a la app</NuxtLink>
      <button type="button" class="btn btn-secondary btn-block mt-3" @click="switchAccount">Entrar con otra cuenta</button>
      <p v-if="error" class="mt-3 rounded-xl bg-bad-soft p-3 text-[15px] font-semibold text-bad" role="alert">{{ error }}</p>
    </div>

    <!-- Mail + contraseña -->
    <form v-else class="card tape mt-2" @submit.prevent="submit">
      <h2 class="mb-3">Entrar</h2>
      <label for="email" class="field-label">Mail</label>
      <input
        id="email"
        v-model="email"
        class="input"
        type="email"
        inputmode="email"
        autocomplete="username"
        autocapitalize="none"
        autocorrect="off"
        spellcheck="false"
        required
      >
      <label for="password" class="field-label mt-4">Contraseña</label>
      <input id="password" v-model="password" class="input" type="password" autocomplete="current-password" required>
      <p v-if="error" class="mt-3 rounded-xl bg-bad-soft p-3 text-[15px] font-semibold text-bad" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn-primary btn-block btn-big mt-4" :disabled="busy || !email.trim() || !password">
        {{ busy ? 'Entrando…' : 'Entrar' }}
      </button>
    </form>
  </div>
</template>
