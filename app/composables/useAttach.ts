/** Adjuntar uno o varios archivos a un traslado, un alojamiento o un seguro. */
import type { Attachment } from '#shared/types/domain'
import { FileProblem, storeFile } from '~/sync/files'

export function useAttach() {
  const { tripId } = useSession()
  const { show } = useToast()
  const uploading = ref(false)

  async function attach(ev: Event, folder: string, fields: Pick<Attachment, 'owner_type' | 'owner_id' | 'member_id'>) {
    const input = ev.target as HTMLInputElement
    const files = [...(input.files ?? [])]
    if (!files.length || uploading.value) return
    uploading.value = true
    let saved = 0
    try {
      for (const f of files) {
        try {
          const stored = await storeFile(tripId.value, folder, f)
          await saveRow('attachments', { ...fields, storage_path: stored.path, mime: stored.mime, name: f.name, size_bytes: stored.size })
          saved++
        } catch (e) {
          // Uno que falla no frena a los demás.
          show(`${f.name}: ${e instanceof FileProblem ? e.message : 'no se pudo guardar.'}`, 'bad')
        }
      }
    } finally {
      uploading.value = false
      input.value = '' // permite volver a elegir el mismo
    }
    if (saved) show(saved > 1 ? `${saved} archivos guardados` : 'Archivo guardado')
  }

  return { uploading, attach }
}
