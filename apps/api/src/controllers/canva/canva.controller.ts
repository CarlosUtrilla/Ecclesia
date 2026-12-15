import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import {
  canvaService,
  CanvaDesignList,
  CanvaDesignPage,
  CanvaDesignSummary,
  CanvaExportFormat,
  CanvaStatus,
  CanvaVideoQuality
} from './canva.service'
import { MediaService } from '../media/media.service'
import { MediaDto } from '../media/media.dto'
import { createMediaFolder } from '../media/media.storage'
import { UpdateQueryKey } from '../../decorators/UpdateQueryKey.decorator'

export type ImportCanvaDesignBody = {
  designId: string
  title: string
  format: CanvaExportFormat
  videoQuality?: CanvaVideoQuality
  /** Páginas a importar (empiezan en 1). Si se omite, se importa el diseño completo. */
  pages?: number[]
  /** Solo MP4: un video por página en vez de un único video con todo el diseño. */
  videoPerPage?: boolean
  /** Carpeta actual donde importar (null/omitido = raíz). */
  parentFolder?: string | null
  /** Si el resultado tiene más de un archivo, se crea esta subcarpeta dentro de parentFolder. */
  folderName?: string
  /** Crea `folderName` aunque sea un solo archivo (presentaciones: una carpeta propia por diseño). */
  forceFolder?: boolean
  /** Carpeta exacta donde importar (se reutiliza tal cual, sin renombrar). Tiene prioridad sobre las demás. */
  targetFolder?: string | null
  /** Medios anteriores a reemplazar: se borran tras importar, solo si están en `targetFolder`. */
  replaceMediaIds?: number[]
}

export type ImportCanvaDesignResult = {
  /** Carpeta final donde quedaron los archivos (null = raíz). */
  folder: string | null
  items: ImportedCanvaItem[]
}

export type ImportedCanvaItem = {
  /** Número de página de Canva (1-based), o null si el archivo cubre el diseño completo. */
  page: number | null
  media: MediaDto
}

const mediaService = new MediaService()

function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim()
  return cleaned || 'Canva'
}

function extensionFromUrl(url: string, fallback: string): string {
  const ext = path.extname(new URL(url).pathname).replace('.', '').toLowerCase()
  return ext || fallback
}

export class CanvaController {
  async getStatus(): Promise<CanvaStatus> {
    return canvaService.getStatus()
  }

  async getAuthUrl(): Promise<{ authUrl: string }> {
    const { authUrl } = canvaService.getAuthUrl()
    return { authUrl }
  }

  async completeAuth({ body }: { body: { code: string; state: string } }): Promise<{ success: true }> {
    await canvaService.completeAuth(body.code, body.state)
    return { success: true }
  }

  async disconnect(): Promise<{ success: true }> {
    await canvaService.disconnect()
    return { success: true }
  }

  async listDesigns({
    body
  }: {
    body: { query?: string; continuation?: string }
  }): Promise<CanvaDesignList> {
    return canvaService.listDesigns(body.query, body.continuation)
  }

  async getDesign({ body }: { body: { designId: string } }): Promise<CanvaDesignSummary> {
    return canvaService.getDesign(body.designId)
  }

  async getDesignPages({ body }: { body: { designId: string } }): Promise<CanvaDesignPage[]> {
    return canvaService.getDesignPages(body.designId)
  }

  @UpdateQueryKey(['media'], ['mediaByIds'], ['folders'])
  async importDesign({ body }: { body: ImportCanvaDesignBody }): Promise<ImportCanvaDesignResult> {
    const baseName = sanitizeFileName(body.title)
    const pages =
      body.pages && body.pages.length > 0
        ? [...new Set(body.pages)].sort((first, second) => first - second)
        : undefined

    // Cada entrada es un trabajo de exportación: `page` es la página que cubre (null = diseño completo).
    const jobs: Array<{ page: number | null; urls: string[] }> = []
    if (body.format === 'mp4' && body.videoPerPage && pages) {
      for (const page of pages) {
        const urls = await canvaService.exportDesign({
          designId: body.designId,
          format: 'mp4',
          videoQuality: body.videoQuality,
          pages: [page]
        })
        jobs.push({ page, urls })
      }
    } else {
      const urls = await canvaService.exportDesign({
        designId: body.designId,
        format: body.format,
        videoQuality: body.videoQuality,
        pages
      })
      if (body.format === 'mp4') {
        jobs.push({ page: pages?.length === 1 ? pages[0] : null, urls })
      } else {
        urls.forEach((url, index) => jobs.push({ page: pages?.[index] ?? index + 1, urls: [url] }))
      }
    }

    const totalFiles = jobs.reduce((count, job) => count + job.urls.length, 0)
    let targetFolder: string | null = body.parentFolder || null
    if (body.targetFolder) {
      targetFolder = createMediaFolder(body.targetFolder).path
    } else if ((totalFiles > 1 || body.forceFolder) && body.folderName?.trim()) {
      const wanted = sanitizeFileName(body.folderName)
      const created = await mediaService.createFolder(targetFolder ? `${targetFolder}/${wanted}` : wanted)
      targetFolder = created.path
    }

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ecclesia-canva-'))
    try {
      const imported: ImportedCanvaItem[] = []
      const multiple = jobs.length > 1
      for (const job of jobs) {
        for (const url of job.urls) {
          const extension = extensionFromUrl(url, body.format)
          const suffix = job.page !== null && multiple ? ` - ${String(job.page).padStart(2, '0')}` : ''
          const fileName = `${baseName}${suffix}.${extension}`
          const filePath = path.join(tempDir, fileName)
          await canvaService.downloadToFile(url, filePath)
          const media = await mediaService.importFileFromMulter(
            { path: filePath, originalname: fileName } as Express.Multer.File,
            targetFolder ?? undefined
          )
          imported.push({ page: job.page, media })
        }
      }

      // Sincronizar: los medios antiguos del diseño se sustituyen por los nuevos (misma carpeta).
      if (body.targetFolder && body.replaceMediaIds?.length) {
        for (const id of body.replaceMediaIds) {
          const old = await mediaService.findOne(id).catch(() => null)
          if (old && !old.deletedAt && old.folder === targetFolder) {
            await mediaService.deleteFile(id).catch(() => undefined)
          }
        }
      }
      return { folder: targetFolder, items: imported }
    } finally {
      await fs.remove(tempDir)
    }
  }
}
