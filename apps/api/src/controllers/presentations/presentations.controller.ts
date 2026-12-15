import { PresentationsService } from './presentations.service'
import type {
  CreatePresentationDTO,
  GetPresentationsDTO,
  UpdatePresentationDTO
} from './presentations.dto'

import { RequestHandler } from '../../utils/RequestHandler'
import { UpdateQueryKey } from '../../decorators/UpdateQueryKey.decorator'
import { MediaService } from '../media/media.service'
import { getPrisma } from '../../prisma'

/** Prefijo de `canvaSourceKey` de las diapositivas importadas por la API de Canva. */
const CANVA_API_SOURCE_PREFIX = 'canva-api:'

export class PresentationsController {
  private presentationsService = new PresentationsService()
  private mediaService = new MediaService()

  @UpdateQueryKey(['presentations'], ['presentationsByIds'])
  async createPresentation({ body }: RequestHandler<CreatePresentationDTO>) {
    return this.presentationsService.createPresentation(body)
  }

  async getPresentations({ body }: RequestHandler<GetPresentationsDTO | undefined>) {
    return this.presentationsService.getPresentations(body)
  }

  async getPresentationsByIds({ body }: RequestHandler<{ ids: number[] }>) {
    return this.presentationsService.getPresentationsByIds(body.ids)
  }

  async getPresentationById({ body }: RequestHandler<{ id: number }>) {
    console.info(`Fetching presentation with ID: ${body.id}, type of ID: ${typeof body.id}`)
    return this.presentationsService.getPresentationById(body.id)
  }

  @UpdateQueryKey(['presentations'], ['presentationsByIds'])
  async updatePresentation({ body }: RequestHandler<{ id: number; data: UpdatePresentationDTO }>) {
    return this.presentationsService.updatePresentation(body.id, body.data)
  }

  @UpdateQueryKey(['presentations'], ['presentationsByIds'], ['media'], ['mediaByIds'], ['folders'])
  async deletePresentation({ body }: RequestHandler<{ id: number }>) {
    const presentation = await this.presentationsService.getPresentationById(body.id).catch(() => null)
    const result = await this.presentationsService.deletePresentation(body.id)
    if (presentation) {
      await this.removeCanvaMedia(presentation.slides as Array<Record<string, unknown>>).catch(
        (error) => console.error('[presentations] No se pudo limpiar la carpeta de Canva:', error)
      )
    }
    return result
  }

  /**
   * Una presentación importada desde Canva tiene su carpeta propia en Medios: al eliminarla se
   * borra también esa carpeta. Con cautela: no se toca nada si otra presentación usa esos medios,
   * y si la carpeta contiene archivos ajenos solo se borran los medios de la presentación.
   */
  private async removeCanvaMedia(slides: Array<Record<string, unknown>>) {
    const mediaIds = [
      ...new Set(
        slides
          .filter((slide) => String(slide.canvaSourceKey ?? '').startsWith(CANVA_API_SOURCE_PREFIX))
          .map((slide) => Number(slide.mediaId))
          .filter((id) => Number.isFinite(id) && id > 0)
      )
    ]
    if (mediaIds.length === 0) return

    const others = await this.presentationsService.getPresentations(undefined)
    const usedElsewhere = others.some((other) =>
      (other.slides as Array<Record<string, unknown>>).some((slide) => mediaIds.includes(Number(slide.mediaId)))
    )
    if (usedElsewhere) return

    const prisma = getPrisma()
    const media = await prisma.media.findMany({ where: { id: { in: mediaIds }, deletedAt: null } })
    const folders = [...new Set(media.map((item) => item.folder).filter((folder): folder is string => !!folder))]

    for (const folder of folders) {
      const inFolder = await prisma.media.findMany({
        where: {
          deletedAt: null,
          OR: [{ folder }, { folder: { startsWith: `${folder}/` } }]
        },
        select: { id: true }
      })
      if (inFolder.every((item) => mediaIds.includes(item.id))) {
        await this.mediaService.deleteFolder(folder)
      }
    }

    // Si la carpeta tenía archivos ajenos no se borró entera: se eliminan solo los medios de la presentación.
    // Los medios sueltos en la raíz (importaciones antiguas) no se tocan.
    for (const item of media) {
      const stillThere = await this.mediaService.findOne(item.id)
      if (stillThere && !stillThere.deletedAt && stillThere.folder && folders.includes(stillThere.folder)) {
        await this.mediaService.deleteFile(item.id).catch(() => undefined)
      }
    }
  }
}
