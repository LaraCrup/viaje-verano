/**
 * Filas de prueba: lo que se carga con una fecha simulada (/?fecha=2027-01-06).
 *
 * Es SOLO DE ESTE CELULAR: se escribe directo en IndexedDB sin pasar por la cola, así que no
 * se sube a Supabase ni les llega a las demás. Se borra solo al volver a la fecha real.
 */
import { getDb, type SyncTable } from '~/sync/db'

/** Marca que distingue lo de prueba de lo real. Nunca viaja al servidor. */
const TEST_FLAG = '__test'

/** ¿Esta fila es de prueba? Si lo es, no se manda al servidor ni se borra para las demás. */
export function isTestRow(row: unknown): boolean {
  return !!(row as Record<string, unknown> | null)?.[TEST_FLAG]
}

/** Guarda una fila solo en este celular: no entra a la cola ni viaja al servidor. */
export async function saveTestRow<T extends { id: string; trip_id: string }>(table: SyncTable, row: T): Promise<T> {
  const at = new Date().toISOString()
  const full = JSON.parse(JSON.stringify({ deleted_at: null, created_at: at, ...row, client_updated_at: at, [TEST_FLAG]: true }))
  await getDb().table_(table).put(full)
  return full
}

/** Tablas donde puede haber filas de prueba. */
const TEST_TABLES: SyncTable[] = ['envelopes', 'roulette_spins', 'game_results', 'camera_shots']

/** Borra todo lo de prueba, con sus fotos. No toca nada real. */
export async function clearTestRows(): Promise<void> {
  const db = getDb()
  for (const t of TEST_TABLES) {
    const rows = await db.table_(t).filter(isTestRow).toArray()
    if (!rows.length) continue
    await db.table_(t).bulkDelete(rows.map(r => r.id))
    await db.files.bulkDelete(rows.flatMap(r => [r.storage_path, ...(r.photo_paths ?? [])]).filter(Boolean))
  }
}
