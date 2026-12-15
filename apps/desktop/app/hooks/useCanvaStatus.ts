import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Api } from '@ecclesia/queries'

const CANVA_STATUS_KEY = ['canva', 'status']

/** Estado de la conexión con Canva; se refresca solo al terminar el flujo OAuth. */
export function useCanvaStatus() {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: CANVA_STATUS_KEY,
    queryFn: () => Api.fetch.canva.getStatus(),
    staleTime: 60_000
  })

  useEffect(() => {
    const handler = () => {
      queryClient.invalidateQueries({ queryKey: CANVA_STATUS_KEY })
    }
    window.electron.ipcRenderer.on('canva-oauth-complete', handler)
    return () => {
      window.electron.ipcRenderer.removeListener('canva-oauth-complete', handler)
    }
  }, [queryClient])

  return {
    isConnected: query.data?.connected === true,
    isLoading: query.isLoading
  }
}

export function invalidateCanvaStatus(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: CANVA_STATUS_KEY })
}
