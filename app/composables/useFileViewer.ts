/** El archivo abierto a pantalla completa (lo dibuja FileViewer.vue). */
export interface OpenFile {
  path: string
  name?: string | null
  pdf: boolean
}

const open = ref<OpenFile | null>(null)

export function useFileViewer() {
  return {
    open: readonly(open),
    view: (file: OpenFile) => { open.value = file },
    close: () => { open.value = null },
  }
}
