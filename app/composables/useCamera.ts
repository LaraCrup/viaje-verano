/**
 * La cámara descartable.
 *
 * El rollo, el disparo y el revelado. La foto se guarda en el celular en el
 * momento (aunque no haya señal) y se sube cuando hay; nadie la ve hasta la
 * ceremonia de la última noche.
 */
import type { CameraShot } from '#shared/types/domain'
import { canReveal, nextToReveal, revealed, rollState, shotsOf } from '#shared/camera/roll'
import { fullPlace } from '#shared/camera/place'
import { getDb } from '~/sync/db'
import { storeFile } from '~/sync/files'

export function useCamera() {
  const { data, me, placeForDate, chapterForDate, placeById } = useTripData()
  const scope = useScope()
  const { tripId } = useSession()
  const { now, today } = useNow()

  const shots = computed(() => data.camera_shots as CameraShot[])
  const myShots = computed(() => (me.value ? shotsOf(shots.value, me.value.id) : []))
  // Las que entran por un sobre van al álbum pero no gastan del rollo.
  const rollShots = computed(() => myShots.value.filter(s => !s.envelope_id))
  const roll = computed(() => rollState(today.value, scope.window.value, rollShots.value.length))
  const shotToday = computed(() => rollShots.value.filter(s => s.date === today.value).length)

  /** La ceremonia se abre el último día del viaje del grupo. */
  const revealOpen = computed(() => canReveal(today.value, data.trip?.end_date))
  const pending = computed(() => (revealOpen.value ? nextToReveal(shots.value) : null))
  const album = computed(() => revealed(shots.value))

  /** Zona horaria del lugar donde estoy (para que la hora de la foto sea la de verdad). */
  function tzNow(): string {
    return placeForDate(today.value)?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC'
  }

  /** Guarda una foto recién sacada. Devuelve la fila, o null si no quedaba rollo. */
  async function shoot(blob: Blob, position: { lat: number; lon: number } | null): Promise<CameraShot | null> {
    if (!me.value || !roll.value.canShoot) return null
    const stored = await storeFile(tripId.value, 'camara', blob)
    const row = await saveRow('camera_shots', {
      member_id: me.value.id,
      date: today.value,
      shot_at: now.value.toISOString(),
      tz: tzNow(),
      storage_path: stored.path,
      lat: position?.lat ?? null,
      lon: position?.lon ?? null,
      place_label: null,
      place_id: placeForDate(today.value)?.id ?? null,
      chapter_id: chapterForDate(today.value)?.id ?? null,
      revealed_at: null,
    })
    void resolvePlaces()
    return row as CameraShot
  }

  /** Abre una foto en la ceremonia (le pone la hora del revelado y se la muestra a todas). */
  async function reveal(shot: CameraShot) {
    if (shot.revealed_at) return
    const revealed_at = new Date().toISOString()
    // Las fotos del panel de pruebas no existen en el servidor: se revelan solo acá.
    if (isTestRow(shot)) {
      await getDb().camera_shots.update(shot.id, { revealed_at })
      return
    }
    await saveRow('camera_shots', { ...shot, revealed_at })
  }

  /**
   * Completa el nombre del lugar de las fotos propias que lo tengan pendiente.
   * Cada una resuelve las suyas: así no hay seis celulares preguntando lo mismo.
   */
  let resolving = false
  async function resolvePlaces() {
    if (resolving || !navigator.onLine) return
    const missing = myShots.value.filter(s => s.lat != null && s.lon != null && !s.place_label)
    if (!missing.length) return
    resolving = true
    try {
      for (const s of missing) {
        if (isTestRow(s)) continue // las de prueba ya vienen con su nombre
        const found = await reverseGeocode(s.lat!, s.lon!)
        if (found?.label) await saveRow('camera_shots', { ...s, place_label: found.label })
      }
    } finally {
      resolving = false
    }
  }

  /** "Annette · Niza", o la ciudad de la etapa si el GPS no dio nada. */
  function placeOf(shot: CameraShot): string | null {
    const city = shot.place_id ? placeById.value.get(shot.place_id)?.name ?? null : null
    return fullPlace(shot.place_label, city)
  }

  return { shots, myShots, roll, shotToday, revealOpen, pending, album, shoot, reveal, resolvePlaces, placeOf }
}
