import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Input } from '@/ui/input'
import { Button } from '@/ui/button'
import { Tooltip } from '@/ui/tooltip'
import { generateUniqueId } from '@/lib/utils'
import { usePresentations } from '@/hooks/usePresentations'
import { useSchedule } from '@/contexts/ScheduleContext'
import { useLive } from '@/contexts/ScheduleContext/utils/liveContext'
import PresentationLibraryItem from './components/PresentationLibraryItem'
import PresentationPreview from './components/PresentationPreview'
import { Api } from '@ecclesia/queries'
import { ScrollArea } from '@/ui/scroll-area'
import { toast } from 'sonner'
import {
  CanvaImportDialog,
  CanvaImportResult
} from '@/screens/components/canva/CanvaImportDialog'
import {
  CANVA_API_SOURCE_PREFIX,
  resolveCanvaSyncTarget,
  syncPresentationWithCanva
} from '@/screens/editors/presentationEditor/utils/canvaSlides'
import { useCanvaStatus } from '@/hooks/useCanvaStatus'

/** Id del diseño de Canva del que se importó la presentación (null si no viene de la API de Canva). */
function getCanvaDesignId(slides: Array<{ canvaSourceKey?: string }>): string | null {
  const key = slides.find((slide) => slide.canvaSourceKey?.startsWith(CANVA_API_SOURCE_PREFIX))
    ?.canvaSourceKey
  return key ? key.slice(CANVA_API_SOURCE_PREFIX.length) : null
}

export default function PresentationsPanel() {
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const { presentations, isLoadingPresentations, refetchPresentations } = usePresentations({
    search: search || undefined
  })
  const { addItemToSchedule } = useSchedule()
  const { showItemOnLiveScreen } = useLive()
  const { isConnected: isCanvaConnected } = useCanvaStatus()
  const [canvaSyncTarget, setCanvaSyncTarget] = useState<{
    presentationId: number
    designId: string
    targetFolder: string | null
    replaceMediaIds: number[]
  } | null>(null)

  const handleCanvaSynced = async (result: CanvaImportResult) => {
    const target = presentations.find((item) => item.id === canvaSyncTarget?.presentationId)
    if (!target) return
    const merged = await syncPresentationWithCanva(target, result)
    await refetchPresentations()
    toast.success(
      `Sincronizado: ${merged.updatedSlidesCount} actualizada(s), ${merged.appendedSlidesCount} nueva(s), ${merged.removedSlidesCount} eliminada(s)`
    )
  }

  const selectedPresentation = useMemo(
    () => presentations.find((presentation) => presentation.id === selectedId) || presentations[0],
    [presentations, selectedId]
  )

  const presentationMediaIds = useMemo(() => {
    return Array.from(
      new Set(
        presentations.flatMap((presentation) =>
          presentation.slides.flatMap((slide: any) => {
            if (Array.isArray(slide.items)) {
              return slide.items
                .filter((item: any) => item.type === 'MEDIA' && item.accessData)
                .map((item: any) => Number(item.accessData))
                .filter((id: number) => Number.isFinite(id))
            }

            if (slide.type === 'MEDIA' && slide.mediaId) {
              return [Number(slide.mediaId)]
            }

            return []
          })
        )
      )
    )
  }, [presentations])

  const { data: presentationMedia = [] } = useQuery({
    ...Api.query.media.getMediaByIds({ body: { ids: presentationMediaIds } }),
    enabled: presentationMediaIds.length > 0
  })

  const presentationMediaById = useMemo(
    () => new Map(presentationMedia.map((mediaItem) => [mediaItem.id, mediaItem])),
    [presentationMedia]
  )

  return (
    <div className="h-full grid grid-cols-[340px_1fr]">
      <div className="border-r panel-scrollable">
        <div className="panel-header p-2 border-b flex items-center gap-2">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar presentación"
          />
          <Tooltip content="Nueva presentación">
            <Button size="icon" onClick={() => window.windowAPI.openPresentationWindow()}>
              <Plus className="size-4" />
            </Button>
          </Tooltip>
        </div>

        <ScrollArea
          className="panel-scroll-content p-2"
          viewPortClassName="[&>div]:!block [&>div]:space-y-1"
        >
          {isLoadingPresentations ? (
            <div className="text-sm text-muted-foreground p-2">Cargando presentaciones...</div>
          ) : presentations.length === 0 ? (
            <div className="text-sm text-muted-foreground p-2">No hay presentaciones todavía.</div>
          ) : (
            presentations.map((presentation) => (
              <PresentationLibraryItem
                key={presentation.id}
                isSelected={selectedPresentation?.id === presentation.id}
                onSelect={() => setSelectedId(presentation.id)}
                presentation={presentation}
                onAddToSchedule={() =>
                  addItemToSchedule({ type: 'PRESENTATION', accessData: presentation.id })
                }
                onShowLive={() =>
                  showItemOnLiveScreen(
                    {
                      id: generateUniqueId(),
                      type: 'PRESENTATION',
                      accessData: presentation.id.toString(),
                      formatting: null,
                      order: -1,
                      scheduleId: -1,
                      updatedAt: new Date(),
                      deletedAt: null
                    },
                    0
                  )
                }
                onSyncWithCanva={
                  isCanvaConnected && getCanvaDesignId(presentation.slides as any[])
                    ? async () => {
                        const designId = getCanvaDesignId(presentation.slides as any[]) as string
                        const target = await resolveCanvaSyncTarget(
                          presentation.slides as any[],
                          designId
                        )
                        setCanvaSyncTarget({ presentationId: presentation.id, designId, ...target })
                      }
                    : undefined
                }
                onDelete={async () => {
                  const ok = window.confirm(
                    getCanvaDesignId(presentation.slides as any[])
                      ? '¿Eliminar esta presentación? También se eliminará su carpeta de Medios con los archivos importados de Canva.'
                      : '¿Eliminar esta presentación?'
                  )
                  if (!ok) return
                  await Api.fetch.presentations.deletePresentation({
                    body: { id: presentation.id }
                  })
                  await refetchPresentations()
                }}
              />
            ))
          )}
        </ScrollArea>
      </div>

      <div className="panel-scrollable p-3">
        {selectedPresentation ? (
          <PresentationPreview
            presentation={selectedPresentation}
            presentationMediaById={presentationMediaById}
          />
        ) : null}
      </div>

      {canvaSyncTarget ? (
        <CanvaImportDialog
          open
          onOpenChange={(open) => {
            if (!open) setCanvaSyncTarget(null)
          }}
          title="Sincronizar con Canva"
          confirmLabel="Sincronizar"
          fixedDesignId={canvaSyncTarget.designId}
          targetFolder={canvaSyncTarget.targetFolder}
          replaceMediaIds={canvaSyncTarget.replaceMediaIds}
          destinations={['presentation']}
          onImported={handleCanvaSynced}
        />
      ) : null}
    </div>
  )
}
