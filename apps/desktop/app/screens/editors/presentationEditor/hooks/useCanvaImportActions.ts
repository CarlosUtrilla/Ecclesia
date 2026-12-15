import { UseFormSetValue } from 'react-hook-form'
import { Dispatch, SetStateAction } from 'react'
import { PresentationFormValues } from '../schema'
import {
  CanvaResolvedAsset,
  extractCanvaSlideNumber,
  getCanvaSourceKeyFromMp4Path,
  getCanvaSourceKeyFromZipPath,
  getCanvaZipFolderBaseName,
  getNextAvailableFolderName,
  sortCanvaResolvedAssets
} from '../utils/canvaImport'
import { Api } from '@ecclesia/queries'
import {
  CANVA_API_SOURCE_PREFIX,
  mergeCanvaAssetsIntoSlides,
  replaceCanvaDesignSlides
} from '../utils/canvaSlides'
import type { CanvaImportResult } from '../../../components/canva/CanvaImportDialog'


type Params = {
  slides: PresentationFormValues['slides']
  globalThemeId: number | null
  setValue: UseFormSetValue<PresentationFormValues>
  setSelectedSlideIndex: Dispatch<SetStateAction<number>>
  setSelectedItemId: Dispatch<SetStateAction<string | undefined>>
}

export default function useCanvaImportActions(params: Params) {
  const { slides, globalThemeId, setValue, setSelectedSlideIndex, setSelectedItemId } = params

  type ImportedAsset = { mediaId: number; sourceKey: string; slideNumber: number | null }
  type VideoPlayback = { autoplay: boolean; loop: boolean }

  /** Inserta/actualiza diapositivas por "slot" (origen + número de página). Devuelve cuántas cambiaron. */
  const applyAssetsToSlides = (
    importedAssets: ImportedAsset[],
    playback?: VideoPlayback,
    dropBlankInitialSlide = false
  ) => {
    const { slides: nextSlides, updatedSlidesCount, appendedSlidesCount } =
      mergeCanvaAssetsIntoSlides(slides, importedAssets, {
        playback,
        globalThemeId,
        dropBlankInitialSlide
      })

    setValue('slides', nextSlides, { shouldDirty: true })
    const lastSlide = nextSlides[nextSlides.length - 1]
    setSelectedSlideIndex(nextSlides.length - 1)
    setSelectedItemId(lastSlide?.items?.[0]?.id)

    return { updatedSlidesCount, appendedSlidesCount }
  }

  const importCanvaAssetsAsSlides = async () => {
    const selectedFiles = await window.mediaAPI.selectFiles('all')
    if (selectedFiles.length === 0) return

    type SelectedFile = (typeof selectedFiles)[number]
    const mp4Files: SelectedFile[] = []
    const zipFiles: SelectedFile[] = []
    const rejectedFiles: SelectedFile[] = []
    for (const f of selectedFiles) {
      const lower = f.fileName.toLowerCase()
      if (lower.endsWith('.mp4')) mp4Files.push(f)
      else if (lower.endsWith('.zip')) zipFiles.push(f)
      else rejectedFiles.push(f)
    }

    const rootFolders = await Api.fetch.media.listFolders({ body: { parentFolder: undefined } })
    const occupiedFolderNames = new Set(rootFolders)

    const resolvedMp4Paths: CanvaResolvedAsset[] = []
    let zipWithoutMp4Count = 0
    let zipExtractionFailureCount = 0

    for (const mp4File of mp4Files) {
      resolvedMp4Paths.push({
        fileName: mp4File.fileName,
        bytes: mp4File.bytes,
        sourceKey: getCanvaSourceKeyFromMp4Path(mp4File.fileName),
        slideNumber: extractCanvaSlideNumber(mp4File.fileName)
      })
    }

    for (const zipFile of zipFiles) {
      try {
        const folderBaseName = getCanvaZipFolderBaseName(zipFile.fileName)
        const folderName = getNextAvailableFolderName(folderBaseName, occupiedFolderNames)
        occupiedFolderNames.add(folderName)
        await Api.fetch.media.createFolder({ body: { folderPath: folderName } })

        const fd = new FormData()
        const blob = new Blob([zipFile.bytes])
        fd.append('file', blob, zipFile.fileName)
        fd.append('folder', folderName)
        const extracted = await Api.fetch.media.extractZipMp4(fd)

        if (!extracted || extracted.length === 0) {
          zipWithoutMp4Count += 1
          continue
        }

        for (const mediaRecord of extracted) {
          resolvedMp4Paths.push({
            fileName: mediaRecord.fileName || `${mediaRecord.name}.mp4`,
            bytes: new Uint8Array(0),
            mediaId: Number(mediaRecord.id),
            folder: folderName,
            sourceKey: getCanvaSourceKeyFromZipPath(zipFile.fileName),
            slideNumber: extractCanvaSlideNumber(mediaRecord.fileName || '')
          })
        }
      } catch {
        zipExtractionFailureCount += 1
      }
    }

    if (resolvedMp4Paths.length === 0) {
      const baseMessage = 'No se encontraron videos .mp4 para importar.'

      const details: string[] = []
      if (zipWithoutMp4Count > 0) {
        details.push(`${zipWithoutMp4Count} ZIP sin MP4`)
      }
      if (zipExtractionFailureCount > 0) {
        details.push(`${zipExtractionFailureCount} ZIP con error de extracción`)
      }

      alert(details.length > 0 ? `${baseMessage} (${details.join(', ')}).` : baseMessage)
      return
    }

    const sortedAssets = sortCanvaResolvedAssets(resolvedMp4Paths)
    const importedAssets: Array<{
      mediaId: number
      sourceKey: string
      slideNumber: number | null
    }> = []
    let failedImports = 0

    for (const entry of sortedAssets) {
      if (entry.mediaId) {
        importedAssets.push({
          mediaId: entry.mediaId,
          sourceKey: entry.sourceKey,
          slideNumber: entry.slideNumber
        })
        continue
      }
      try {
        const fd = new FormData()
        const blob = new Blob([entry.bytes])
        fd.append('file', blob, entry.fileName)
        if (entry.folder) fd.append('folder', entry.folder)
        const result = await Api.fetch.media.importFile(fd)
        const [mediaRecord] = result
        importedAssets.push({
          mediaId: Number(mediaRecord.id),
          sourceKey: entry.sourceKey,
          slideNumber: entry.slideNumber
        })
      } catch {
        failedImports += 1
      }
    }

    if (importedAssets.length === 0) {
      alert('No se pudo importar ningún video MP4 de Canva.')
      return
    }

    const { updatedSlidesCount, appendedSlidesCount } = applyAssetsToSlides(importedAssets)

    const skippedByFormat = rejectedFiles.length
    const importedCount = importedAssets.length

    if (
      failedImports === 0 &&
      skippedByFormat === 0 &&
      zipWithoutMp4Count === 0 &&
      zipExtractionFailureCount === 0
    ) {
      const parts = [`Se importaron ${importedCount} videos.`]
      if (updatedSlidesCount > 0) parts.push(`${updatedSlidesCount} diapositiva(s) actualizada(s).`)
      if (appendedSlidesCount > 0) parts.push(`${appendedSlidesCount} diapositiva(s) agregada(s).`)
      alert(parts.join(' '))
      return
    }

    const parts = [`Se importaron ${importedCount} videos.`]
    if (updatedSlidesCount > 0) parts.push(`${updatedSlidesCount} diapositiva(s) actualizada(s).`)
    if (appendedSlidesCount > 0) parts.push(`${appendedSlidesCount} diapositiva(s) agregada(s).`)

    if (skippedByFormat > 0) {
      parts.push(`Se omitieron ${skippedByFormat} archivo(s) por no ser .mp4.`)
    }

    if (zipWithoutMp4Count > 0) {
      parts.push(`${zipWithoutMp4Count} ZIP no contenía videos .mp4.`)
    }

    if (zipExtractionFailureCount > 0) {
      parts.push(`Falló la extracción de ${zipExtractionFailureCount} ZIP.`)
    }

    if (failedImports > 0) {
      parts.push(`Fallaron ${failedImports} importación(es).`)
    }

    alert(parts.join(' '))
  }

  /**
   * Aplica el resultado de una importación directa desde Canva (API) a las diapositivas.
   * Con `replace` (sincronizar) las diapositivas del diseño pasan a ser exactamente las recibidas.
   */
  const applyCanvaImportResult = (
    result: CanvaImportResult,
    playback?: VideoPlayback,
    replace = false
  ) => {
    const sourceKey = `${CANVA_API_SOURCE_PREFIX}${result.design.id}`
    const assets: ImportedAsset[] = result.items.map((item) => ({
      mediaId: Number(item.media.id),
      sourceKey,
      slideNumber: item.page
    }))
    if (!replace) return { ...applyAssetsToSlides(assets, playback, true), removedSlidesCount: 0 }

    const merged = replaceCanvaDesignSlides(slides, assets, { playback, globalThemeId })
    setValue('slides', merged.slides, { shouldDirty: true })
    setSelectedSlideIndex(0)
    setSelectedItemId(merged.slides[0]?.items?.[0]?.id)
    return merged
  }

  return { importCanvaAssetsAsSlides, applyCanvaImportResult }
}
