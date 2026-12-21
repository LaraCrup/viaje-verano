/**
 * Tools del MCP. Corren con el token de la persona (RLS como en la app): solo ve y toca
 * los viajes donde tiene una integrante vinculada. Nunca usar el service role acá.
 *
 * Las escrituras llevan client_updated_at = ahora: gana la edición más reciente, igual
 * que desde los celulares, y Realtime les avisa a todas para que bajen el cambio.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { simplifyByCurrency } from '#shared/money/simplify'
import { balancesByCurrency } from '#shared/money/balances'
import { CATEGORIES } from '#shared/money/categories'
import { formatMoney, minorDigits } from '#shared/money/currency'
import { computeExpense, computeSplit } from '#shared/money/split'
import { dateRange } from '#shared/time/trip'
import { localParts, zonedToUtc } from '#shared/time/tz'
import { chapterMembers } from '#shared/trip/scope'

export interface McpCtx {
  db: SupabaseClient
  userId: string
  email: string
}

export const MCP_INSTRUCTIONS = `Viajes: la app de los viajes compartidos (itinerario, gastos divididos tipo Splitwise e ideas) de la cuenta logueada. Ve y edita lo mismo que en la app; los cambios les llegan al instante a las demás.
Empezar por list_trips. Si la cuenta está en un solo viaje, el parámetro trip se puede omitir; si no, va el slug o el nombre. get_trip trae integrantes, etapas y ciudades.
Estructura: el viaje se divide en etapas (una ciudad, fechas y quiénes van). Cada etapa tiene sus días; los planes van en un día (itinerario) o sin día (ideas). Para armar un viaje: add_chapter por ciudad (crea la ciudad y los días), después planes, traslados y alojamientos. update_trip cambia las fechas del viaje; update_chapter, la ciudad o las fechas de una etapa (y acomoda los días).
Gastos: add_expense con el monto en la moneda en que se pagó (sin convertir). Por default lo pagó quien está logueada y se divide en partes iguales entre quienes van a la etapa de esa fecha. Las personas van por nombre. Con payment_method y charged_amount/charged_currency se anota la tarjeta y lo que cobró en otra moneda. get_balances da quién le debe a quién.
Fechas YYYY-MM-DD; horas HH:MM, en la hora local del lugar. Antes de borrar algo, confirmar con la persona.`

const S = {
  trip: { type: 'string', description: 'Slug o nombre del viaje. Se puede omitir si la cuenta está en uno solo.' },
  date: { type: 'string', description: 'YYYY-MM-DD' },
  time: { type: 'string', description: 'HH:MM, hora local del lugar' },
  id: { type: 'string', description: 'id (uuid)' },
  text: { type: 'string' },
  names: { type: 'array', items: { type: 'string' }, description: 'Nombres de integrantes' },
} as const

type Row = Record<string, any>
type Trip = { id: string; slug: string; name: string; start_date: string; end_date: string; base_currency: string; member_id: string }

interface Tool {
  name: string
  description: string
  write: boolean
  destructive: boolean
  inputSchema: { type: 'object'; properties: Record<string, unknown>; required: string[] }
  run: (ctx: McpCtx, args: Row) => Promise<unknown>
}

export const MCP_TOOLS: Tool[] = []

function tool(name: string, opts: { description: string; write?: boolean; destructive?: boolean; props?: Record<string, unknown>; required?: string[]; run: Tool['run'] }) {
  MCP_TOOLS.push({
    name,
    description: opts.description,
    write: !!opts.write,
    destructive: !!opts.destructive,
    inputSchema: { type: 'object', properties: opts.props ?? {}, required: opts.required ?? [] },
    run: opts.run,
  })
}

// ---- Helpers ----

function unwrap<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message)
  return data
}

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

function findByName<T extends Row>(list: T[], name: string, what: string, field = 'name'): T {
  const n = norm(name)
  const hit = list.find(x => norm(x[field]) === n) ?? list.find(x => norm(x[field]).includes(n))
  if (!hit) throw new Error(`No encontré ${what} "${name}". Opciones: ${list.map(x => x[field]).join(', ') || 'ninguna'}`)
  return hit
}

async function myTrips(ctx: McpCtx): Promise<Trip[]> {
  const list = unwrap(await ctx.db.rpc('my_trips')) as Row[]
  const ids = list.map(t => t.trip_id)
  const currencies = ids.length ? (unwrap(await ctx.db.from('trips').select('id, base_currency').in('id', ids)) as Row[]) : []
  return list.map(t => ({
    id: t.trip_id, slug: t.slug, name: t.name, start_date: t.start_date, end_date: t.end_date, member_id: t.member_id,
    base_currency: currencies.find(c => c.id === t.trip_id)?.base_currency ?? 'USD',
  }))
}

async function resolveTrip(ctx: McpCtx, trip?: string): Promise<Trip> {
  const list = await myTrips(ctx)
  if (!list.length) throw new Error('Esta cuenta no está en ningún viaje.')
  if (!trip) {
    if (list.length === 1) return list[0]!
    throw new Error(`Estás en varios viajes: decime cuál (${list.map(t => `${t.name} = ${t.slug}`).join('; ')})`)
  }
  return list.find(t => t.slug === trip) ?? findByName(list, trip, 'el viaje')
}

async function base(ctx: McpCtx, tripId: string) {
  const live = (table: string, cols = '*') => ctx.db.from(table).select(cols).eq('trip_id', tripId).is('deleted_at', null)
  const [members, chapters, places] = await Promise.all([
    live('members').order('sort'),
    live('chapters').order('start_date'),
    live('places'),
  ])
  return { members: unwrap(members) as Row[], chapters: unwrap(chapters) as Row[], places: unwrap(places) as Row[] }
}

type Base = Awaited<ReturnType<typeof base>>

function memberIds(b: Base, names: string[] | undefined): string[] | undefined {
  return names?.map(n => findByName(b.members, n, 'a la integrante').id)
}

function memberNames(b: Base, ids: string[] | null | undefined): string[] {
  const all = b.members.map(m => m.id)
  return chapterMembers({ member_ids: ids ?? null }, all).map(id => b.members.find(m => m.id === id)?.name ?? '?')
}

/** Etapa de una fecha. Si hay dos en paralelo, la de esa integrante. */
function chapterForDate(b: Base, date: string, memberId?: string): Row | null {
  const onDate = b.chapters.filter(c => c.start_date <= date && date <= c.end_date)
  return (memberId && onDate.find(c => chapterMembers(c as { member_ids: string[] | null }, [memberId]).length)) || onDate[0] || null
}

function placeTz(b: Base, placeId: string | null | undefined): string | null {
  return b.places.find(p => p.id === placeId)?.tz ?? null
}

/** Hoy en el lugar donde está el viaje (o en UTC, si hoy no cae en ninguna etapa). */
function todayFor(b: Base): string {
  const utc = new Date().toISOString().slice(0, 10)
  const tz = placeTz(b, chapterForDate(b, utc)?.place_id)
  return tz ? localParts(new Date(), tz).date : utc
}

function stamp<T extends Row>(row: T): T & { client_updated_at: string } {
  return { ...row, client_updated_at: new Date().toISOString() }
}

async function insert(ctx: McpCtx, table: string, tripId: string, row: Row): Promise<Row> {
  return unwrap(await ctx.db.from(table).insert(stamp({ ...row, trip_id: tripId })).select().single()) as Row
}

async function patch(ctx: McpCtx, table: string, tripId: string, id: string, fields: Row): Promise<Row> {
  const clean = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
  const row = unwrap(await ctx.db.from(table).update(stamp(clean)).eq('id', id).eq('trip_id', tripId).select().maybeSingle()) as Row | null
  if (!row) throw new Error(`No encontré ese registro (${table} ${id}) en el viaje.`)
  return row
}

function assertDate(date: string | undefined, label = 'fecha') {
  if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`${label} inválida: ${date} (va YYYY-MM-DD)`)
}

function assertTime(time: string | undefined) {
  if (time !== undefined && time !== null && !/^\d{2}:\d{2}$/.test(time)) throw new Error(`Hora inválida: ${time} (va HH:MM)`)
}

async function dayFor(ctx: McpCtx, b: Base, tripId: string, date: string): Promise<Row> {
  const found = unwrap(await ctx.db.from('days').select('*').eq('trip_id', tripId).eq('date', date).maybeSingle()) as Row | null
  if (found) return found
  const chapter = chapterForDate(b, date)
  return insert(ctx, 'days', tripId, { date, chapter_id: chapter?.id ?? null, place_id: chapter?.place_id ?? null })
}

async function ensurePlace(ctx: McpCtx, b: Base, tripId: string, city: string, country?: string, tz?: string): Promise<Row> {
  const found = b.places.find(p => norm(p.name) === norm(city))
  if (found) return found
  if (!tz) throw new Error(`La ciudad ${city} es nueva: falta tz (zona IANA, ej. Europe/Rome).`)
  const place = await insert(ctx, 'places', tripId, { name: city, country: country?.toUpperCase() ?? null, tz })
  b.places.push(place)
  return place
}

function findChapter(b: Base, ref: string): Row {
  return b.chapters.find(x => x.id === ref) ?? findByName(b.chapters, ref, 'la etapa')
}

function instant(b: Base, date?: string, time?: string, tz?: string): { at: string | null; tz: string | null } {
  if (!date || !time) return { at: null, tz: tz ?? null }
  const zone = tz ?? placeTz(b, chapterForDate(b, date)?.place_id)
  if (!zone) throw new Error(`No sé la zona horaria del ${date}: pasá la zona IANA.`)
  return { at: zonedToUtc(date, time, zone).toISOString(), tz: zone }
}

function localDateTime(at: string | null, tz: string | null): { date?: string; time?: string } {
  if (!at || !tz) return {}
  const p = localParts(new Date(at), tz)
  return { date: p.date, time: `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}` }
}

async function getRow(ctx: McpCtx, table: string, tripId: string, id: string): Promise<Row> {
  const row = unwrap(await ctx.db.from(table).select('*').eq('id', id).eq('trip_id', tripId).is('deleted_at', null).maybeSingle()) as Row | null
  if (!row) throw new Error(`No encontré ese registro (${table} ${id}) en el viaje.`)
  return row
}

const money = (minor: number, currency: string) => formatMoney(minor, currency)

function toMinor(amount: unknown, currency: string): number {
  const minor = Math.round(Number(amount) * 10 ** minorDigits(currency))
  if (!Number.isFinite(minor) || minor <= 0) throw new Error(`Monto inválido: ${amount}`)
  return minor
}

function expenseOut(b: Base, e: Row) {
  const name = (id: string) => b.members.find(m => m.id === id)?.name ?? '?'
  return {
    id: e.id, date: e.date, description: e.description, category: e.category,
    amount: money(Number(e.amount_minor), e.currency),
    paid_by: Object.keys(e.payers ?? {}).map(name),
    split_among: Object.keys(e.shares ?? {}).map(name),
    note: e.note,
    payment_method: e.payment_method ?? null,
    charged: e.charged_amount_minor && e.charged_currency ? money(Number(e.charged_amount_minor), e.charged_currency) : null,
  }
}

// ---- Lectura ----

tool('list_trips', {
  description: 'Los viajes de esta cuenta, con fechas y quién es en cada uno.',
  async run(ctx) {
    const trips = await myTrips(ctx)
    return trips.map(t => ({ slug: t.slug, name: t.name, start_date: t.start_date, end_date: t.end_date, base_currency: t.base_currency }))
  },
})

tool('get_trip', {
  description: 'Un viaje: integrantes, etapas (ciudad, fechas, quiénes van) y ciudades.',
  props: { trip: S.trip },
  async run(ctx, { trip }) {
    const t = await resolveTrip(ctx, trip)
    const b = await base(ctx, t.id)
    return {
      ...t,
      me: b.members.find(m => m.id === t.member_id)?.name,
      members: b.members.map(m => ({ name: m.name, has_account: !!m.user_id })),
      chapters: b.chapters.map(c => ({
        id: c.id, name: c.name, emoji: c.emoji, start_date: c.start_date, end_date: c.end_date,
        city: b.places.find(p => p.id === c.place_id)?.name ?? null, currency: c.currency,
        members: memberNames(b, c.member_ids),
      })),
      places: b.places.map(p => ({ id: p.id, name: p.name, country: p.country, tz: p.tz })),
    }
  },
})

tool('get_itinerary', {
  description: 'Días del viaje con su título, notas y planes, más traslados y alojamientos. Sin fechas: todo el viaje.',
  props: { trip: S.trip, from: S.date, to: S.date },
  async run(ctx, { trip, from, to }) {
    assertDate(from)
    assertDate(to)
    const t = await resolveTrip(ctx, trip)
    const b = await base(ctx, t.id)
    const live = (table: string) => ctx.db.from(table).select('*').eq('trip_id', t.id).is('deleted_at', null)
    let days = live('days').order('date')
    if (from) days = days.gte('date', from)
    if (to) days = days.lte('date', to)
    const [dayRows, plans, transports, stays] = await Promise.all([
      days, live('plans').not('day_id', 'is', null).order('sort'), live('transports').order('depart_at'), live('stays').order('check_in_date'),
    ])
    const allPlans = unwrap(plans) as Row[]
    return {
      days: (unwrap(dayRows) as Row[]).map(d => ({
        date: d.date, title: d.title, notes: d.notes,
        chapter: b.chapters.find(c => c.id === d.chapter_id)?.name ?? null,
        plans: allPlans.filter(p => p.day_id === d.id)
          .sort((x, y) => (x.start_time ?? '99').localeCompare(y.start_time ?? '99'))
          .map(p => ({ id: p.id, time: p.start_time, title: p.title, notes: p.notes, status: p.status, maps_url: p.maps_url })),
      })),
      transports: (unwrap(transports) as Row[]).map(x => ({
        id: x.id, kind: x.kind, status: x.status, code: x.code, carrier: x.carrier, from: x.origin_label, to: x.dest_label,
        depart: Object.values(localDateTime(x.depart_at, x.depart_tz)).join(' ') || null,
        arrive: Object.values(localDateTime(x.arrive_at, x.arrive_tz)).join(' ') || null,
        booking_ref: x.booking_ref, notes: x.notes,
      })),
      stays: (unwrap(stays) as Row[]).map(s => ({
        id: s.id, name: s.name, kind: s.kind, status: s.status, address: s.address,
        check_in: s.check_in_date, check_out: s.check_out_date, notes: s.notes,
      })),
    }
  },
})

tool('list_ideas', {
  description: 'Ideas: planes sin día asignado, por etapa.',
  props: { trip: S.trip },
  async run(ctx, { trip }) {
    const t = await resolveTrip(ctx, trip)
    const b = await base(ctx, t.id)
    const rows = unwrap(await ctx.db.from('plans').select('*').eq('trip_id', t.id).is('deleted_at', null).is('day_id', null).order('sort')) as Row[]
    return rows.map(p => ({
      id: p.id, title: p.title, notes: p.notes, maps_url: p.maps_url, group: p.group_label,
      chapter: b.chapters.find(c => c.id === p.chapter_id)?.name ?? null,
      proposed_by: b.members.find(m => m.id === p.proposed_by)?.name ?? null,
    }))
  },
})

tool('list_expenses', {
  description: 'Gastos del viaje, del más nuevo al más viejo.',
  props: { trip: S.trip, from: S.date, to: S.date, limit: { type: 'number', description: 'Máximo de gastos (default 100).' } },
  async run(ctx, { trip, from, to, limit }) {
    assertDate(from)
    assertDate(to)
    const t = await resolveTrip(ctx, trip)
    const b = await base(ctx, t.id)
    let q = ctx.db.from('expenses').select('*').eq('trip_id', t.id).is('deleted_at', null)
    if (from) q = q.gte('date', from)
    if (to) q = q.lte('date', to)
    const rows = unwrap(await q.order('date', { ascending: false }).limit(Math.min(Number(limit) || 100, 500))) as Row[]
    return rows.map(e => expenseOut(b, e))
  },
})

tool('get_balances', {
  description: 'Saldos por moneda (positivo = le deben) y los pagos mínimos para quedar a mano.',
  props: { trip: S.trip },
  async run(ctx, { trip }) {
    const t = await resolveTrip(ctx, trip)
    const b = await base(ctx, t.id)
    const [exp, set] = await Promise.all([
      ctx.db.from('expenses').select('id, currency, amount_minor, fx_rate, payers, shares').eq('trip_id', t.id).is('deleted_at', null),
      ctx.db.from('settlements').select('id, currency, amount_minor, fx_rate, from_id, to_id').eq('trip_id', t.id).is('deleted_at', null),
    ])
    const byCurrency = balancesByCurrency(
      (unwrap(exp) as Row[]).map(e => ({ id: e.id, currency: e.currency, amount: Number(e.amount_minor), fxRate: String(e.fx_rate), payers: e.payers, shares: e.shares })),
      (unwrap(set) as Row[]).map(s => ({ id: s.id, currency: s.currency, amount: Number(s.amount_minor), fxRate: String(s.fx_rate), fromId: s.from_id, toId: s.to_id })),
    )
    const name = (id: string) => b.members.find(m => m.id === id)?.name ?? '?'
    const transfers = simplifyByCurrency(byCurrency)
    return Object.fromEntries(Object.entries(byCurrency).map(([cur, bal]) => [cur, {
      balances: Object.fromEntries(Object.entries(bal).filter(([, v]) => v !== 0).map(([id, v]) => [name(id), money(v, cur)])),
      settle: (transfers[cur] ?? []).map(x => `${name(x.from)} le paga ${money(x.amount, cur)} a ${name(x.to)}`),
    }]))
  },
})

// ---- Itinerario ----

tool('add_chapter', {
  description: 'Agrega una etapa del viaje (una ciudad con fechas). Crea la ciudad si no existe y los días que falten.',
  write: true,
  props: {
    trip: S.trip,
    name: { type: 'string', description: 'Nombre de la etapa (suele ser la ciudad).' },
    city: { type: 'string', description: 'Ciudad. Sin valor: el nombre de la etapa.' },
    country: { type: 'string', description: 'Código ISO de 2 letras (IT, ES…).' },
    tz: { type: 'string', description: 'Zona IANA (Europe/Rome). Obligatoria si la ciudad es nueva.' },
    start_date: S.date, end_date: S.date,
    members: { ...S.names, description: 'Quiénes van. Sin valor: todas.' },
    emoji: S.text,
    currency: { type: 'string', description: 'Moneda sugerida para gastos (EUR…).' },
    color: { type: 'string', description: '#RRGGBB. Sin valor: el color principal de la paleta.' },
  },
  required: ['name', 'start_date', 'end_date'],
  async run(ctx, a) {
    assertDate(a.start_date, 'start_date')
    assertDate(a.end_date, 'end_date')
    if (a.end_date < a.start_date) throw new Error('end_date es anterior a start_date')
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const place = await ensurePlace(ctx, b, t.id, a.city ?? a.name, a.country, a.tz)
    const color = a.color ?? '#1677A8'
    const chapter = await insert(ctx, 'chapters', t.id, {
      name: a.name, color, accent: color, emoji: a.emoji ?? null, start_date: a.start_date, end_date: a.end_date,
      place_id: place.id, currency: a.currency?.toUpperCase() ?? null, member_ids: memberIds(b, a.members) ?? null,
      sort: b.chapters.length,
    })
    const existing = new Set((unwrap(await ctx.db.from('days').select('date').eq('trip_id', t.id).gte('date', a.start_date).lte('date', a.end_date)) as Row[]).map(d => d.date))
    const missing = dateRange(a.start_date, a.end_date).filter(d => !existing.has(d))
    if (missing.length) {
      unwrap(await ctx.db.from('days').insert(missing.map(date => stamp({ trip_id: t.id, date, chapter_id: chapter.id, place_id: place.id }))))
    }
    return { chapter_id: chapter.id, place: place.name, days_created: missing.length, days_already_there: existing.size }
  },
})

tool('update_chapter', {
  description: 'Edita una etapa: nombre, ciudad, fechas, quiénes van, emoji, moneda o color. Si cambian las fechas o la ciudad, acomoda los días (crea los que falten).',
  write: true,
  props: {
    trip: S.trip, chapter: { type: 'string', description: 'Nombre o id de la etapa.' }, name: S.text,
    city: { type: 'string', description: 'Ciudad. Si es nueva, crearla con country y tz.' },
    country: { type: 'string', description: 'Código ISO de 2 letras, para una ciudad nueva.' },
    tz: { type: 'string', description: 'Zona IANA, para una ciudad nueva.' },
    start_date: S.date, end_date: S.date, members: S.names, emoji: S.text, currency: S.text, color: S.text,
  },
  required: ['chapter'],
  async run(ctx, a) {
    assertDate(a.start_date, 'start_date')
    assertDate(a.end_date, 'end_date')
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const c = findChapter(b, a.chapter)
    const place = a.city ? await ensurePlace(ctx, b, t.id, a.city, a.country, a.tz) : null
    const start = a.start_date ?? c.start_date
    const end = a.end_date ?? c.end_date
    if (end < start) throw new Error('end_date es anterior a start_date')
    const row = await patch(ctx, 'chapters', t.id, c.id, {
      name: a.name, start_date: a.start_date, end_date: a.end_date, emoji: a.emoji, place_id: place?.id,
      currency: a.currency?.toUpperCase(), color: a.color, accent: a.color,
      member_ids: a.members ? memberIds(b, a.members) : undefined,
    })
    Object.assign(c, row)

    const days = unwrap(await ctx.db.from('days').select('*').eq('trip_id', t.id).is('deleted_at', null)) as Row[]
    const byDate = new Map(days.map(d => [d.date, d]))
    const inRange = new Set(dateRange(start, end))
    const missing = [...inRange].filter(d => !byDate.has(d))
    if (missing.length) {
      unwrap(await ctx.db.from('days').insert(missing.map(date => stamp({ trip_id: t.id, date, chapter_id: c.id, place_id: row.place_id }))))
    }
    let moved = 0
    for (const d of days) {
      const mine = d.chapter_id === c.id
      if (inRange.has(d.date) && (mine || !d.chapter_id)) {
        if (!mine || d.place_id !== row.place_id) {
          await patch(ctx, 'days', t.id, d.id, { chapter_id: c.id, place_id: row.place_id })
          moved++
        }
      } else if (mine && !inRange.has(d.date)) {
        const other = b.chapters.find(x => x.id !== c.id && x.start_date <= d.date && d.date <= x.end_date)
        await patch(ctx, 'days', t.id, d.id, { chapter_id: other?.id ?? null, place_id: other?.place_id ?? null })
        moved++
      }
    }
    return {
      id: row.id, name: row.name, city: b.places.find(p => p.id === row.place_id)?.name ?? null,
      start_date: row.start_date, end_date: row.end_date, members: memberNames(b, row.member_ids),
      days_created: missing.length, days_updated: moved,
    }
  },
})

tool('update_trip', {
  description: 'Edita el viaje: nombre, fechas de inicio y fin, o moneda principal. Las fechas tienen que cubrir todas las etapas.',
  write: true,
  props: { trip: S.trip, name: S.text, start_date: S.date, end_date: S.date, base_currency: { type: 'string', description: 'EUR, USD…' } },
  async run(ctx, a) {
    assertDate(a.start_date, 'start_date')
    assertDate(a.end_date, 'end_date')
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const start = a.start_date ?? t.start_date
    const end = a.end_date ?? t.end_date
    if (end < start) throw new Error('end_date es anterior a start_date')
    const outside = b.chapters.filter(c => c.start_date < start || c.end_date > end)
    if (outside.length) throw new Error(`Estas etapas quedan afuera de las fechas: ${outside.map(c => `${c.name} (${c.start_date} a ${c.end_date})`).join(', ')}. Movelas primero.`)
    const fields = Object.fromEntries(Object.entries({
      name: a.name, start_date: a.start_date, end_date: a.end_date, base_currency: a.base_currency?.toUpperCase(),
    }).filter(([, v]) => v !== undefined))
    if (!Object.keys(fields).length) throw new Error('No hay nada para cambiar.')
    const row = unwrap(await ctx.db.from('trips').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', t.id).select().maybeSingle()) as Row | null
    if (!row) throw new Error('No pude editar el viaje.')
    return { slug: row.slug, name: row.name, start_date: row.start_date, end_date: row.end_date, base_currency: row.base_currency }
  },
})

tool('set_day', {
  description: 'Título y notas de un día del itinerario.',
  write: true,
  props: { trip: S.trip, date: S.date, title: S.text, notes: S.text },
  required: ['date'],
  async run(ctx, a) {
    assertDate(a.date)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const day = await dayFor(ctx, b, t.id, a.date)
    const row = await patch(ctx, 'days', t.id, day.id, { title: a.title, notes: a.notes })
    return { date: row.date, title: row.title, notes: row.notes }
  },
})

tool('add_plan', {
  description: 'Agrega un plan. Con fecha va al itinerario de ese día; sin fecha queda como idea.',
  write: true,
  props: {
    trip: S.trip, title: S.text, date: { ...S.date, description: 'YYYY-MM-DD. Sin valor: idea.' }, time: S.time, notes: S.text,
    maps_url: S.text, chapter: { type: 'string', description: 'Etapa (para ideas sin fecha).' }, group: { type: 'string', description: 'Agrupador de ideas (ej. "Museos").' },
  },
  required: ['title'],
  async run(ctx, a) {
    assertDate(a.date)
    assertTime(a.time)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const day = a.date ? await dayFor(ctx, b, t.id, a.date) : null
    const chapterId = a.chapter ? findByName(b.chapters, a.chapter, 'la etapa').id : day ? chapterForDate(b, a.date, t.member_id)?.id ?? day.chapter_id : null
    const row = await insert(ctx, 'plans', t.id, {
      title: a.title, day_id: day?.id ?? null, chapter_id: chapterId, start_time: a.time ?? null, notes: a.notes ?? null,
      maps_url: a.maps_url ?? null, group_label: a.group ?? null, proposed_by: t.member_id,
    })
    return { id: row.id, title: row.title, date: a.date ?? null, kind: day ? 'itinerario' : 'idea' }
  },
})

tool('update_plan', {
  description: 'Edita un plan o idea. Con date se pasa al itinerario de ese día; con date = "" vuelve a ser idea.',
  write: true,
  props: {
    trip: S.trip, id: S.id, title: S.text, date: S.text, time: S.time, notes: S.text, maps_url: S.text,
    status: { type: 'string', enum: ['pending', 'done', 'skipped'] },
  },
  required: ['id'],
  async run(ctx, a) {
    if (a.date) assertDate(a.date)
    assertTime(a.time)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const fields: Row = { title: a.title, start_time: a.time, notes: a.notes, maps_url: a.maps_url, status: a.status }
    if (a.date === '') fields.day_id = null
    else if (a.date) {
      const day = await dayFor(ctx, b, t.id, a.date)
      fields.day_id = day.id
      fields.chapter_id = chapterForDate(b, a.date, t.member_id)?.id ?? day.chapter_id
    }
    const row = await patch(ctx, 'plans', t.id, a.id, fields)
    return { id: row.id, title: row.title, status: row.status, kind: row.day_id ? 'itinerario' : 'idea' }
  },
})

tool('delete_plan', {
  description: 'Borra un plan o idea (queda en el historial de la app).',
  write: true,
  destructive: true,
  props: { trip: S.trip, id: S.id },
  required: ['id'],
  async run(ctx, a) {
    const t = await resolveTrip(ctx, a.trip)
    const row = await patch(ctx, 'plans', t.id, a.id, { deleted_at: new Date().toISOString() })
    return { deleted: row.title }
  },
})

const TRANSPORT_PROPS = {
  trip: S.trip, kind: { type: 'string', enum: ['flight', 'bus', 'train', 'car', 'ferry', 'other'] },
  status: { type: 'string', enum: ['pending', 'booked', 'cancelled'], description: 'Default booked.' },
  from: { type: 'string', description: 'Origen (texto: "Roma Termini", "EZE").' },
  to: { type: 'string', description: 'Destino.' },
  depart_date: S.date, depart_time: S.time, depart_tz: { type: 'string', description: 'Zona IANA del origen. Sin valor: la de la etapa de esa fecha.' },
  arrive_date: S.date, arrive_time: S.time, arrive_tz: { type: 'string', description: 'Zona IANA del destino. Sin valor: la de la etapa de esa fecha.' },
  code: { type: 'string', description: 'Vuelo o tren (IB1874).' }, carrier: S.text, booking_ref: S.text, notes: S.text,
}

tool('add_transport', {
  description: 'Agrega un traslado (vuelo, tren, micro…). Las horas van en la hora local de cada ciudad.',
  write: true,
  props: TRANSPORT_PROPS,
  required: ['kind', 'from', 'to'],
  async run(ctx, a) {
    for (const d of [a.depart_date, a.arrive_date]) assertDate(d)
    for (const h of [a.depart_time, a.arrive_time]) assertTime(h)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const dep = instant(b, a.depart_date, a.depart_time, a.depart_tz)
    const arr = instant(b, a.arrive_date, a.arrive_time, a.arrive_tz)
    const row = await insert(ctx, 'transports', t.id, {
      kind: a.kind, status: a.status ?? 'booked', origin_label: a.from, dest_label: a.to,
      depart_at: dep.at, depart_tz: dep.tz, arrive_at: arr.at, arrive_tz: arr.tz,
      code: a.code ?? null, carrier: a.carrier ?? null, booking_ref: a.booking_ref ?? null, notes: a.notes ?? null,
    })
    return { id: row.id }
  },
})

tool('update_transport', {
  description: 'Edita un traslado (id de get_itinerary). Solo cambia lo que se pasa; fecha y hora se pueden cambiar por separado.',
  write: true,
  props: { ...TRANSPORT_PROPS, id: S.id },
  required: ['id'],
  async run(ctx, a) {
    for (const d of [a.depart_date, a.arrive_date]) assertDate(d)
    for (const h of [a.depart_time, a.arrive_time]) assertTime(h)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const cur = await getRow(ctx, 'transports', t.id, a.id)
    const moved = (prefix: 'depart' | 'arrive') => {
      const date = a[`${prefix}_date`], time = a[`${prefix}_time`], tz = a[`${prefix}_tz`]
      if (date === undefined && time === undefined && tz === undefined) return {}
      const was = localDateTime(cur[`${prefix}_at`], cur[`${prefix}_tz`])
      const next = instant(b, date ?? was.date, time ?? was.time, tz ?? cur[`${prefix}_tz`] ?? undefined)
      return { [`${prefix}_at`]: next.at, [`${prefix}_tz`]: next.tz }
    }
    const row = await patch(ctx, 'transports', t.id, a.id, {
      kind: a.kind, status: a.status, origin_label: a.from, dest_label: a.to,
      code: a.code, carrier: a.carrier, booking_ref: a.booking_ref, notes: a.notes,
      ...moved('depart'), ...moved('arrive'),
    })
    return { id: row.id, from: row.origin_label, to: row.dest_label, depart: Object.values(localDateTime(row.depart_at, row.depart_tz)).join(' ') || null }
  },
})

tool('delete_transport', {
  description: 'Borra un traslado.',
  write: true,
  destructive: true,
  props: { trip: S.trip, id: S.id },
  required: ['id'],
  async run(ctx, a) {
    const t = await resolveTrip(ctx, a.trip)
    const row = await patch(ctx, 'transports', t.id, a.id, { deleted_at: new Date().toISOString() })
    return { deleted: `${row.origin_label} → ${row.dest_label}` }
  },
})

const STAY_PROPS = {
  trip: S.trip, name: S.text, kind: { type: 'string', description: 'Airbnb, hotel, hostel…' },
  status: { type: 'string', enum: ['pending', 'booked', 'cancelled'], description: 'Default booked.' },
  check_in_date: S.date, check_in_time: S.time, check_out_date: S.date, check_out_time: S.time,
  address: S.text, booking_url: S.text, maps_url: S.text, contact: S.text, notes: S.text,
}

tool('add_stay', {
  description: 'Agrega un alojamiento.',
  write: true,
  props: STAY_PROPS,
  required: ['name'],
  async run(ctx, a) {
    for (const d of [a.check_in_date, a.check_out_date]) assertDate(d)
    for (const h of [a.check_in_time, a.check_out_time]) assertTime(h)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const row = await insert(ctx, 'stays', t.id, {
      name: a.name, kind: a.kind ?? null, status: a.status ?? 'booked',
      chapter_id: a.check_in_date ? chapterForDate(b, a.check_in_date, t.member_id)?.id ?? null : null,
      check_in_date: a.check_in_date ?? null, check_in_time: a.check_in_time ?? null,
      check_out_date: a.check_out_date ?? null, check_out_time: a.check_out_time ?? null,
      address: a.address ?? null, booking_url: a.booking_url ?? null, maps_url: a.maps_url ?? null,
      contact: a.contact ?? null, notes: a.notes ?? null,
    })
    return { id: row.id }
  },
})

tool('update_stay', {
  description: 'Edita un alojamiento (id de get_itinerary). Solo cambia lo que se pasa.',
  write: true,
  props: { ...STAY_PROPS, id: S.id },
  required: ['id'],
  async run(ctx, a) {
    for (const d of [a.check_in_date, a.check_out_date]) assertDate(d)
    for (const h of [a.check_in_time, a.check_out_time]) assertTime(h)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const row = await patch(ctx, 'stays', t.id, a.id, {
      name: a.name, kind: a.kind, status: a.status,
      chapter_id: a.check_in_date ? chapterForDate(b, a.check_in_date, t.member_id)?.id ?? null : undefined,
      check_in_date: a.check_in_date, check_in_time: a.check_in_time, check_out_date: a.check_out_date, check_out_time: a.check_out_time,
      address: a.address, booking_url: a.booking_url, maps_url: a.maps_url, contact: a.contact, notes: a.notes,
    })
    return { id: row.id, name: row.name, check_in: row.check_in_date, check_out: row.check_out_date }
  },
})

tool('delete_stay', {
  description: 'Borra un alojamiento.',
  write: true,
  destructive: true,
  props: { trip: S.trip, id: S.id },
  required: ['id'],
  async run(ctx, a) {
    const t = await resolveTrip(ctx, a.trip)
    const row = await patch(ctx, 'stays', t.id, a.id, { deleted_at: new Date().toISOString() })
    return { deleted: row.name }
  },
})

// ---- Gastos ----

const PAYMENT_PROPS = {
  payment_method: { type: 'string', description: 'Con qué se pagó (ej. "Visa Galicia", "efectivo").' },
  charged_amount: { type: 'number', description: 'Lo que se cobró en otra moneda (ej. el resumen de la tarjeta en USD). Solo informativo, no cambia los saldos.' },
  charged_currency: { type: 'string', description: 'Moneda de charged_amount (USD…).' },
}

function paymentFields(a: Row): Row {
  if ((a.charged_amount === undefined) !== (a.charged_currency === undefined)) throw new Error('charged_amount y charged_currency van juntos.')
  const cur = a.charged_currency ? String(a.charged_currency).toUpperCase() : undefined
  return {
    payment_method: a.payment_method === '' ? null : a.payment_method,
    charged_currency: a.charged_amount === null || a.charged_amount === 0 ? null : cur,
    charged_amount_minor: a.charged_amount === null || a.charged_amount === 0 ? null : cur ? toMinor(a.charged_amount, cur) : undefined,
  }
}

function payerIds(b: Base, paidBy: unknown): string[] | undefined {
  if (paidBy === undefined || paidBy === null || paidBy === '') return undefined
  const names = Array.isArray(paidBy) ? paidBy : [paidBy]
  return [...new Set(names.map(n => findByName(b.members, String(n), 'a quien pagó').id))]
}

function splitExpense(id: string, total: number, currency: string, payers: string[], among: string[]) {
  const mode = among.length === 1 ? 'personal' : 'equal'
  const paid = computeSplit({ mode: 'equal', total, currency, entries: payers.map(memberId => ({ memberId })), seed: id })
  if (!paid.ok) throw new Error(paid.error)
  const split = computeExpense({ id, amount: total, currency, payers: paid.value, split: { mode, entries: among.map(memberId => ({ memberId })) } })
  if (!split.ok) throw new Error(split.error)
  return {
    split_mode: mode, payers: split.value.payers, shares: split.value.shares,
    split_inputs: Object.fromEntries(Object.keys(split.value.shares).map(k => [k, 1])),
  }
}

tool('add_expense', {
  description: 'Anota un gasto compartido. Por default lo pagó la cuenta logueada y se divide en partes iguales entre quienes van a la etapa de esa fecha.',
  write: true,
  props: {
    trip: S.trip, description: S.text,
    amount: { type: 'number', description: 'Monto total, en la moneda en que se pagó (12.5).' },
    currency: { type: 'string', description: 'EUR, USD… Sin valor: la de la etapa o la del viaje.' },
    date: { ...S.date, description: 'YYYY-MM-DD. Sin valor: hoy.' },
    category: { type: 'string', enum: CATEGORIES.map(c => c.id) },
    paid_by: { type: 'array', items: { type: 'string' }, description: 'Quién pagó. Varias = pagaron a medias (partes iguales). Sin valor: la cuenta logueada.' },
    split_among: { ...S.names, description: 'Entre quiénes se divide. Sin valor: quienes van a esa etapa. Una sola persona = gasto personal.' },
    note: S.text,
    ...PAYMENT_PROPS,
  },
  required: ['description', 'amount'],
  async run(ctx, a) {
    assertDate(a.date)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const date = a.date ?? todayFor(b)
    const payers = payerIds(b, a.paid_by) ?? [t.member_id]
    const chapter = chapterForDate(b, date, payers[0])
    const currency = String(a.currency ?? chapter?.currency ?? t.base_currency).toUpperCase()
    const total = toMinor(a.amount, currency)
    const among = memberIds(b, a.split_among) ?? chapterMembers(chapter as { member_ids: string[] | null } | null, b.members.map(m => m.id))
    const id = crypto.randomUUID()
    const pay = paymentFields(a)
    const row = await insert(ctx, 'expenses', t.id, {
      id, description: a.description, category: a.category ?? 'otros', currency, amount_minor: total,
      fx_rate: '1', fx_source: 'same', base_amount_minor: total, date,
      chapter_id: chapter?.id ?? null, place_id: chapter?.place_id ?? null,
      ...splitExpense(id, total, currency, payers, among),
      note: a.note ?? null,
      payment_method: pay.payment_method ?? null, charged_amount_minor: pay.charged_amount_minor ?? null, charged_currency: pay.charged_currency ?? null,
    })
    return expenseOut(b, row)
  },
})

tool('update_expense', {
  description: 'Edita un gasto (id de list_expenses). Solo cambia lo que se pasa. Si cambian el monto, quién pagó o entre quiénes, se vuelve a dividir en partes iguales (y si pagaron varias, el pago también) (los gastos con división a mano se editan en la app).',
  write: true,
  props: {
    trip: S.trip, id: S.id, description: S.text,
    amount: { type: 'number', description: 'Monto total, en la moneda en que se pagó.' },
    currency: S.text, date: S.date,
    category: { type: 'string', enum: CATEGORIES.map(c => c.id) },
    paid_by: { type: 'array', items: { type: 'string' }, description: 'Quién pagó. Varias = a medias (partes iguales).' },
    split_among: S.names,
    note: S.text,
    ...PAYMENT_PROPS,
  },
  required: ['id'],
  async run(ctx, a) {
    assertDate(a.date)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const e = await getRow(ctx, 'expenses', t.id, a.id)
    const currency = a.currency ? String(a.currency).toUpperCase() : e.currency
    const fields: Row = { description: a.description, category: a.category, note: a.note, date: a.date, currency: a.currency ? currency : undefined, ...paymentFields(a) }
    const payers = Object.keys(e.payers ?? {})
    if (a.date) {
      const chapter = chapterForDate(b, a.date, payers[0])
      fields.chapter_id = chapter?.id ?? null
      fields.place_id = chapter?.place_id ?? null
    }
    if (a.amount !== undefined || a.currency || a.paid_by || a.split_among) {
      const plain = e.split_mode === 'equal' || e.split_mode === 'personal'
      if (!plain && !a.split_among) throw new Error('Este gasto tiene una división a mano: pasá split_among para dividirlo en partes iguales, o editalo en la app.')
      const total = a.amount !== undefined ? toMinor(a.amount, currency) : Number(e.amount_minor)
      const among = memberIds(b, a.split_among) ?? Object.keys(e.shares ?? {})
      Object.assign(fields, { amount_minor: total, base_amount_minor: total, ...splitExpense(e.id, total, currency, payerIds(b, a.paid_by) ?? payers, among) })
    }
    return expenseOut(b, await patch(ctx, 'expenses', t.id, e.id, fields))
  },
})

tool('delete_expense', {
  description: 'Borra un gasto (queda en el historial de la app y se puede deshacer desde ahí).',
  write: true,
  destructive: true,
  props: { trip: S.trip, id: S.id },
  required: ['id'],
  async run(ctx, a) {
    const t = await resolveTrip(ctx, a.trip)
    const row = await patch(ctx, 'expenses', t.id, a.id, { deleted_at: new Date().toISOString() })
    return { deleted: row.description }
  },
})
