/** El aviso de las 20hs en este celular. En iPhone solo anda con la app agregada al inicio. */
import { sb } from '~/lib/supabase'

type PushState = 'unsupported' | 'needs-install' | 'blocked' | 'off' | 'on'

const state = ref<PushState>('unsupported')
const busy = ref(false)

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i)
  return out
}

export function usePush() {
  const vapidKey = useRuntimeConfig().public.vapidKey as string
  const { tripId } = useSession()

  async function registration() {
    return (await navigator.serviceWorker?.getRegistration()) ?? null
  }

  async function save(sub: PushSubscription) {
    const j = sub.toJSON()
    const { error } = await sb().rpc('save_push_subscription', {
      p_trip_id: tripId.value, p_endpoint: sub.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth,
    })
    if (error) throw new Error(error.message)
  }

  async function refresh() {
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent)
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
    if (ios && !standalone) {
      state.value = 'needs-install'
      return
    }
    const reg = await registration()
    if (!vapidKey || !reg || !('PushManager' in window) || !('Notification' in window)) state.value = 'unsupported'
    else if (Notification.permission === 'denied') state.value = 'blocked'
    else {
      const sub = await reg.pushManager.getSubscription()
      state.value = sub ? 'on' : 'off'
      // Se vuelve a guardar por si cambió la usuaria de este celular.
      if (sub && navigator.onLine) void save(sub).catch(() => {})
    }
  }

  async function enable(): Promise<string | null> {
    busy.value = true
    try {
      if ((await Notification.requestPermission()) !== 'granted') {
        await refresh()
        return 'No diste permiso. Se activa desde los ajustes del celular.'
      }
      const reg = await registration()
      if (!reg) return 'Todavía no terminó de instalarse. Cerrá la app, abrila y probá de nuevo.'
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) })
      try {
        await save(sub)
      } catch (e) {
        await sub.unsubscribe()
        throw e
      }
      state.value = 'on'
      return null
    } catch {
      return 'No se pudo activar. Fijate la señal y probá de nuevo.'
    } finally {
      busy.value = false
    }
  }

  async function disable() {
    busy.value = true
    try {
      const sub = await (await registration())?.pushManager.getSubscription()
      if (sub) {
        await sb().rpc('delete_push_subscription', { p_endpoint: sub.endpoint })
        await sub.unsubscribe()
      }
      state.value = 'off'
    } finally {
      busy.value = false
    }
  }

  return { state, busy, refresh, enable, disable }
}
