import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'

export function protectedResourceMetadata(event: H3Event) {
  const origin = getRequestURL(event).origin
  return {
    resource: `${origin}/api/mcp`,
    authorization_servers: [`${useRuntimeConfig().public.supabaseUrl}/auth/v1`],
    bearer_methods_supported: ['header'],
    resource_name: 'Viajes',
  }
}

function rejectUnauthorized(event: H3Event, message: string): never {
  const origin = getRequestURL(event).origin
  setResponseHeader(event, 'WWW-Authenticate', `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`)
  throw createError({ statusCode: 401, statusMessage: message })
}

/** Cliente con el token de la persona: aplica la misma RLS que en la app. */
export function userSupabase(token: string): SupabaseClient {
  const { supabaseUrl, supabaseKey } = useRuntimeConfig().public
  return createClient(supabaseUrl as string, supabaseKey as string, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function requireMcpUser(event: H3Event) {
  const header = getHeader(event, 'authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) rejectUnauthorized(event, 'Falta token')

  const db = userSupabase(token)
  const { data, error } = await db.auth.getUser(token)
  if (error || !data?.user || data.user.is_anonymous) rejectUnauthorized(event, 'Token inválido')

  return { db, userId: data.user.id, email: data.user.email ?? '' }
}
