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
import { computeExpense } from '#shared/money/split'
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
Estructura: el viaje se divide en etapas (una ciudad, fechas y quiénes van). Cada etapa tiene sus días; los planes van en un día (itinerario) o sin día (ideas). Para armar un viaje: add_chapter por ciudad (crea la ciudad y los días), después planes, traslados y alojamientos.
Gastos: add_expense con el monto en la moneda en que se pagó (sin convertir). Por default lo pagó quien está logueada y se divide en partes iguales entre quienes van a la etapa de esa fecha. Las personas van por nombre. get_balances da quién le debe a quién.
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

const money = (minor: number, currency: string) => formatMoney(minor, currency)

function expenseOut(b: Base, e: Row) {
  const name = (id: string) => b.members.find(m => m.id === id)?.name ?? '?'
  return {
    id: e.id, date: e.date, description: e.description, category: e.category,
    amount: money(Number(e.amount_minor), e.currency),
    paid_by: Object.keys(e.payers ?? {}).map(name),
    split_among: Object.keys(e.shares ?? {}).map(name),
    note: e.note,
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
        depart: x.depart_at && x.depart_tz ? `${localParts(new Date(x.depart_at), x.depart_tz).date} ${localParts(new Date(x.depart_at), x.depart_tz).hour.toString().padStart(2, '0')}:${localParts(new Date(x.depart_at), x.depart_tz).minute.toString().padStart(2, '0')}` : null,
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
    const cityName = a.city ?? a.name
    let place = b.places.find(p => norm(p.name) === norm(cityName))
    if (!place) {
      if (!a.tz) throw new Error(`La ciudad ${cityName} es nueva: falta tz (zona IANA, ej. Europe/Rome).`)
      place = await insert(ctx, 'places', t.id, { name: cityName, country: a.country?.toUpperCase() ?? null, tz: a.tz })
    }
    const color = a.color ?? '#1677A8'
    const chapter = await insert(ctx, 'chapters', t.id, {
      name: a.name, color, accent: color, emoji: a.emoji ?? null, start_date: a.start_date, end_date: a.end_date,
      place_id: place.id, currency: a.currency?.toUpperCase() ?? null, member_ids: memberIds(b, a.members) ?? null,
      sort: b.chapters.length,
    })
    const existing = new Set((unwrap(await ctx.db.from('days').select('date').eq('trip_id', t.id).gte('date', a.start_date).lte('date', a.end_date)) as Row[]).map(d => d.date))
    const missing = dateRange(a.start_date, a.end_date).filter(d => !existing.has(d))
    if (missing.length) {
      unwrap(await ctx.db.from('days').insert(missing.map(date => stamp({ trip_id: t.id, date, chapter_id: chapter.id, place_id: place!.id }))))
    }
    return { chapter_id: chapter.id, place: place.name, days_created: missing.length, days_already_there: existing.size }
  },
})

tool('update_chapter', {
  description: 'Edita una etapa: nombre, fechas, quiénes van, emoji, moneda o color. No mueve los días: si cambian las fechas, los nuevos se crean con add_chapter o al cargar planes.',
  write: true,
  props: { trip: S.trip, chapter: { type: 'string', description: 'Nombre o id de la etapa.' }, name: S.text, start_date: S.date, end_date: S.date, members: S.names, emoji: S.text, currency: S.text, color: S.text },
  required: ['chapter'],
  async run(ctx, a) {
    assertDate(a.start_date, 'start_date')
    assertDate(a.end_date, 'end_date')
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const c = b.chapters.find(x => x.id === a.chapter) ?? findByName(b.chapters, a.chapter, 'la etapa')
    const row = await patch(ctx, 'chapters', t.id, c.id, {
      name: a.name, start_date: a.start_date, end_date: a.end_date, emoji: a.emoji,
      currency: a.currency?.toUpperCase(), color: a.color, accent: a.color,
      member_ids: a.members ? memberIds(b, a.members) : undefined,
    })
    return { id: row.id, name: row.name, start_date: row.start_date, end_date: row.end_date, members: memberNames(b, row.member_ids) }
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

tool('add_transport', {
  description: 'Agrega un traslado (vuelo, tren, micro…). Las horas van en la hora local de cada ciudad.',
  write: true,
  props: {
    trip: S.trip, kind: { type: 'string', enum: ['flight', 'bus', 'train', 'car', 'ferry', 'other'] },
    status: { type: 'string', enum: ['pending', 'booked', 'cancelled'], description: 'Default booked.' },
    from: { type: 'string', description: 'Origen (texto: "Roma Termini", "EZE").' },
    to: { type: 'string', description: 'Destino.' },
    depart_date: S.date, depart_time: S.time, depart_tz: { type: 'string', description: 'Zona IANA del origen. Sin valor: la de la etapa de esa fecha.' },
    arrive_date: S.date, arrive_time: S.time, arrive_tz: { type: 'string', description: 'Zona IANA del destino. Sin valor: la de la etapa de esa fecha.' },
    code: { type: 'string', description: 'Vuelo o tren (IB1874).' }, carrier: S.text, booking_ref: S.text, notes: S.text,
  },
  required: ['kind', 'from', 'to'],
  async run(ctx, a) {
    for (const d of [a.depart_date, a.arrive_date]) assertDate(d)
    for (const h of [a.depart_time, a.arrive_time]) assertTime(h)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const at = (date?: string, time?: string, tz?: string) => {
      if (!date || !time) return { at: null, tz: tz ?? null }
      const zone = tz ?? placeTz(b, chapterForDate(b, date)?.place_id)
      if (!zone) throw new Error(`No sé la zona horaria del ${date}: pasá la zona IANA.`)
      return { at: zonedToUtc(date, time, zone).toISOString(), tz: zone }
    }
    const dep = at(a.depart_date, a.depart_time, a.depart_tz)
    const arr = at(a.arrive_date, a.arrive_time, a.arrive_tz)
    const row = await insert(ctx, 'transports', t.id, {
      kind: a.kind, status: a.status ?? 'booked', origin_label: a.from, dest_label: a.to,
      depart_at: dep.at, depart_tz: dep.tz, arrive_at: arr.at, arrive_tz: arr.tz,
      code: a.code ?? null, carrier: a.carrier ?? null, booking_ref: a.booking_ref ?? null, notes: a.notes ?? null,
    })
    return { id: row.id }
  },
})

tool('add_stay', {
  description: 'Agrega un alojamiento.',
  write: true,
  props: {
    trip: S.trip, name: S.text, kind: { type: 'string', description: 'Airbnb, hotel, hostel…' },
    status: { type: 'string', enum: ['pending', 'booked', 'cancelled'], description: 'Default booked.' },
    check_in_date: S.date, check_in_time: S.time, check_out_date: S.date, check_out_time: S.time,
    address: S.text, booking_url: S.text, maps_url: S.text, contact: S.text, notes: S.text,
  },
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

// ---- Gastos ----

tool('add_expense', {
  description: 'Anota un gasto compartido. Por default lo pagó la cuenta logueada y se divide en partes iguales entre quienes van a la etapa de esa fecha.',
  write: true,
  props: {
    trip: S.trip, description: S.text,
    amount: { type: 'number', description: 'Monto total, en la moneda en que se pagó (12.5).' },
    currency: { type: 'string', description: 'EUR, USD… Sin valor: la de la etapa o la del viaje.' },
    date: { ...S.date, description: 'YYYY-MM-DD. Sin valor: hoy.' },
    category: { type: 'string', enum: CATEGORIES.map(c => c.id) },
    paid_by: { type: 'string', description: 'Quién pagó. Sin valor: la cuenta logueada.' },
    split_among: { ...S.names, description: 'Entre quiénes se divide. Sin valor: quienes van a esa etapa. Una sola persona = gasto personal.' },
    note: S.text,
  },
  required: ['description', 'amount'],
  async run(ctx, a) {
    assertDate(a.date)
    const t = await resolveTrip(ctx, a.trip)
    const b = await base(ctx, t.id)
    const date = a.date ?? todayFor(b)
    const payer = a.paid_by ? findByName(b.members, a.paid_by, 'a quien pagó').id : t.member_id
    const chapter = chapterForDate(b, date, payer)
    const currency = String(a.currency ?? chapter?.currency ?? t.base_currency).toUpperCase()
    const total = Math.round(Number(a.amount) * 10 ** minorDigits(currency))
    if (!Number.isFinite(total) || total <= 0) throw new Error(`Monto inválido: ${a.amount}`)
    const among = memberIds(b, a.split_among) ?? chapterMembers(chapter as { member_ids: string[] | null } | null, b.members.map(m => m.id))
    const mode = among.length === 1 ? 'personal' : 'equal'
    const id = crypto.randomUUID()
    const split = computeExpense({ id, amount: total, currency, payers: { [payer]: total }, split: { mode, entries: among.map(memberId => ({ memberId })) } })
    if (!split.ok) throw new Error(split.error)
    const row = await insert(ctx, 'expenses', t.id, {
      id, description: a.description, category: a.category ?? 'otros', currency, amount_minor: total,
      fx_rate: '1', fx_source: 'same', base_amount_minor: total, date,
      chapter_id: chapter?.id ?? null, place_id: chapter?.place_id ?? null,
      split_mode: mode, payers: split.value.payers, shares: split.value.shares,
      split_inputs: Object.fromEntries(Object.keys(split.value.shares).map(k => [k, 1])),
      note: a.note ?? null,
    })
    return expenseOut(b, row)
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
