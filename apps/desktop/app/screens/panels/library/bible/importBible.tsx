import { Button } from '@/ui/button'
import { Import } from 'lucide-react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { Api } from '@ecclesia/queries'
import { toast } from 'sonner'

/** Elige biblias (.ebbl o .bbli de e-Sword) y las importa por ruta, sin subir los bytes. */
export async function importBiblesFromDisk(queryClient: QueryClient) {
  try {
    const paths = await window.mediaAPI.selectBibleFiles()
    if (!paths?.length) return
    const { imported, errors } = await Api.fetch.bible.importBibleFiles({ body: { paths } })
    await queryClient.invalidateQueries({ queryKey: ['bible'] })
    if (imported.length) toast.success(`${imported.length} biblia(s) importada(s)`)
    errors.forEach((message) => toast.error(message))
  } catch (error) {
    toast.error((error as Error).message || 'No se pudo importar la biblia')
  }
}

export default function ImportBibleButton() {
  const queryClient = useQueryClient()
  return (
    <Button
      variant="outline"
      className="text-xs"
      onClick={() => importBiblesFromDisk(queryClient)}
    >
      <Import className="w-4 h-4" /> Importar biblia
    </Button>
  )
}
