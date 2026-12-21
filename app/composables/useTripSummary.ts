/**
 * El viaje en texto para mandar por WhatsApp (familia): traslados, alojamientos y día por día.
 * Sale de lo que le toca ver a la integrante de este celular, sin gastos ni planes.
 */
import { dateRange } from '#shared/time/trip'
import { formatDayShort, formatDayNumeric, localParts } from '#shared/time/tz'
import type { Transport } from '#shared/types/domain'
import { KIND_LABEL, transportTitle } from '~/utils/transport'

export function useTripSummary() {
  const { data, chapterForDate, placeForDate, dayByDate } = useTripData()
  const scope = useScope()

  function when(at: string | null, tz: string | null) {
    if (!at) return null
    const p = localParts(new Date(at), tz ?? 'UTC')
    return { date: p.date, text: `${formatDayShort(p.date)}, ${p.time}` }
  }

  function transportLine(t: Transport) {
    const dep = when(t.depart_at, t.depart_tz)
    const arr = when(t.arrive_at, t.arrive_tz)
    const what = [KIND_LABEL[t.kind] ?? 'Traslado', t.code].filter(Boolean).join(' ')
    const parts = [`• ${dep?.text ?? 'Sin fecha'} · ${what}: ${transportTitle(t)}`]
    if (arr) parts.push(`  Llega ${arr.date === dep?.date ? arr.text.split(', ')[1] : arr.text}`)
    if (t.carrier) parts.push(`  ${t.carrier}`)
    return parts.join('\n')
  }

  function text(): string {
    if (!data.trip) return ''
    const w = scope.window.value ?? { start: data.trip.start_date, end: data.trip.end_date }
    const out: string[] = [`*${data.trip.name}*`, `${formatDayNumeric(w.start)} al ${formatDayNumeric(w.end)}`]

    const transports = scope.transports.value.filter(t => t.status !== 'cancelled')
    if (transports.length) out.push('', '✈️ *Vuelos y traslados*', ...transports.map(transportLine))

    const stays = scope.stays.value.filter(s => s.status !== 'cancelled')
    if (stays.length) {
      out.push('', '🛏️ *Alojamientos*')
      for (const s of stays) {
        const dates = s.check_in_date && s.check_out_date ? `${formatDayNumeric(s.check_in_date)} al ${formatDayNumeric(s.check_out_date)}` : 'Sin fechas'
        out.push(`• ${dates} · ${s.name}`)
        if (s.address) out.push(`  ${s.address}`)
      }
    }

    out.push('', '📅 *Día por día*')
    for (const date of dateRange(w.start, w.end)) {
      const city = placeForDate(date)?.name ?? chapterForDate(date)?.name
      const title = dayByDate.value.get(date)?.title
      out.push(`• ${formatDayShort(date)}${city ? ` · ${city}` : ''}${title ? ` · ${title}` : ''}`)
    }
    return out.join('\n')
  }

  async function share(): Promise<'shared' | 'opened'> {
    const body = text()
    if (navigator.share) {
      try {
        await navigator.share({ text: body })
        return 'shared'
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'shared'
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(body)}`, '_blank')
    return 'opened'
  }

  return { text, share }
}
