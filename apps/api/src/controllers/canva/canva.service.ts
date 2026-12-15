import { createHash, randomBytes } from 'crypto'
import fs from 'fs-extra'
import path from 'path'
import { getUserDataPath } from '../../config'

export const CANVA_REDIRECT_URI = 'http://127.0.0.1:7778/canva/callback'

const CANVA_AUTHORIZE_URL = 'https://www.canva.com/api/oauth/authorize'
const CANVA_API_BASE = 'https://api.canva.com/rest/v1'
const CANVA_SCOPES = 'design:meta:read design:content:read'
const TOKEN_EXPIRY_MARGIN_MS = 60_000

type CanvaTokens = {
  accessToken: string
  refreshToken: string
  expiresAt: number
}

type CanvaTokenResponse = {
  access_token: string
  refresh_token: string
  expires_in: number
}

type PendingAuth = {
  codeVerifier: string
  state: string
}

export type CanvaStatus = {
  configured: boolean
  connected: boolean
}

export type CanvaDesignSummary = {
  id: string
  title?: string
  pageCount?: number
  thumbnailUrl?: string
  updatedAt: number
}

export type CanvaDesignPage = {
  index: number
  thumbnailUrl?: string
}

export type CanvaDesignList = {
  designs: CanvaDesignSummary[]
  continuation?: string
}

type CanvaDesignListResponse = {
  items: Array<{
    id: string
    title?: string
    page_count?: number
    thumbnail?: { url: string }
    updated_at: number
  }>
  continuation?: string
}

export type CanvaExportFormat = 'png' | 'jpg' | 'mp4'
export type CanvaVideoQuality = 'horizontal_720p' | 'horizontal_1080p' | 'horizontal_4k'

export type CanvaExportRequest = {
  designId: string
  format: CanvaExportFormat
  videoQuality?: CanvaVideoQuality
  pages?: number[]
}

type CanvaExportJobResponse = {
  job: {
    id: string
    status: 'in_progress' | 'success' | 'failed'
    urls?: string[]
    error?: { code: string; message: string }
  }
}

const EXPORT_POLL_INTERVAL_MS = 1500
const EXPORT_TIMEOUT_MS = 4 * 60 * 1000

export class CanvaService {
  private pendingAuth: PendingAuth | null = null
  private refreshInFlight: Promise<CanvaTokens> | null = null

  private getTokenFilePath(): string {
    return path.join(getUserDataPath(), 'canva', 'canva-token.json')
  }

  private getCredentials(): { clientId: string; clientSecret: string } {
    const clientId = process.env.CANVA_CLIENT_ID
    const clientSecret = process.env.CANVA_CLIENT_SECRET
    if (!clientId || !clientSecret) {
      throw new Error('Faltan CANVA_CLIENT_ID y CANVA_CLIENT_SECRET en la configuración de build.')
    }
    return { clientId, clientSecret }
  }

  private async readTokens(): Promise<CanvaTokens | null> {
    try {
      const file = this.getTokenFilePath()
      if (!(await fs.pathExists(file))) return null
      return (await fs.readJSON(file)) as CanvaTokens
    } catch {
      return null
    }
  }

  private async writeTokens(tokens: CanvaTokens): Promise<void> {
    const file = this.getTokenFilePath()
    await fs.ensureDir(path.dirname(file))
    await fs.writeJSON(file, tokens, { spaces: 2, mode: 0o600 })
  }

  private async requestToken(params: Record<string, string>): Promise<CanvaTokens> {
    const { clientId, clientSecret } = this.getCredentials()
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
    const response = await fetch(`${CANVA_API_BASE}/oauth/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams(params)
    })
    if (!response.ok) {
      throw new Error(`Canva rechazó la solicitud de token (HTTP ${response.status}).`)
    }
    const data = (await response.json()) as CanvaTokenResponse
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000
    }
  }

  getStatus = async (): Promise<CanvaStatus> => {
    const configured = Boolean(process.env.CANVA_CLIENT_ID && process.env.CANVA_CLIENT_SECRET)
    const tokens = await this.readTokens()
    return { configured, connected: Boolean(tokens) }
  }

  getAuthUrl = (): { authUrl: string; state: string } => {
    const { clientId } = this.getCredentials()
    const codeVerifier = randomBytes(64).toString('base64url')
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
    const state = randomBytes(24).toString('base64url')
    this.pendingAuth = { codeVerifier, state }

    const url = new URL(CANVA_AUTHORIZE_URL)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('client_id', clientId)
    url.searchParams.set('scope', CANVA_SCOPES)
    url.searchParams.set('code_challenge', codeChallenge)
    url.searchParams.set('code_challenge_method', 'S256')
    url.searchParams.set('state', state)
    url.searchParams.set('redirect_uri', CANVA_REDIRECT_URI)
    return { authUrl: url.toString(), state }
  }

  completeAuth = async (code: string, state: string): Promise<void> => {
    const pending = this.pendingAuth
    this.pendingAuth = null
    if (!pending) throw new Error('No hay una autorización de Canva pendiente.')
    if (pending.state !== state) throw new Error('El estado de la autorización de Canva no coincide.')

    const tokens = await this.requestToken({
      grant_type: 'authorization_code',
      code,
      code_verifier: pending.codeVerifier,
      redirect_uri: CANVA_REDIRECT_URI
    })
    await this.writeTokens(tokens)
  }

  disconnect = async (): Promise<void> => {
    await fs.remove(this.getTokenFilePath())
  }

  /** Los refresh tokens de Canva son de un solo uso: se serializa para no gastar el mismo dos veces. */
  private async getValidTokens(): Promise<CanvaTokens> {
    const tokens = await this.readTokens()
    if (!tokens) throw new Error('Canva no está conectado.')
    if (tokens.expiresAt - Date.now() > TOKEN_EXPIRY_MARGIN_MS) return tokens

    if (!this.refreshInFlight) {
      this.refreshInFlight = this.requestToken({
        grant_type: 'refresh_token',
        refresh_token: tokens.refreshToken
      })
        .then(async (refreshed) => {
          await this.writeTokens(refreshed)
          return refreshed
        })
        .finally(() => {
          this.refreshInFlight = null
        })
    }
    return this.refreshInFlight
  }

  private async apiRequest<T>(
    pathAndQuery: string,
    init?: { method: 'POST'; body: unknown }
  ): Promise<T> {
    const { accessToken } = await this.getValidTokens()
    const response = await fetch(`${CANVA_API_BASE}${pathAndQuery}`, {
      method: init?.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(init ? { 'Content-Type': 'application/json' } : {})
      },
      body: init ? JSON.stringify(init.body) : undefined
    })
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Canva denegó el acceso (HTTP ${response.status}). Reconecta tu cuenta.`)
    }
    if (response.status === 429) {
      throw new Error('Canva limitó las solicitudes. Espera un minuto e inténtalo de nuevo.')
    }
    if (!response.ok) throw new Error(`Error de Canva (HTTP ${response.status}).`)
    return (await response.json()) as T
  }

  private buildExportFormat(
    format: CanvaExportFormat,
    videoQuality: CanvaVideoQuality,
    pages?: number[]
  ): Record<string, unknown> {
    const pagesField = pages && pages.length > 0 ? { pages } : {}
    if (format === 'png') return { type: 'png', ...pagesField }
    if (format === 'jpg') return { type: 'jpg', quality: 90, ...pagesField }
    return { type: 'mp4', quality: videoQuality, ...pagesField }
  }

  /** Crea el trabajo de exportación y espera a que Canva lo termine. Devuelve las URLs en orden de página. */
  exportDesign = async (request: CanvaExportRequest): Promise<string[]> => {
    const created = await this.apiRequest<CanvaExportJobResponse>('/exports', {
      method: 'POST',
      body: {
        design_id: request.designId,
        format: this.buildExportFormat(
          request.format,
          request.videoQuality ?? 'horizontal_1080p',
          request.pages
        )
      }
    })

    const deadline = Date.now() + EXPORT_TIMEOUT_MS
    let job = created.job
    while (job.status === 'in_progress') {
      if (Date.now() > deadline) throw new Error('Canva tardó demasiado en exportar el diseño.')
      await new Promise((resolve) => setTimeout(resolve, EXPORT_POLL_INTERVAL_MS))
      job = (await this.apiRequest<CanvaExportJobResponse>(`/exports/${job.id}`)).job
    }

    if (job.status === 'failed' || !job.urls?.length) {
      const reason =
        job.error?.code === 'license_required'
          ? 'El diseño usa elementos premium sin licencia.'
          : job.error?.code === 'approval_required'
            ? 'El diseño necesita aprobación antes de exportarse.'
            : (job.error?.message ?? 'Canva no pudo exportar el diseño.')
      throw new Error(reason)
    }
    return job.urls
  }

  downloadToFile = async (url: string, filePath: string): Promise<void> => {
    const response = await fetch(url)
    if (!response.ok || !response.body) {
      throw new Error(`No se pudo descargar el archivo exportado (HTTP ${response.status}).`)
    }
    await fs.ensureDir(path.dirname(filePath))
    await fs.writeFile(filePath, Buffer.from(await response.arrayBuffer()))
  }

  /** Páginas de un diseño con miniatura (índice 1-based). */
  getDesignPages = async (designId: string): Promise<CanvaDesignPage[]> => {
    const data = await this.apiRequest<{
      items: Array<{ index: number; thumbnail?: { url: string } }>
    }>(`/designs/${encodeURIComponent(designId)}/pages?offset=1&limit=200`)
    return data.items.map((item) => ({ index: item.index, thumbnailUrl: item.thumbnail?.url }))
  }

  getDesign = async (designId: string): Promise<CanvaDesignSummary> => {
    const data = await this.apiRequest<{ design: CanvaDesignListResponse['items'][number] }>(
      `/designs/${encodeURIComponent(designId)}`
    )
    const item = data.design
    return {
      id: item.id,
      title: item.title,
      pageCount: item.page_count,
      thumbnailUrl: item.thumbnail?.url,
      updatedAt: item.updated_at
    }
  }

  listDesigns = async (query?: string, continuation?: string): Promise<CanvaDesignList> => {
    const params = new URLSearchParams({ limit: '30', sort_by: 'modified_descending' })
    if (query) params.set('query', query)
    if (continuation) params.set('continuation', continuation)
    const data = await this.apiRequest<CanvaDesignListResponse>(`/designs?${params.toString()}`)
    return {
      designs: data.items.map((item) => ({
        id: item.id,
        title: item.title,
        pageCount: item.page_count,
        thumbnailUrl: item.thumbnail?.url,
        updatedAt: item.updated_at
      })),
      continuation: data.continuation
    }
  }
}

export const canvaService = new CanvaService()
