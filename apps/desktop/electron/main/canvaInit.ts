import { BrowserWindow, shell } from 'electron'
import http from 'http'
import log from 'electron-log'
import { apiRequest } from './syncBridge'

const CANVA_CALLBACK_HOST = '127.0.0.1'
const CANVA_CALLBACK_PORT = 7778
const CANVA_CALLBACK_PATH = '/canva/callback'
const CANVA_AUTH_TIMEOUT_MS = 5 * 60 * 1000

let activeCallbackServer: http.Server | null = null
let activeTimeout: NodeJS.Timeout | null = null

function notifyWindowsCanvaOAuthComplete(connected: boolean): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('canva-oauth-complete', connected)
    }
  }
}

function stopCallbackServer(): void {
  if (activeTimeout) {
    clearTimeout(activeTimeout)
    activeTimeout = null
  }
  if (activeCallbackServer) {
    activeCallbackServer.close()
    activeCallbackServer.closeAllConnections()
    activeCallbackServer = null
  }
}

function buildResultPage(connected: boolean): string {
  const title = connected ? 'Canva conectado' : 'No se pudo conectar con Canva'
  const detail = connected
    ? 'Ya puedes cerrar esta pestaña y volver a Ecclesia.'
    : 'Cierra esta pestaña, vuelve a Ecclesia e inténtalo de nuevo.'
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;background:#111;color:#eee}main{text-align:center;max-width:28rem;padding:1rem}</style>
</head><body><main><h1>${title}</h1><p>${detail}</p></main></body></html>`
}

async function handleCallback(url: URL): Promise<boolean> {
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const error = url.searchParams.get('error')

  if (error || !code || !state) {
    log.error('[canva] Autorización rechazada o incompleta:', error ?? 'sin código')
    return false
  }
  try {
    await apiRequest('POST', '/api/canva/completeAuth', { code, state })
    return true
  } catch (err) {
    log.error('[canva] Error intercambiando el código OAuth:', err)
    return false
  }
}

export async function showCanvaOAuthWindow(): Promise<void> {
  stopCallbackServer()

  const result = (await apiRequest('POST', '/api/canva/getAuthUrl')) as {
    authUrl?: string
    response?: { authUrl?: string }
  }
  const authUrl = result?.authUrl ?? result?.response?.authUrl
  if (!authUrl) {
    log.error('[canva] No se pudo obtener la URL de autorización')
    notifyWindowsCanvaOAuthComplete(false)
    return
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${CANVA_CALLBACK_HOST}:${CANVA_CALLBACK_PORT}`)
    if (url.pathname !== CANVA_CALLBACK_PATH) {
      res.writeHead(404).end()
      return
    }

    const connected = await handleCallback(url)
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' })
    res.end(buildResultPage(connected))
    stopCallbackServer()
    notifyWindowsCanvaOAuthComplete(connected)
  })

  server.on('error', (err) => {
    log.error('[canva] No se pudo abrir el servidor de callback:', err)
    stopCallbackServer()
    notifyWindowsCanvaOAuthComplete(false)
  })

  server.listen(CANVA_CALLBACK_PORT, CANVA_CALLBACK_HOST, () => {
    activeCallbackServer = server
    activeTimeout = setTimeout(() => {
      log.warn('[canva] La autorización expiró sin respuesta')
      stopCallbackServer()
      notifyWindowsCanvaOAuthComplete(false)
    }, CANVA_AUTH_TIMEOUT_MS)
    shell.openExternal(authUrl).catch((err) => {
      log.error('[canva] No se pudo abrir el navegador:', err)
      stopCallbackServer()
      notifyWindowsCanvaOAuthComplete(false)
    })
  })
}
