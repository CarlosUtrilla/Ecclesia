import { Api } from '@ecclesia/queries'
import {
  BASE_CANVAS_HEIGHT,
  BASE_CANVAS_WIDTH,
  buildCanvasItemStyle,
  createMediaSlide,
  parseCanvasItemStyle,
  withVideoLiveBehavior
} from './slideUtils'

/** Prefijo del `canvaSourceKey` de las diapositivas importadas por la API de Canva (el resto es el id del diseño). */
export const CANVA_API_SOURCE_PREFIX = 'canva-api:'

/** Diapositiva con el medio ocupando todo el lienzo. */
export function createCanvaFullSlide(mediaId: number, themeId?: number | null) {
  const baseSlide = withVideoLiveBehavior(createMediaSlide(mediaId, themeId), 'auto')
  const baseItem = baseSlide.items[0]
  const fullTextStyle = {
    ...baseSlide.textStyle,
    mediaWidth: 100,
    mediaHeight: 100,
    offsetX: 0,
    offsetY: 0
  }

  if (!baseItem) return { ...baseSlide, textStyle: fullTextStyle }

  const currentStyle = parseCanvasItemStyle(baseItem.customStyle, 'MEDIA')
  const fullStyle = buildCanvasItemStyle(
    { ...currentStyle, x: 0, y: 0, width: BASE_CANVAS_WIDTH, height: BASE_CANVAS_HEIGHT },
    'MEDIA'
  )

  return {
    ...baseSlide,
    items: [{ ...baseItem, customStyle: fullStyle }],
    textStyle: fullTextStyle
  }
}

export type CanvaVideoPlayback = { autoplay: boolean; loop: boolean }

/** Diapositivas nuevas para un diseño de Canva ya importado a medios (una por archivo). */
export function buildCanvaSlides(
  designId: string,
  items: Array<{ page: number | null; mediaId: number }>,
  playback?: CanvaVideoPlayback,
  themeId?: number | null
) {
  return items.map((item) => ({
    ...createCanvaFullSlide(item.mediaId, themeId),
    ...(playback
      ? {
          videoLiveBehavior: playback.autoplay ? ('auto' as const) : ('manual' as const),
          videoLoop: playback.loop
        }
      : {}),
    canvaSourceKey: `${CANVA_API_SOURCE_PREFIX}${designId}`,
    canvaSlideNumber: item.page ?? undefined
  }))
}

export type CanvaImportedAsset = {
  mediaId: number
  sourceKey: string
  slideNumber: number | null
}

type SlideLike = {
  id: string
  type: string
  text?: string
  items?: Array<{ text?: string }>
  themeId?: number | null
  transitionSettings?: unknown
  videoLoop?: boolean
  videoLiveBehavior?: string
  canvaSourceKey?: string
  canvaSlideNumber?: number
}

/**
 * Inserta/actualiza diapositivas por "slot" (origen + número de página).
 * Las existentes conservan su id, tema, transición y reproducción; las nuevas se añaden al final.
 */
export function mergeCanvaAssetsIntoSlides<T extends SlideLike>(
  slides: T[],
  assets: CanvaImportedAsset[],
  options: {
    playback?: CanvaVideoPlayback
    globalThemeId?: number | null
    dropBlankInitialSlide?: boolean
  } = {}
) {
  const { playback, globalThemeId = null, dropBlankInitialSlide = false } = options
  const isBlankInitialSlide =
    dropBlankInitialSlide &&
    slides.length === 1 &&
    slides[0].type === 'TEXT' &&
    !slides[0].text?.trim() &&
    !(slides[0].items ?? []).some((item) => item.text?.trim())
  const nextSlides: T[] = isBlankInitialSlide ? [] : [...slides]
  const slotToIndex = new Map<string, number>()

  nextSlides.forEach((slide, index) => {
    if (!slide.canvaSourceKey || !slide.canvaSlideNumber) return
    slotToIndex.set(`${slide.canvaSourceKey.toLowerCase()}::${slide.canvaSlideNumber}`, index)
  })

  let updatedSlidesCount = 0
  let appendedSlidesCount = 0

  for (const asset of assets) {
    const hasStableSlot = asset.slideNumber !== null
    const slotKey = hasStableSlot ? `${asset.sourceKey.toLowerCase()}::${asset.slideNumber}` : ''
    const existingIndex = hasStableSlot ? slotToIndex.get(slotKey) : undefined

    if (existingIndex !== undefined) {
      const currentSlide = nextSlides[existingIndex]
      const replacement = createCanvaFullSlide(
        asset.mediaId,
        currentSlide.themeId ?? globalThemeId
      )
      nextSlides[existingIndex] = {
        ...replacement,
        id: currentSlide.id,
        themeId: currentSlide.themeId ?? globalThemeId ?? null,
        transitionSettings: currentSlide.transitionSettings || replacement.transitionSettings,
        videoLoop: currentSlide.videoLoop === true,
        videoLiveBehavior: currentSlide.videoLiveBehavior || replacement.videoLiveBehavior,
        canvaSourceKey: asset.sourceKey,
        canvaSlideNumber: asset.slideNumber ?? undefined
      } as unknown as T
      updatedSlidesCount += 1
      continue
    }

    const created = createCanvaFullSlide(asset.mediaId, globalThemeId)
    nextSlides.push({
      ...created,
      ...(playback
        ? {
            videoLiveBehavior: playback.autoplay ? ('auto' as const) : ('manual' as const),
            videoLoop: playback.loop
          }
        : {}),
      canvaSourceKey: asset.sourceKey,
      canvaSlideNumber: asset.slideNumber ?? undefined
    } as unknown as T)
    appendedSlidesCount += 1
    if (hasStableSlot) slotToIndex.set(slotKey, nextSlides.length - 1)
  }

  return { slides: nextSlides, updatedSlidesCount, appendedSlidesCount }
}

/**
 * Sincronización: las diapositivas del diseño pasan a ser exactamente las páginas recibidas.
 * Las que ya existían para esa página conservan su id, tema y transición; las páginas que
 * ya no están se eliminan y las nuevas se crean. Todo queda ordenado por página y en la
 * posición de la primera diapositiva del diseño (las demás diapositivas no se tocan).
 */
export function replaceCanvaDesignSlides<T extends SlideLike>(
  slides: T[],
  assets: CanvaImportedAsset[],
  options: { playback?: CanvaVideoPlayback; globalThemeId?: number | null } = {}
) {
  const { playback, globalThemeId = null } = options
  const sourceKey = assets[0]?.sourceKey.toLowerCase()
  const isFromSource = (slide: T) => slide.canvaSourceKey?.toLowerCase() === sourceKey
  const existingByPage = new Map<number, T>()
  for (const slide of slides) {
    if (isFromSource(slide) && slide.canvaSlideNumber && !existingByPage.has(slide.canvaSlideNumber)) {
      existingByPage.set(slide.canvaSlideNumber, slide)
    }
  }

  let updatedSlidesCount = 0
  let appendedSlidesCount = 0
  const sortedAssets = [...assets].sort((a, b) => (a.slideNumber ?? 0) - (b.slideNumber ?? 0))
  const designSlides = sortedAssets.map((asset) => {
    const current = asset.slideNumber ? existingByPage.get(asset.slideNumber) : undefined
    if (current) {
      updatedSlidesCount += 1
      const replacement = createCanvaFullSlide(asset.mediaId, current.themeId ?? globalThemeId)
      return {
        ...replacement,
        id: current.id,
        themeId: current.themeId ?? globalThemeId ?? null,
        transitionSettings: current.transitionSettings || replacement.transitionSettings,
        videoLoop: current.videoLoop === true,
        videoLiveBehavior: current.videoLiveBehavior || replacement.videoLiveBehavior,
        canvaSourceKey: asset.sourceKey,
        canvaSlideNumber: asset.slideNumber ?? undefined
      } as unknown as T
    }
    appendedSlidesCount += 1
    return {
      ...createCanvaFullSlide(asset.mediaId, globalThemeId),
      ...(playback
        ? {
            videoLiveBehavior: playback.autoplay ? ('auto' as const) : ('manual' as const),
            videoLoop: playback.loop
          }
        : {}),
      canvaSourceKey: asset.sourceKey,
      canvaSlideNumber: asset.slideNumber ?? undefined
    } as unknown as T
  })

  const firstIndex = slides.findIndex(isFromSource)
  const removedSlidesCount = slides.filter(isFromSource).length - updatedSlidesCount
  const result: T[] = []
  slides.forEach((slide, index) => {
    if (index === firstIndex) result.push(...designSlides)
    if (!isFromSource(slide)) result.push(slide)
  })
  if (firstIndex === -1) result.push(...designSlides)

  return { slides: result, updatedSlidesCount, appendedSlidesCount, removedSlidesCount }
}

/**
 * Sincronizar: localiza la carpeta de Medios donde ya están los archivos del diseño y los medios
 * actuales, para reutilizar la carpeta y reemplazar su contenido en vez de crear otra.
 */
export async function resolveCanvaSyncTarget(
  slides: Array<{ canvaSourceKey?: string; mediaId?: number | null }>,
  designId: string
): Promise<{ targetFolder: string | null; replaceMediaIds: number[] }> {
  const sourceKey = `${CANVA_API_SOURCE_PREFIX}${designId}`.toLowerCase()
  const ids = slides
    .filter((slide) => slide.canvaSourceKey?.toLowerCase() === sourceKey && slide.mediaId)
    .map((slide) => Number(slide.mediaId))
  if (ids.length === 0) return { targetFolder: null, replaceMediaIds: [] }

  const media = await Api.fetch.media.getMediaByIds({ body: { ids } })
  const counts = new Map<string, number>()
  for (const item of media) {
    if (item.folder) counts.set(item.folder, (counts.get(item.folder) ?? 0) + 1)
  }
  const [targetFolder] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null]
  return { targetFolder, replaceMediaIds: ids }
}

/** Presentación ya existente creada a partir de este diseño de Canva (null si no hay). */
export async function findPresentationForCanvaDesign(designId: string) {
  const sourceKey = `${CANVA_API_SOURCE_PREFIX}${designId}`.toLowerCase()
  const presentations = await Api.fetch.presentations.getPresentations({ body: {} })
  const found = presentations.find((presentation) =>
    (presentation.slides as Array<{ canvaSourceKey?: string }>).some(
      (slide) => slide.canvaSourceKey?.toLowerCase() === sourceKey
    )
  )
  if (!found) return null
  const target = await resolveCanvaSyncTarget(found.slides as any[], designId)
  return { id: found.id, title: found.title, ...target }
}

/** Sincroniza una presentación guardada con el resultado de importar su diseño de Canva. */
export async function syncPresentationWithCanva(
  presentation: { id: number; title: string; slides: unknown[] },
  result: {
    design: { id: string }
    items: Array<{ page: number | null; media: { id: number | string } }>
    playback?: CanvaVideoPlayback
  }
) {
  const merged = replaceCanvaDesignSlides(
    presentation.slides as any[],
    result.items.map((item) => ({
      mediaId: Number(item.media.id),
      sourceKey: `${CANVA_API_SOURCE_PREFIX}${result.design.id}`,
      slideNumber: item.page
    })),
    { playback: result.playback }
  )
  await Api.fetch.presentations.updatePresentation({
    body: { id: presentation.id, data: { title: presentation.title, slides: merged.slides as any } }
  })
  return merged
}
