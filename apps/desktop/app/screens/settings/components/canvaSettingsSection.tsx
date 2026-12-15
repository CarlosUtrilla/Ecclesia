import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, Link2, Unlink } from 'lucide-react'
import { Api } from '@ecclesia/queries'
import { Button } from '@/ui/button'
import { Badge } from '@/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/card'

type CanvaStatus = { configured: boolean; connected: boolean }

export default function CanvaSettingsSection() {
  const [status, setStatus] = useState<CanvaStatus | null>(null)
  const [message, setMessage] = useState('')
  const [designTitles, setDesignTitles] = useState<string[] | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  const refreshStatus = useCallback(async () => {
    const next = await Api.fetch.canva.getStatus()
    setStatus(next)
    return next
  }, [])

  useEffect(() => {
    refreshStatus().catch(() => setMessage('No se pudo consultar el estado de Canva'))
  }, [refreshStatus])

  useEffect(() => {
    const handler = (_event: Electron.IpcRendererEvent, connected: boolean) => {
      refreshStatus().catch(() => undefined)
      setMessage(
        connected ? 'Canva conectado correctamente' : 'No se pudo conectar con Canva. Inténtalo de nuevo.'
      )
    }
    window.electron.ipcRenderer.on('canva-oauth-complete', handler)
    return () => {
      window.electron.ipcRenderer.removeListener('canva-oauth-complete', handler)
    }
  }, [refreshStatus])

  const handleDisconnect = async () => {
    setIsBusy(true)
    try {
      await Api.fetch.canva.disconnect()
      setDesignTitles(null)
      setMessage('Canva desconectado')
      await refreshStatus()
    } finally {
      setIsBusy(false)
    }
  }

  const handleTestConnection = async () => {
    setIsBusy(true)
    setMessage('')
    try {
      const result = await Api.fetch.canva.listDesigns({ body: {} })
      setDesignTitles(result.designs.map((design) => design.title || 'Sin título'))
    } catch (error) {
      setDesignTitles(null)
      setMessage(error instanceof Error ? error.message : 'No se pudieron leer los diseños de Canva')
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Canva <Badge variant="outline">Experimental</Badge>
        </CardTitle>
        <CardDescription className="mb-1">
          Conecta tu cuenta de Canva para importar tus diseños como imágenes, videos o presentaciones.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="rounded-lg border p-3 space-y-2">
          <div className="flex items-center gap-2">
            {status?.connected ? (
              <CheckCircle2 className="size-4 text-primary" />
            ) : (
              <Link2 className="size-4" />
            )}
            <span className="text-sm font-medium">
              {status?.connected ? 'Cuenta de Canva conectada' : 'Sin conexión con Canva'}
            </span>
          </div>

          {status && !status.configured ? (
            <p className="text-xs text-destructive flex items-center gap-1">
              <AlertCircle className="size-3.5" /> Esta compilación no incluye las credenciales de Canva.
            </p>
          ) : null}

          <div className="flex gap-2">
            {status?.connected ? (
              <>
                <Button variant="outline" size="sm" disabled={isBusy} onClick={handleTestConnection}>
                  Probar conexión
                </Button>
                <Button variant="ghost" size="sm" disabled={isBusy} onClick={handleDisconnect}>
                  <Unlink className="size-4" /> Desconectar
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                disabled={isBusy || !status?.configured}
                onClick={() => window.windowAPI.openCanvaOAuthWindow()}
              >
                <Link2 className="size-4" /> Conectar con Canva
              </Button>
            )}
          </div>
        </div>

        {designTitles ? (
          <div className="rounded-lg border p-3 space-y-1">
            <p className="text-sm font-medium">
              {designTitles.length} diseño(s) leídos de tu cuenta
            </p>
            <ul className="text-xs text-muted-foreground list-disc pl-4">
              {designTitles.slice(0, 5).map((title, index) => (
                <li key={`${title}-${index}`}>{title}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {message ? <p className="text-xs text-muted-foreground">{message}</p> : null}
      </CardContent>
    </Card>
  )
}
