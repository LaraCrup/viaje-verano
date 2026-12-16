/**
 * Archivos (pasajes, tarjetas de embarque, tickets, fotos).
 *
 * - La ruta se decide al momento de adjuntar, así la fila que la referencia se
 *   puede guardar enseguida aunque no haya señal; el archivo se sube después.
 * - Todo lo que se abre una vez queda guardado en el celular (IndexedDB) y se
 *   puede ver sin conexión. "Bajar todo" descarga lo que falte.
 * - Las fotos se achican antes de subir (roaming caro).
 * - Nunca se guarda el `File` que entrega el selector: en iPhone es solo una referencia al
 *   original y, pasado un rato, se sube vacío (así se perdieron los primeros PDF). Se copia.
 */
import { sb, uuid } from '~/lib/supabase'
import { getDb } from './db'

const BUCKET = 'trip-files'
/** Límite del bucket. */
const MAX_BYTES = 20 * 1024 * 1024

/**
 * Cómo está cada archivo que no está bien del todo:
 * - pending: en este celular, todavía sin subir.
 * - broken:  este celular lo tenía sin subir y ya no lo puede leer; hay que cargarlo de nuevo.
 * - missing: no está en la nube (el celular de quien lo cargó todavía no lo subió).
 * - offline: no se pudo bajar por falta de señal.
 */
export type FileIssue = 'pending' | 'broken' | 'missing' | 'offline'
export const fileIssues = reactive<Record<string, FileIssue | undefined>>({})

/** Error con un texto que se le puede mostrar a quien está cargando el archivo. */
export class FileProblem extends Error {}

export function newFilePath(tripId: string, kind: string, mime: string): string {
  const ext = mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg'
  return `${tripId}/${kind}/${uuid()}.${ext}`
}

/** Achica una foto a 1600 px de lado y JPEG 0,78. Los PDF quedan igual. */
export async function compressIfImage(file: File | Blob): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.78))
    return blob && blob.size < file.size ? blob : file
  } catch {
    return file
  }
}

/** Copia el contenido. Da null si el celular ya no puede leer el original. */
async function solidCopy(blob: Blob, mime: string): Promise<Blob | null> {
  try {
    const bytes = await blob.arrayBuffer()
    return bytes.byteLength ? new Blob([bytes], { type: mime }) : null
  } catch {
    return null
  }
}

/** Guarda el archivo en el celular y lo deja listo para subir. */
export async function storeFile(tripId: string, kind: string, file: File | Blob, opts: { localOnly?: boolean } = {}) {
  const ready = await compressIfImage(file)
  // Algunas apps de archivos entregan el PDF sin tipo.
  const mime = ready.type || (file instanceof File && /\.pdf$/i.test(file.name) ? 'application/pdf' : 'application/octet-stream')
  const blob = await solidCopy(ready, mime)
  if (!blob) throw new FileProblem('No se pudo leer el archivo. Abrilo en el celular y probá de nuevo.')
  if (blob.size > MAX_BYTES) throw new FileProblem('El archivo pesa más de 20 MB.')
  const path = newFilePath(tripId, kind, mime)
  await getDb().files.put({ path, blob, mime, cachedAt: new Date().toISOString(), pendingUpload: !opts.localOnly })
  if (!opts.localOnly) {
    fileIssues[path] = 'pending'
    void uploadPendingFiles()
  }
  return { path, mime, size: blob.size }
}

let uploading: Promise<void> | null = null
/** Los que el servidor rechazó y cuándo: no se insiste en cada sincronización (gasta datos). */
const rejected = new Map<string, number>()
const RETRY_REJECTED_MS = 10 * 60_000

export function uploadPendingFiles(): Promise<void> {
  if (!uploading) {
    uploading = (async () => {
      const db = getDb()
      const pending = await db.files.filter(f => f.pendingUpload).toArray()
      for (const f of pending) {
        if (Date.now() - (rejected.get(f.path) ?? 0) < RETRY_REJECTED_MS) continue
        const blob = await solidCopy(f.blob, f.mime)
        if (!blob) {
          // No se borra: a veces el celular lo vuelve a leer más tarde.
          fileIssues[f.path] = 'broken'
          continue
        }
        fileIssues[f.path] = 'pending'
        // Van los bytes sueltos, sin formulario: es lo que el iPhone mandaba vacío.
        const { error } = await sb().storage.from(BUCKET).upload(f.path, await blob.arrayBuffer(), { contentType: f.mime, upsert: true })
        if (error && !/already exists|Duplicate/i.test(error.message)) {
          if (!isRejection(error)) break // sin señal: se reintenta después
          rejected.set(f.path, Date.now())
          continue // este no entra, pero los que siguen sí
        }
        await db.files.update(f.path, { pendingUpload: false, blob })
        delete fileIssues[f.path]
      }
    })().finally(() => (uploading = null))
  }
  return uploading
}

/** El servidor contestó que no (en vez de no haber llegado). */
function isRejection(error: unknown): boolean {
  const status = Number((error as { status?: unknown } | null)?.status)
  return status >= 400 && status < 500 && ![401, 408, 429].includes(status)
}

export async function isCached(path: string) {
  return !!(await getDb().files.get(path))
}

/** El archivo, de este celular o bajado la primera vez. Si no se puede, el motivo queda en `fileIssues`. */
export async function fileBlob(path: string): Promise<Blob | null> {
  const db = getDb()
  const cached = await db.files.get(path)
  if (cached) {
    // Los guardados con versiones viejas pueden ser una referencia que ya no se lee.
    const blob = cached.blob instanceof File ? await solidCopy(cached.blob, cached.mime) : cached.blob
    if (blob) {
      if (cached.pendingUpload) fileIssues[path] ??= 'pending'
      return blob
    }
    if (cached.pendingUpload) {
      fileIssues[path] = 'broken'
      return null
    }
  }
  const { data, error } = await sb().storage.from(BUCKET).download(path)
  if (error || !data) {
    fileIssues[path] = isRejection(error) ? 'missing' : 'offline'
    return null
  }
  await db.files.put({ path, blob: data, mime: data.type, cachedAt: new Date().toISOString(), pendingUpload: false })
  delete fileIssues[path]
  return data
}

/** Una URL local para mostrar el archivo. Hay que liberarla con `URL.revokeObjectURL`. */
export async function fileUrl(path: string): Promise<string | null> {
  const blob = await fileBlob(path)
  return blob && URL.createObjectURL(blob)
}

/** Dirección temporal (10 minutos) para abrir el archivo en el navegador. Necesita señal. */
export async function fileWebUrl(path: string): Promise<string | null> {
  const { data } = await sb().storage.from(BUCKET).createSignedUrl(path, 600)
  return data?.signedUrl ?? null
}

/** "Bajar todo para usar sin conexión". Devuelve cuántos archivos se bajaron. */
export async function prefetchFiles(paths: string[], onProgress?: (done: number, total: number) => void): Promise<number> {
  const db = getDb()
  const missing: string[] = []
  for (const p of paths) if (!(await db.files.get(p))) missing.push(p)
  let done = 0
  for (const p of missing) {
    const { data } = await sb().storage.from(BUCKET).download(p)
    if (data) await db.files.put({ path: p, blob: data, mime: data.type, cachedAt: new Date().toISOString(), pendingUpload: false })
    onProgress?.(++done, missing.length)
  }
  return done
}
