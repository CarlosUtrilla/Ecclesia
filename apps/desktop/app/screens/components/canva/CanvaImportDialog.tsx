import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { Api } from '@ecclesia/queries'
import { Button } from '@/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/ui/dialog'
import { Input } from '@/ui/input'
import { Label } from '@/ui/label'
import { Switch } from '@/ui/switch'
import { ScrollArea } from '@/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { cn } from '@/lib/utils'

export type CanvaImportFormat = 'png' | 'jpg' | 'mp4'
export type CanvaImportQuality = 'horizontal_720p' | 'horizontal_1080p' | 'horizontal_4k'
export type CanvaImportDestination = 'media' | 'presentation'

export type CanvaDesignItem = {
  id: string
  title?: string
  pageCount?: number
  thumbnailUrl?: string
  updatedAt: number
}

export type CanvaImportedItem = {
  page: number | null
  media: { id: number | string; name?: string; [key: string]: unknown }
}

export type CanvaImportResult = {
  design: CanvaDesignItem
  format: CanvaImportFormat
  destination: CanvaImportDestination
  /** Si el diseño ya tenía presentación, su id: hay que sincronizarla en vez de crear otra. */
  existingPresentationId?: number
  /** Carpeta de medios donde quedaron los archivos (null = raíz). */
  folder: string | null
  items: CanvaImportedItem[]
  /** Solo si el destino es una presentación y el formato es MP4. */
  playback?: { autoplay: boolean; loop: boolean }
}

export type ExistingCanvaPresentation = {
  id: number
  title: string
  targetFolder: string | null
  replaceMediaIds: number[]
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  confirmLabel?: string
  /** Carpeta de medios actual (null = raíz). */
  currentFolder?: string | null
  /** Destinos ofrecidos; con uno solo no se muestra el selector. */
  destinations?: CanvaImportDestination[]
  /** Importa este diseño directamente, sin mostrar el selector de diseños (sincronizar). */
  fixedDesignId?: string
  /** Sincronizar: carpeta de medios donde ya están los archivos del diseño (se reutiliza). */
  targetFolder?: string | null
  /** Sincronizar: medios anteriores que se borran al terminar (solo si están en `targetFolder`). */
  replaceMediaIds?: number[]
  /**
   * Destino Presentación: si el diseño ya tiene una presentación, devuelve sus datos para
   * sincronizarla en vez de crear un duplicado.
   */
  findExistingPresentation?: (designId: string) => Promise<ExistingCanvaPresentation | null>
  onImported: (result: CanvaImportResult) => void | Promise<void>
}

const FORMAT_LABELS: Record<CanvaImportFormat, string> = {
  png: 'PNG (imagen)',
  jpg: 'JPG (imagen)',
  mp4: 'MP4 (video)'
}

const QUALITY_LABELS: Record<CanvaImportQuality, string> = {
  horizontal_720p: '720p',
  horizontal_1080p: '1080p',
  horizontal_4k: '4K'
}

const DESTINATION_LABELS: Record<CanvaImportDestination, string> = {
  media: 'Medios',
  presentation: 'Presentación'
}

/** Convierte "1, 2, 5-10" en páginas válidas (1..max). Devuelve null si el texto no es válido. */
function parsePageRanges(text: string, max: number): number[] | null {
  const pages = new Set<number>()
  for (const part of text.split(',')) {
    const chunk = part.trim()
    if (!chunk) continue
    const match = chunk.match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!match) return null
    const start = Number(match[1])
    const end = match[2] ? Number(match[2]) : start
    if (start < 1 || end < start || end > max) return null
    for (let page = start; page <= end; page += 1) pages.add(page)
  }
  return [...pages].sort((first, second) => first - second)
}

function formatPageRanges(pages: number[]): string {
  const sorted = [...pages].sort((first, second) => first - second)
  const parts: string[] = []
  let index = 0
  while (index < sorted.length) {
    let end = index
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end += 1
    parts.push(end > index ? `${sorted[index]}-${sorted[end]}` : String(sorted[index]))
    index = end + 1
  }
  return parts.join(', ')
}

type PagePickerProps = {
  designId: string
  pageCount: number
  selected: Set<number>
  onChange: (pages: Set<number>) => void
  disabled?: boolean
}

function PagePicker({ designId, pageCount, selected, onChange, disabled }: PagePickerProps) {
  const [thumbnails, setThumbnails] = useState<Record<number, string | undefined>>({})
  const [rangeText, setRangeText] = useState('')
  const [rangeInvalid, setRangeInvalid] = useState(false)

  useEffect(() => {
    let cancelled = false
    setThumbnails({})
    Api.fetch.canva
      .getDesignPages({ body: { designId } })
      .then((pages) => {
        if (cancelled) return
        setThumbnails(Object.fromEntries(pages.map((page) => [page.index, page.thumbnailUrl])))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [designId])

  useEffect(() => {
    setRangeText(formatPageRanges([...selected]))
    setRangeInvalid(false)
  }, [selected])

  const toggle = (page: number) => {
    const next = new Set(selected)
    if (next.has(page)) next.delete(page)
    else next.add(page)
    onChange(next)
  }

  const applyRange = (text: string) => {
    setRangeText(text)
    const parsed = parsePageRanges(text, pageCount)
    setRangeInvalid(parsed === null)
    if (parsed) onChange(new Set(parsed))
  }

  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center justify-between gap-2">
        <Label>
          Páginas ({selected.size} de {pageCount})
        </Label>
        <div className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => onChange(new Set(Array.from({ length: pageCount }, (_, i) => i + 1)))}
          >
            Todas
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => onChange(new Set())}
          >
            Ninguna
          </Button>
        </div>
      </div>

      <Input
        value={rangeText}
        onChange={(event) => applyRange(event.target.value)}
        placeholder="Ej: 1, 2, 5-10"
        disabled={disabled}
        aria-invalid={rangeInvalid}
        className={cn('h-8 text-xs', rangeInvalid && 'border-destructive')}
      />

      <ScrollArea className="h-40">
        <div className="grid grid-cols-5 gap-2 pr-3">
          {Array.from({ length: pageCount }, (_, index) => index + 1).map((page) => {
            const isSelected = selected.has(page)
            return (
              <button
                key={page}
                type="button"
                disabled={disabled}
                onClick={() => toggle(page)}
                className={cn(
                  'relative overflow-hidden rounded border-2 transition-opacity',
                  isSelected ? 'border-primary' : 'border-transparent opacity-50 hover:opacity-80'
                )}
              >
                <div className="aspect-video w-full bg-muted">
                  {thumbnails[page] ? (
                    <img
                      src={thumbnails[page]}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                <span className="absolute bottom-0.5 left-0.5 rounded bg-background/80 px-1 text-[10px] font-medium">
                  {page}
                </span>
              </button>
            )
          })}
        </div>
      </ScrollArea>
    </div>
  )
}

export function CanvaImportDialog({
  open,
  onOpenChange,
  title = 'Importar desde Canva',
  confirmLabel = 'Importar',
  currentFolder = null,
  destinations = ['media'],
  fixedDesignId,
  targetFolder,
  replaceMediaIds,
  findExistingPresentation,
  onImported
}: Props) {
  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState('')
  const [designs, setDesigns] = useState<CanvaDesignItem[]>([])
  const [continuation, setContinuation] = useState<string | undefined>()
  const [isLoadingList, setIsLoadingList] = useState(false)
  const [selected, setSelected] = useState<CanvaDesignItem | null>(null)
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set())
  const [destination, setDestination] = useState<CanvaImportDestination>(destinations[0])
  const [format, setFormat] = useState<CanvaImportFormat>('mp4')
  const [quality, setQuality] = useState<CanvaImportQuality>('horizontal_1080p')
  const [videoPerPage, setVideoPerPage] = useState(false)
  const [videoAutoplay, setVideoAutoplay] = useState(true)
  const [videoLoop, setVideoLoop] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState('')
  const [existing, setExisting] = useState<ExistingCanvaPresentation | null>(null)

  const loadDesigns = useCallback(async (nextQuery: string, nextContinuation?: string) => {
    setIsLoadingList(true)
    setError('')
    try {
      const result = await Api.fetch.canva.listDesigns({
        body: { query: nextQuery || undefined, continuation: nextContinuation }
      })
      setDesigns((previous) =>
        nextContinuation ? [...previous, ...result.designs] : result.designs
      )
      setContinuation(result.continuation)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los diseños de Canva')
    } finally {
      setIsLoadingList(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setSelected(null)
    setError('')
    setDestination(destinations[0])
    if (fixedDesignId) {
      setIsLoadingList(true)
      Api.fetch.canva
        .getDesign({ body: { designId: fixedDesignId } })
        .then((design) => setSelected(design))
        .catch((err) =>
          setError(err instanceof Error ? err.message : 'No se pudo leer el diseño de Canva')
        )
        .finally(() => setIsLoadingList(false))
      return
    }
    loadDesigns(query)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, loadDesigns, fixedDesignId])

  const selectDesign = (design: CanvaDesignItem) => {
    setSelected(design)
    setSelectedPages(
      new Set(Array.from({ length: design.pageCount ?? 1 }, (_, index) => index + 1))
    )
  }

  // Al llegar el diseño fijo (sincronizar) se seleccionan todas sus páginas.
  useEffect(() => {
    if (fixedDesignId && selected) {
      setSelectedPages(
        new Set(Array.from({ length: selected.pageCount ?? 1 }, (_, index) => index + 1))
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixedDesignId, selected?.id])

  useEffect(() => {
    let cancelled = false
    setExisting(null)
    if (selected && destination === 'presentation' && findExistingPresentation) {
      findExistingPresentation(selected.id)
        .then((found) => {
          if (!cancelled) setExisting(found)
        })
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, destination])

  const pageCount = selected?.pageCount ?? 1
  const pageList = useMemo(
    () => [...selectedPages].sort((first, second) => first - second),
    [selectedPages]
  )
  const isPresentation = destination === 'presentation'
  const perPageVideo = format === 'mp4' && (isPresentation || videoPerPage)
  const fileCount = format === 'mp4' && !perPageVideo ? 1 : pageList.length
  const allPagesSelected = pageList.length === pageCount

  const effectiveTargetFolder = existing ? existing.targetFolder : targetFolder
  const effectiveReplaceIds = existing ? existing.replaceMediaIds : replaceMediaIds

  const handleImport = async () => {
    if (!selected || pageList.length === 0) return
    setIsImporting(true)
    setError('')
    try {
      const result = await Api.fetch.canva.importDesign({
        body: {
          designId: selected.id,
          title: selected.title || 'Canva',
          format,
          videoQuality: format === 'mp4' ? quality : undefined,
          videoPerPage: perPageVideo,
          pages: allPagesSelected && !perPageVideo ? undefined : pageList,
          parentFolder: currentFolder,
          folderName: selected.title || 'Canva',
          // Una presentación siempre tiene su carpeta propia en Medios.
          forceFolder: isPresentation,
          targetFolder: effectiveTargetFolder || undefined,
          replaceMediaIds: effectiveTargetFolder ? effectiveReplaceIds : undefined
        }
      })
      await onImported({
        design: selected,
        format,
        destination,
        existingPresentationId: existing?.id,
        folder: result.folder,
        items: result.items as CanvaImportedItem[],
        playback:
          isPresentation && format === 'mp4'
            ? { autoplay: videoAutoplay, loop: videoLoop }
            : undefined
      })
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo importar el diseño')
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (isImporting ? undefined : onOpenChange(next))}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        {fixedDesignId ? (
          <div className="rounded-md border p-3 text-sm">
            {selected ? (
              <>
                <p className="font-medium">{selected.title || 'Sin título'}</p>
                <p className="text-xs text-muted-foreground">
                  {pageCount} {pageCount === 1 ? 'página' : 'páginas'}
                </p>
              </>
            ) : isLoadingList ? (
              <Loader2 className="size-4 animate-spin text-muted-foreground" />
            ) : null}
          </div>
        ) : (
          <>
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                setQuery(searchInput.trim())
              }}
            >
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Buscar en tus diseños de Canva"
                disabled={isImporting}
              />
              <Button type="submit" variant="outline" disabled={isImporting || isLoadingList}>
                <Search className="size-4" />
              </Button>
            </form>

            <ScrollArea className="h-60 rounded-md border">
              <div className="grid grid-cols-3 gap-3 p-3">
                {designs.map((design) => (
                  <button
                    key={design.id}
                    type="button"
                    disabled={isImporting}
                    onClick={() => selectDesign(design)}
                    className={cn(
                      'rounded-md border p-1.5 text-left transition-colors hover:bg-muted/50',
                      selected?.id === design.id && 'border-primary bg-muted'
                    )}
                  >
                    <div className="aspect-video w-full overflow-hidden rounded bg-muted">
                      {design.thumbnailUrl ? (
                        <img
                          src={design.thumbnailUrl}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </div>
                    <p className="mt-1.5 truncate text-xs font-medium">
                      {design.title || 'Sin título'}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {design.pageCount ?? 1}{' '}
                      {(design.pageCount ?? 1) === 1 ? 'página' : 'páginas'}
                    </p>
                  </button>
                ))}
              </div>
              {!isLoadingList && designs.length === 0 && !error ? (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  No se encontraron diseños.
                </p>
              ) : null}
              <div className="flex justify-center pb-3">
                {isLoadingList ? (
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                ) : continuation ? (
                  <Button variant="ghost" size="sm" onClick={() => loadDesigns(query, continuation)}>
                    Cargar más
                  </Button>
                ) : null}
              </div>
            </ScrollArea>
          </>
        )}

        {selected && pageCount > 1 ? (
          <PagePicker
            designId={selected.id}
            pageCount={pageCount}
            selected={selectedPages}
            onChange={setSelectedPages}
            disabled={isImporting}
          />
        ) : null}

        <div className="grid grid-cols-3 gap-3">
          {destinations.length > 1 ? (
            <div className="space-y-1.5">
              <Label>Importar a</Label>
              <Select
                value={destination}
                onValueChange={(value) => setDestination(value as CanvaImportDestination)}
                disabled={isImporting}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {destinations.map((item) => (
                    <SelectItem key={item} value={item}>
                      {DESTINATION_LABELS[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label>Formato</Label>
            <Select
              value={format}
              onValueChange={(value) => setFormat(value as CanvaImportFormat)}
              disabled={isImporting}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(FORMAT_LABELS) as CanvaImportFormat[]).map((item) => (
                  <SelectItem key={item} value={item}>
                    {FORMAT_LABELS[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {format === 'mp4' ? (
            <div className="space-y-1.5">
              <Label>Calidad del video</Label>
              <Select
                value={quality}
                onValueChange={(value) => setQuality(value as CanvaImportQuality)}
                disabled={isImporting}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(QUALITY_LABELS) as CanvaImportQuality[]).map((item) => (
                    <SelectItem key={item} value={item}>
                      {QUALITY_LABELS[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>

        {format === 'mp4' && pageList.length > 1 && !isPresentation ? (
          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <Label htmlFor="canva-video-per-page">Un video por página</Label>
              <p className="text-xs text-muted-foreground">
                Desactivado: un solo video con las páginas elegidas.
              </p>
            </div>
            <Switch
              id="canva-video-per-page"
              checked={videoPerPage}
              onCheckedChange={setVideoPerPage}
              disabled={isImporting}
            />
          </div>
        ) : null}

        {isPresentation && format === 'mp4' ? (
          <div className="space-y-2 rounded-md border p-3">
            <div className="flex items-center justify-between">
              <Label htmlFor="canva-video-autoplay">Reproducir automáticamente al mostrar</Label>
              <Switch
                id="canva-video-autoplay"
                checked={videoAutoplay}
                onCheckedChange={setVideoAutoplay}
                disabled={isImporting}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="canva-video-loop">Repetir el video en bucle</Label>
              <Switch
                id="canva-video-loop"
                checked={videoLoop}
                onCheckedChange={setVideoLoop}
                disabled={isImporting}
              />
            </div>
          </div>
        ) : null}

        {selected && (isPresentation || fileCount > 1) ? (
          <p className="text-xs text-muted-foreground">
            {existing
              ? `Este diseño ya tiene la presentación «${existing.title}»: se sincronizará (sus diapositivas pasan a ser las páginas elegidas) en vez de crear otra.`
              : effectiveTargetFolder
              ? `Los archivos anteriores de la carpeta «${effectiveTargetFolder}» se reemplazarán por los nuevos.`
              : `Los archivos se guardarán en una carpeta nueva en Medios llamada «${selected.title || 'Canva'}».`}
          </p>
        ) : null}

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <DialogFooter>
          <Button variant="outline" disabled={isImporting} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={!selected || pageList.length === 0 || isImporting} onClick={handleImport}>
            {isImporting ? <Loader2 className="size-4 animate-spin" /> : null}
            {isImporting ? 'Importando…' : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
