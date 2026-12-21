/**
 * Aviso de las 20hs. Lo llama pg_cron cada 10 minutos; la base decide a quién le toca
 * (claim_push_reminders) y acá solo se arma el texto y se manda.
 *
 * Se publica con verify_jwt = false: se autentica sola con la clave x-avisos-secret.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const env = (k: string) => {
  const v = Deno.env.get(k)
  if (!v) throw new Error(`Falta ${k}`)
  return v
}

interface Reminder {
  endpoint: string
  p256dh: string
  auth: string
  missing_photo: boolean
  missing_envelope: boolean
}

function message(r: Reminder) {
  if (r.missing_photo && r.missing_envelope) return { title: 'Te faltan la foto y el sobre de hoy', body: 'Tenés hasta las 12 de la noche para el sobre. Después se pierde.', url: '/' }
  if (r.missing_envelope) return { title: 'Te falta el sobre de hoy', body: 'A las 12 de la noche se pierde.', url: '/sobres' }
  return { title: 'Te falta la foto de hoy', body: 'Un disparo a ciegas y listo.', url: '/camara' }
}

Deno.serve(async req => {
  if (req.headers.get('x-avisos-secret') !== env('AVISOS_SECRET')) return new Response('No', { status: 401 })

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
  const { data, error } = await db.rpc('claim_push_reminders')
  if (error) return Response.json({ error: error.message }, { status: 500 })

  const vapidDetails = { subject: env('VAPID_SUBJECT'), publicKey: env('VAPID_PUBLIC_KEY'), privateKey: env('VAPID_PRIVATE_KEY') }
  const results = await Promise.allSettled((data as Reminder[]).map(async r => {
    const d = webpush.generateRequestDetails(
      { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
      JSON.stringify({ ...message(r), tag: 'avisos-20hs' }),
      { TTL: 3 * 3600, urgency: 'high', vapidDetails },
    )
    const res = await fetch(d.endpoint, { method: 'POST', headers: d.headers as Record<string, string>, body: d.body as unknown as BodyInit })
    // El celular se dio de baja (o reinstaló la app): no se le manda más.
    if (res.status === 404 || res.status === 410) await db.rpc('delete_push_subscription', { p_endpoint: r.endpoint })
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`)
  }))

  const failed = results.filter(r => r.status === 'rejected') as PromiseRejectedResult[]
  for (const f of failed) console.error(String(f.reason))
  return Response.json({ sent: results.length - failed.length, failed: failed.length })
})
