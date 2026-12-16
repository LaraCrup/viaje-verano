<script setup lang="ts">
/**
 * Foto o PDF a pantalla completa, sin salir de la app. (Abrirlo en una ventana nueva no anda
 * en el iPhone con la app instalada.)
 *
 * Un PDF se lee entero de dos maneras: en el navegador, con señal, o con el menú del celular
 * (verlo, guardarlo, imprimirlo), que anda también sin señal.
 */
import { fileBlob, fileIssues, fileWebUrl } from '~/sync/files'

const { open, close } = useFileViewer()
const { show } = useToast()

const url = ref<string | null>(null)
const webUrl = ref<string | null>(null)
const file = shallowRef<File | null>(null)
const loading = ref(false)

const canShare = computed(() => !!file.value && !!navigator.canShare?.({ files: [file.value] }))
/** iPhone y computadora muestran el PDF acá mismo; Android no. */
const inline = typeof navigator !== 'undefined' && !!navigator.pdfViewerEnabled

function clear() {
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = webUrl.value = file.value = null
}

async function load() {
  clear()
  const f = open.value
  if (!f) return
  loading.value = true
  const blob = await fileBlob(f.path)
  if (open.value !== f) return // la cerraron o abrieron otra mientras bajaba
  loading.value = false
  if (!blob) return
  const ext = f.path.split('.').pop()
  const name = f.name && /\.\w{2,5}$/.test(f.name) ? f.name : `${f.name || 'archivo'}.${ext}`
  file.value = new File([blob], name, { type: f.pdf ? 'application/pdf' : blob.type })
  url.value = URL.createObjectURL(file.value)
  // Se pide ahora: el botón tiene que abrirlo en el mismo toque o el iPhone lo bloquea.
  if (f.pdf && fileIssues[f.path] !== 'pending') {
    const web = await fileWebUrl(f.path).catch(() => null)
    if (open.value === f) webUrl.value = web
  }
}
watch(open, load)
onBeforeUnmount(clear)

async function share() {
  try {
    await navigator.share({ files: [file.value!] })
  } catch (e) {
    if ((e as Error).name !== 'AbortError') show('No se pudo abrir el menú del celular', 'bad')
  }
}

// "Atrás" cierra el archivo en vez de cambiar de pantalla.
const stop = useRouter().beforeEach(() => {
  if (!open.value) return
  close()
  return false
})
onBeforeUnmount(stop)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}
onMounted(() => addEventListener('keydown', onKey))
onBeforeUnmount(() => removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" role="dialog" aria-modal="true" :aria-label="open.name ?? 'Archivo'" class="fixed inset-0 z-40 flex flex-col bg-amethyst text-white">
      <header class="flex items-center gap-2 px-4 pb-2 pt-[max(env(safe-area-inset-top),12px)]">
        <p class="min-w-0 flex-1 truncate text-[16px] font-bold">{{ open.name ?? (open.pdf ? 'PDF' : 'Foto') }}</p>
        <button type="button" class="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[26px] leading-none" aria-label="Cerrar" @click="close">×</button>
      </header>

      <div class="relative grid min-h-0 flex-1 place-items-center px-3">
        <img v-if="url && !open.pdf" :src="url" :alt="open.name ?? ''" class="max-h-full max-w-full rounded-lg object-contain">
        <iframe v-else-if="url && inline" :src="url" :title="open.name ?? 'PDF'" class="h-full w-full rounded-lg bg-white" />
        <div v-else-if="url" class="text-center">
          <p class="font-display text-[44px] font-extrabold">PDF</p>
          <p class="text-[15px] text-blush">Tocá abajo para abrirlo.</p>
        </div>
        <p v-else class="px-6 text-center text-[16px] text-blush" aria-live="polite">{{ loading ? 'Abriendo…' : fileIssueText(open.path) }}</p>
      </div>

      <footer v-if="url" class="safe-bottom flex gap-3 px-4 py-3">
        <a v-if="webUrl" :href="webUrl" target="_blank" rel="noopener" class="btn btn-primary flex-1">Ver completo</a>
        <button v-if="canShare" type="button" class="btn btn-secondary flex-1" @click="share">{{ open.pdf ? 'Abrir o compartir' : 'Compartir' }}</button>
        <a v-else :href="url" :download="file?.name" class="btn btn-secondary flex-1">Descargar</a>
      </footer>
    </div>
  </Teleport>
</template>
