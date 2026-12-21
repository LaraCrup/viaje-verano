<script setup lang="ts">
// Claude (u otra app) pide entrar a los viajes de esta cuenta por el MCP. Se aprueba acá.
import { sb } from '~/lib/supabase'

definePageMeta({ layout: 'bare' })

const route = useRoute()

const details = ref<{ client?: { name?: string }; redirect_uri?: string } | null>(null)
const loading = ref(true)
const errorMsg = ref('')
const submitting = ref<'' | 'approve' | 'deny'>('')

const authorizationId = computed(() => String(route.query.authorization_id ?? ''))

async function load() {
  if (!authorizationId.value) {
    errorMsg.value = 'Falta el pedido de autorización.'
    loading.value = false
    return
  }
  const { data: s } = await sb().auth.getSession()
  if (!s.session || s.session.user.is_anonymous) {
    await navigateTo({ path: '/entrar', query: { next: route.fullPath } })
    return
  }
  const { data, error: err } = await sb().auth.oauth.getAuthorizationDetails(authorizationId.value)
  if (err) errorMsg.value = err.message
  else if (data && !('authorization_id' in data) && 'redirect_url' in data && data.redirect_url) {
    window.location.href = data.redirect_url
    return
  } else details.value = data as typeof details.value
  loading.value = false
}

async function decide(decision: 'approve' | 'deny') {
  submitting.value = decision
  const oauth = sb().auth.oauth
  const { data, error: err } = await (decision === 'approve'
    ? oauth.approveAuthorization(authorizationId.value)
    : oauth.denyAuthorization(authorizationId.value))
  if (err || !data) {
    errorMsg.value = err?.message ?? 'No se pudo completar.'
    submitting.value = ''
    return
  }
  window.location.href = data.redirect_url
}

onMounted(load)
</script>

<template>
  <div class="flex min-h-[90dvh] flex-col justify-center">
    <div class="card tape">
      <p v-if="loading" class="text-[15px] text-ink-soft">Cargando…</p>
      <p v-else-if="errorMsg" class="rounded-xl bg-bad-soft p-3 text-[15px] font-semibold text-bad" role="alert">{{ errorMsg }}</p>
      <template v-else-if="details">
        <h1 class="text-balance">{{ details.client?.name || 'Una app' }} quiere entrar a tus viajes</h1>
        <p class="mt-3 text-[15px]">Va a poder ver y cargar gastos, itinerario e ideas de los viajes donde estás. Ve lo mismo que vos en la app.</p>
        <p class="mt-2 text-[13px] text-ink-soft wrap-anywhere">Vuelve a: {{ details.redirect_uri }}</p>
        <div class="mt-5 flex gap-3">
          <button type="button" class="btn btn-secondary flex-1" :disabled="!!submitting" @click="decide('deny')">Rechazar</button>
          <button type="button" class="btn btn-primary flex-1" :disabled="!!submitting" @click="decide('approve')">
            {{ submitting === 'approve' ? 'Un segundo…' : 'Permitir' }}
          </button>
        </div>
      </template>
    </div>
  </div>
</template>
