import { useSchedule } from '@/contexts/ScheduleContext'
import { useQuery } from '@tanstack/react-query'
import { LayoutGrid, List, Radio } from 'lucide-react'
import { RenderSongLyrics } from './components/RenderSongLyrics'
import RenderBibleLiveControls from './components/RenderBibleLiveControls'
import { RenderMedia } from './components/RenderMedia'
import { RenderTimerControls } from './components/RenderTimerControls'
import { RenderDictionaryControls } from './components/RenderDictionaryControls'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/ui/button'
import { cn } from '@/lib/utils'
import { ViewModeTypes } from './types'
import RenderGridMode from './components/RenderGridMode'
import { useLive } from '../../../contexts/ScheduleContext/utils/liveContext'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { resolveSlideVerse } from '@/lib/presentationVerseController'
import RenderPresentationLiveController from './components/RenderPresentationLiveController/index'
import { isPresentationLikeMedia } from './liveRenderTarget'

const LIVE_VIEW_MODE_KEY = 'items-on-live-view-mode'

function getInitialViewMode(): ViewModeTypes {
  const savedMode = localStorage.getItem(LIVE_VIEW_MODE_KEY)
  return savedMode === 'grid' ? 'grid' : 'list'
}

export default function LivePanel() {
  const { itemOnLive, getScheduleItemContentScreen, songs, media, presentations } = useSchedule()
  const {
    liveContentVersion,
    itemIndex,
    setItemIndex,
    presentationVerseBySlideKey,
    setPresentationVerseBySlideKey,
    presentationBibleOverrideByKey
  } = useLive()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [viewMode, setViewMode] = useState<ViewModeTypes>(getInitialViewMode)

  useEffect(() => {
    localStorage.setItem(LIVE_VIEW_MODE_KEY, viewMode)
  }, [viewMode])

  const { data, refetch } = useQuery({
    queryKey: [
      'liveItemContent',
      itemOnLive?.accessData,
      liveContentVersion,
      presentationBibleOverrideByKey
    ],
    queryFn: () => {
      return getScheduleItemContentScreen(itemOnLive!, {
        presentationBibleOverrideByKey
      })
    },
    enabled: !!itemOnLive
  })

  useEffect(() => {
    if (!itemOnLive) return
    refetch()
  }, [songs, media, presentations, itemOnLive, refetch])

  const showsSlides = useMemo(
    () => isPresentationLikeMedia(itemOnLive, data, media),
    [itemOnLive, data, media]
  )

  const slideCount = useMemo(() => {
    if (!Array.isArray(data?.content)) return 0
    return data.content.length
  }, [data?.content])

  // Un solo punto de navegación para las dos entradas: las flechas del panel
  // (solo con foco) y el apuntador de presentación (desde cualquier ventana,
  // incluso con Ecclesia en segundo plano).
  const navigateLive = useCallback(
    (direction: 'prev' | 'next') => {
      if (!itemOnLive || slideCount <= 0) return

      const isBackward = direction === 'prev'
      const isForward = direction === 'next'

      if (itemOnLive.type === 'PRESENTATION' && Array.isArray(data?.content)) {
        const safeIndex = Math.max(0, Math.min(itemIndex, slideCount - 1))
        const activeSlide = data.content[safeIndex]
        const verseController = resolveSlideVerse(
          activeSlide,
          safeIndex,
          presentationVerseBySlideKey
        )

        if (verseController) {
          if (isForward && verseController.current < verseController.end) {
            setPresentationVerseBySlideKey((previous) => ({
              ...previous,
              [verseController.slideKey]: verseController.current + 1
            }))
            return
          }

          if (isBackward && verseController.current > verseController.start) {
            setPresentationVerseBySlideKey((previous) => ({
              ...previous,
              [verseController.slideKey]: verseController.current - 1
            }))
            return
          }
        }
      }

      if (isBackward) {
        setItemIndex(Math.max(0, itemIndex - 1))
        return
      }

      if (isForward) {
        setItemIndex(Math.min(slideCount - 1, itemIndex + 1))
      }
    },
    [
      itemOnLive,
      slideCount,
      data?.content,
      itemIndex,
      presentationVerseBySlideKey,
      setPresentationVerseBySlideKey,
      setItemIndex
    ]
  )

  useKeyboardShortcuts(containerRef, {
    onNavigate: (direction) => {
      if (direction === 'left' || direction === 'up') navigateLive('prev')
      if (direction === 'right' || direction === 'down') navigateLive('next')
    }
  })

  // AvPág/RePág llegan por el proceso principal, no por el DOM de este panel:
  // así el apuntador funciona sin foco e incluso con la app en segundo plano.
  useEffect(() => {
    return window.presenterRemoteAPI?.onNavigate(navigateLive)
  }, [navigateLive])

  // Los aceleradores globales secuestran AvPág/RePág en todo el sistema, así
  // que solo se piden mientras hay algo en vivo que navegar.
  useEffect(() => {
    const api = window.presenterRemoteAPI
    if (!api) return

    api.setEnabled(Boolean(itemOnLive) && slideCount > 0)
    return () => api.setEnabled(false)
  }, [itemOnLive, slideCount])

  const renderContent = () => {
    const content = data!.content
    if (
      viewMode === 'grid' &&
      itemOnLive!.type !== 'MEDIA' &&
      itemOnLive!.type !== 'PRESENTATION'
    ) {
      return (
        <div className="h-full min-h-0 overflow-auto">
          <RenderGridMode data={content} />
        </div>
      )
    }
    switch (itemOnLive!.type) {
      case 'SONG':
        return <RenderSongLyrics />
      case 'BIBLE':
        return <RenderBibleLiveControls data={content} />
      case 'MEDIA': {
        if (showsSlides) {
          return <RenderPresentationLiveController data={content} />
        }
        return <RenderMedia />
      }
      case 'PRESENTATION':
        return <RenderPresentationLiveController data={content} />
      case 'TIMER':
        return <RenderTimerControls />
      case 'DICTIONARY':
        return <RenderDictionaryControls data={content} />
      default:
        return <div className="p-4 text-sm text-muted-foreground">Vista previa no disponible.</div>
    }
  }

  return (
    <div
      ref={containerRef}
      className="h-full min-w-1/3 flex flex-col min-h-0 overflow-hidden"
      onMouseDown={() => containerRef.current?.focus()}
    >
      <div className="shrink-0">
        <div className="h-11 bg-panel-header px-3 border-b flex items-center gap-2 text-sm">
          <div className={cn('truncate', itemOnLive ? 'font-medium' : 'text-muted-foreground')}>
            <span>
              {itemOnLive ? (
                <>
                  {itemOnLive.type === 'SONG'
                    ? 'Canción'
                    : itemOnLive.type === 'BIBLE'
                      ? 'Biblia'
                      : itemOnLive.type === 'MEDIA'
                        ? showsSlides
                          ? 'Presentación'
                          : 'Multimedia'
                        : itemOnLive.type === 'PRESENTATION'
                          ? 'Presentación'
                          : itemOnLive.type === 'TIMER'
                            ? 'Cuenta atrás'
                            : itemOnLive.type === 'DICTIONARY'
                              ? 'Diccionario'
                              : 'Otro contenido'}
                </>
              ) : (
                'Ningún elemento en vivo'
              )}{' '}
              {data?.title ? `- ${data.title}` : ''}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Button
              size="icon"
              className="size-8"
              aria-label="Vista de lista"
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              onClick={() => setViewMode('list')}
            >
              <List className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              className="size-8"
              aria-label="Vista de cuadrícula"
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              onClick={() => setViewMode('grid')}
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        {data?.content ? (
          renderContent()
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground">
            <Radio className="size-10 opacity-30" />
            <p className="text-sm">Selecciona un elemento del cronograma para proyectarlo</p>
          </div>
        )}
      </div>
    </div>
  )
}
