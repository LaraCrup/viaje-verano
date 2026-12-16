import { fileIssues } from '~/sync/files'

/** Por qué un archivo no está (o no está del todo), en palabras. Vacío si está bien. */
export function fileIssueText(path: string): string {
  switch (fileIssues[path]) {
    case 'pending': return 'Falta subir: se sube solo con señal'
    case 'broken': return 'No llegó a subirse: sacalo y cargalo de nuevo'
    case 'missing': return 'Todavía no se subió desde el celular de quien lo cargó'
    case 'offline': return 'Sin señal: tocá para reintentar'
    default: return ''
  }
}
