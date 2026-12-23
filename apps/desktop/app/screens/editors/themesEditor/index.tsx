import { Button } from '@/ui/button'
import { Input } from '@/ui/input'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { BookOpen, Image as ImageIcon, Save, Settings, Sparkles, Type } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useRef, useMemo, useCallback, useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/ui/dialog'

import { Api } from '@ecclesia/queries'
import BackgroundSelector from './backgroundSelector'
import AnimationSelector from './animationSelector'
import { PresentationView } from '../../../ui/PresentationView'
import { defaultAnimationSettings, AnimationSettings } from '@/lib/animationSettings'

import { useResizeObserver } from 'usehooks-ts'
import useThemePreview from './useThemePreview'
import ThemeToolbar from './ThemeToolbar'
import {
  EditableBoundsTarget,
  PresentationViewItems,
  TextBoundsValues
} from '../../../ui/PresentationView/types'
import { useParams } from 'react-router'
import { CreateThemeSchema, UpdateThemeSchema } from './schema'
import { z } from 'zod'
import { Switch } from '@/ui/switch'
import BiblePresentationConfiguration from '../biblePresentationConfiguration'
import { useDefaultBiblePresentationSettings } from '@/hooks/useDefaultBiblePresentationSettings'
import { useScreenSize } from '@/contexts/ScreenSizeContext'
import { clampBibleEdgeOffset, shouldDetachDefaultBibleSettings } from './utils/bibleSettings'
import { clampBibleVerseWidthPercent } from '@/ui/PresentationView/utils/verseWidth'

type BackgroundType = 'color' | 'gradient' | 'image' | 'video'

type FormData = z.infer<typeof CreateThemeSchema> & {
  backgroundMedia?: any
  id?: number
  createdAt?: Date
  updatedAt?: Date
}

const NEW_THEME_DEFAULT_VERSE_EDGE = 10

const RIBBON_TABS = [
  { id: 'texto', label: 'Texto', icon: Type },
  { id: 'fondo', label: 'Fondo', icon: ImageIcon },
  { id: 'animacion', label: 'Animación', icon: Sparkles },
  { id: 'biblia', label: 'Biblia', icon: BookOpen }
] as const

type RibbonTab = (typeof RIBBON_TABS)[number]['id']

export default function ThemesEditor() {
  const logBibleDebug = (event: string, payload?: Record<string, unknown>) => {
    console.log(`[ThemeEditor:BibleDebug] ${event}`, payload || {})
  }

  const { id } = useParams()
  const isCreatingTheme = !id
  const previewRef = useRef<HTMLDivElement>(null)
  const { defaultBiblePresentationSettings } = useDefaultBiblePresentationSettings()
  const { height = 0, width = 0 } = useResizeObserver({
    ref: previewRef as React.RefObject<HTMLDivElement>
  })
  const screenSize = useScreenSize(height || 0)

  // El ancho y el alto del box se derivan de la MISMA medición del contenedor
  // (useResizeObserver sobre previewRef). El box conserva el aspect ratio del display
  // y se escala uniformemente para caber dentro del área disponible en ambas dimensiones,
  // de modo que nunca desborda el contenedor y el centrado flexbox es exacto (no depende
  // de cómo el navegador recorta el overflow del lado inicial).
  const fittedScreenSize = useMemo(() => {
    if (width <= 0 || height <= 0) return screenSize
    const scale = Math.min(width / screenSize.width, height / screenSize.height)
    if (!Number.isFinite(scale) || scale >= 1) return screenSize
    return {
      ...screenSize,
      width: Math.max(1, Math.floor(screenSize.width * scale)),
      height: Math.max(1, Math.floor(screenSize.height * scale))
    }
  }, [screenSize, width, height])

  const [selectedPreview, setSelectedPreview] = useState(0)
  const [backgroundType, setBackgroundType] = useState<BackgroundType>('color')
  const [animationKey, setAnimationKey] = useState(0)
  const [themeTransitionPreviewKey, setThemeTransitionPreviewKey] = useState(0)
  const [selectedBoundsTarget, setSelectedBoundsTarget] = useState<EditableBoundsTarget>('text')
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>('texto')
  const selectedBoundsTargetRef = useRef<EditableBoundsTarget>('text')

  const {
    control,
    setValue,
    watch,
    formState: { errors, isSubmitting, isDirty },
    handleSubmit,
    reset
  } = useForm<FormData>({
    defaultValues: {
      name: '',
      background: '',
      backgroundBlur: 0,
      backgroundVideoLoop: true,
      backgroundVideoLoopStart: 0,
      backgroundVideoLoopEnd: null,
      backgroundBlurClearOnHide: false,
      backgroundMediaId: null,
      previewImage: '',
      textStyle: {
        color: '#000000',
        fontSize: 24,
        lineHeight: 1.2,
        letterSpacing: 0,
        fontFamily: 'Arial',
        textAlign: 'center',
        justifyContent: 'center',
        paddingInline: 16,
        paddingBlock: 16,
        translate: '0px 0px'
      },
      animationSettings: JSON.stringify(defaultAnimationSettings),
      transitionSettings: JSON.stringify(defaultAnimationSettings),
      biblePresentationSettings: undefined,
      useDefaultBibleSettings: true,
      biblePresentationSettingsId: null
    },
    mode: 'onChange',
    shouldUnregister: false,
    resolver: zodResolver(id ? UpdateThemeSchema : CreateThemeSchema)
  })

  // Cargar datos del tema si hay un id
  useEffect(() => {
    if (id) {
      const loadTheme = async () => {
        try {
          const theme = await Api.fetch.themes.getThemeById({ body: { id: Number(id) } })
          if (!theme) {
            console.error('Theme not found with id:', id)
            return
          }
          setBackgroundType(
            theme.backgroundMediaId !== null
              ? theme?.backgroundMedia?.type === 'VIDEO'
                ? 'video'
                : 'image'
              : 'color'
          )
          reset({
            ...theme
          })
        } catch (error) {
          console.error('Error loading theme:', error)
        }
      }
      loadTheme()
    }
  }, [id])

  // Observar valores para preview - optimizado por react-hook-form
  const watchedData = watch()
  const { previewData, animationSettings, transitionSettings } = useThemePreview(watchedData)
  const watchedTextStyleRef = useRef<FormData['textStyle']>(watchedData.textStyle)
  const watchedBibleSettingsRef = useRef<FormData['biblePresentationSettings']>(
    watchedData.biblePresentationSettings
  )
  const watchedUseDefaultBibleSettingsRef = useRef<boolean>(watchedData.useDefaultBibleSettings)

  useEffect(() => {
    watchedTextStyleRef.current = watchedData.textStyle
    watchedBibleSettingsRef.current = watchedData.biblePresentationSettings
    watchedUseDefaultBibleSettingsRef.current = watchedData.useDefaultBibleSettings
  }, [
    watchedData.textStyle,
    watchedData.biblePresentationSettings,
    watchedData.useDefaultBibleSettings
  ])

  useEffect(() => {
    selectedBoundsTargetRef.current = selectedBoundsTarget
  }, [selectedBoundsTarget])

  const prevBibleDebugStateRef = useRef<{
    useDefaultBibleSettings?: boolean
    selectedBoundsTarget?: EditableBoundsTarget
    customPositionStyle?: number | null
  }>({})

  useEffect(() => {
    const currentState = {
      useDefaultBibleSettings: watchedData.useDefaultBibleSettings,
      selectedBoundsTarget,
      customPositionStyle: watchedData.biblePresentationSettings?.positionStyle ?? null
    }

    const previousState = prevBibleDebugStateRef.current

    if (
      previousState.useDefaultBibleSettings !== currentState.useDefaultBibleSettings ||
      previousState.selectedBoundsTarget !== currentState.selectedBoundsTarget ||
      previousState.customPositionStyle !== currentState.customPositionStyle
    ) {
      logBibleDebug('state-change', {
        previousState,
        currentState
      })
      prevBibleDebugStateRef.current = currentState
    }
  }, [
    watchedData.useDefaultBibleSettings,
    watchedData.biblePresentationSettings?.positionStyle,
    selectedBoundsTarget
  ])

  // Callbacks memoizados para evitar re-renders
  const handleMediaChange = useCallback(
    (mediaId: number | null, media: any) => {
      setValue('backgroundMediaId', mediaId, { shouldDirty: true })
      setValue('backgroundMedia', media as any, { shouldDirty: true })
      // El rango del bucle pertenece al video anterior
      setValue('backgroundVideoLoopStart', 0, { shouldDirty: true })
      setValue('backgroundVideoLoopEnd', null, { shouldDirty: true })
    },
    [setValue]
  )

  const handleAnimationChange = useCallback(
    (settings: AnimationSettings) => {
      setValue('animationSettings', JSON.stringify(settings), { shouldDirty: true })
      setAnimationKey((prev) => prev + 1)
    },
    [setValue]
  )

  const handlePreviewAnimation = useCallback(() => {
    setAnimationKey((prev) => prev + 1)
  }, [])

  const handleTransitionChange = useCallback(
    (settings: AnimationSettings) => {
      setValue('transitionSettings', JSON.stringify(settings), { shouldDirty: true })
      setThemeTransitionPreviewKey((prev) => prev + 1)
    },
    [setValue]
  )

  const handlePreviewTransition = useCallback(() => {
    setThemeTransitionPreviewKey((prev) => prev + 1)
  }, [])

  const [showCloseDialog, setShowCloseDialog] = useState(false)
  const pendingCloseRef = useRef(false)

  useEffect(() => {
    const unsub = window.electron.ipcRenderer.on('theme-close-requested', () => {
      if (!isDirty) {
        window.windowAPI.confirmThemeClose()
        return
      }
      setShowCloseDialog(true)
    })
    return () => unsub()
  }, [isDirty])

  const handleCloseDiscard = useCallback(() => {
    setShowCloseDialog(false)
    window.windowAPI.confirmThemeClose()
  }, [])

  const handleCloseCancel = useCallback(() => {
    setShowCloseDialog(false)
  }, [])

  const onSave = handleSubmit(async (data) => {
    if (!data.name || data.name.trim() === '') {
      alert('Se requiere un nombre para el tema.')
      return
    }

    const routeThemeId = Number(id)
    const loadedThemeId = Number(watchedData.id)
    const themeId = Number.isFinite(routeThemeId)
      ? routeThemeId
      : Number.isFinite(loadedThemeId)
        ? loadedThemeId
        : NaN
    const isEditing = Number.isFinite(themeId)

    try {
      if (id && !isEditing) {
        throw new Error('No se pudo determinar el ID del tema para guardar los cambios')
      }

      if (isEditing) {
        // Update existing theme
        await Api.fetch.themes.updateTheme({ body: { ...data, id: themeId } as any })
      } else {
        // Create new theme
        await Api.fetch.themes.createTheme({ body: data as any })
      }
      // cerrar ventana
      pendingCloseRef.current = false
      window.windowAPI.confirmThemeClose()
    } catch (error: any) {
      console.error('Error saving theme:', error)
      const errorMessage = error?.message || 'Ocurrió un error desconocido al guardar el tema.'

      // Mostrar mensaje específico si es error de nombre duplicado
      if (errorMessage.includes('Ya existe un tema con el nombre')) {
        alert(errorMessage)
      } else {
        alert('Ocurrió un error al guardar el tema: ' + errorMessage)
      }
    }
  })

  const handleCloseSave = useCallback(async () => {
    pendingCloseRef.current = true
    setShowCloseDialog(false)
    await onSave()
  }, [onSave])

  const handleSwitchBibleSetting = (value: boolean) => {
    logBibleDebug('switch-useDefaultBibleSettings', {
      nextValue: value,
      currentValue: watchedData.useDefaultBibleSettings,
      hasCustomSettings: Boolean(watchedData.biblePresentationSettings)
    })

    setValue('useDefaultBibleSettings', value, { shouldDirty: true })
    if (!watchedData.biblePresentationSettings) {
      const nextPositionStyle =
        defaultBiblePresentationSettings?.positionStyle === null ||
        defaultBiblePresentationSettings?.positionStyle === undefined ||
        (isCreatingTheme && defaultBiblePresentationSettings?.positionStyle === 0)
          ? NEW_THEME_DEFAULT_VERSE_EDGE
          : defaultBiblePresentationSettings.positionStyle

      setValue(
        'biblePresentationSettings',
        {
          ...defaultBiblePresentationSettings,
          positionStyle: nextPositionStyle,
          id: undefined
        } as any,
        { shouldDirty: true }
      )

      logBibleDebug('seed-custom-bible-settings', {
        source: 'handleSwitchBibleSetting',
        seededPositionStyle: nextPositionStyle
      })
    }
  }

  const handleTextBoundsChange = useCallback(
    (next: TextBoundsValues) => {
      setValue('textStyle.paddingInline', next.paddingInline, { shouldDirty: true })
      setValue('textStyle.paddingBlock', next.paddingBlock, { shouldDirty: true })
      setValue('textStyle.translate', `${next.translateX}px ${next.translateY}px`, {
        shouldDirty: true
      })
    },
    [setValue]
  )

  const handleCopyrightPositionChange = useCallback(
    (next: { translateX: number; translateY: number }) => {
      setValue('textStyle.copyrightTranslateX', next.translateX, { shouldDirty: true })
      setValue('textStyle.copyrightTranslateY', next.translateY, { shouldDirty: true })
    },
    [setValue]
  )

  const activeBibleSettings = useMemo(() => {
    const baseSettings = watchedData.useDefaultBibleSettings
      ? defaultBiblePresentationSettings
      : watchedData.biblePresentationSettings

    if (!baseSettings) return baseSettings

    if (
      isCreatingTheme &&
      watchedData.useDefaultBibleSettings &&
      (baseSettings.positionStyle === null || baseSettings.positionStyle === 0)
    ) {
      return {
        ...baseSettings,
        positionStyle: NEW_THEME_DEFAULT_VERSE_EDGE
      }
    }

    return baseSettings
  }, [
    defaultBiblePresentationSettings,
    isCreatingTheme,
    watchedData.useDefaultBibleSettings,
    watchedData.biblePresentationSettings
  ])

  const canSelectVerseBounds = useMemo(() => {
    const item = PreviewsItems[selectedPreview]
    if (!item?.verse) return false
    const position = activeBibleSettings?.position
    return position === 'upScreen' || position === 'downScreen'
  }, [activeBibleSettings?.position, selectedPreview])

  useEffect(() => {
    if (!canSelectVerseBounds && selectedBoundsTarget === 'verse') {
      setSelectedBoundsTarget('text')
    }
  }, [canSelectVerseBounds, selectedBoundsTarget])

  const handleBibleVersePositionChange = useCallback(
    (next: number) => {
      const currentUseDefaultBibleSettings = watchedUseDefaultBibleSettingsRef.current
      const currentBibleSettings = watchedBibleSettingsRef.current

      logBibleDebug('verse-position-change-received', {
        next,
        selectedBoundsTarget,
        useDefaultBibleSettings: currentUseDefaultBibleSettings,
        currentCustomPositionStyle: currentBibleSettings?.positionStyle ?? null
      })

      if (selectedBoundsTarget !== 'verse') {
        logBibleDebug('verse-position-change-ignored-not-verse-target', {
          selectedBoundsTarget
        })
        return
      }

      const bounded = clampBibleEdgeOffset(next)

      if (currentUseDefaultBibleSettings) {
        const sourceSettings = currentBibleSettings || defaultBiblePresentationSettings
        if (!sourceSettings) return

        const startPositionStyle =
          sourceSettings.positionStyle === null || sourceSettings.positionStyle === undefined
            ? NEW_THEME_DEFAULT_VERSE_EDGE
            : sourceSettings.positionStyle

        if (!shouldDetachDefaultBibleSettings(true, startPositionStyle, bounded)) {
          logBibleDebug('verse-position-change-ignored-no-real-change-default', {
            startPositionStyle,
            bounded
          })
          return
        }

        setValue('useDefaultBibleSettings', false, { shouldDirty: true })
        setValue(
          'biblePresentationSettings',
          {
            ...sourceSettings,
            id: undefined,
            positionStyle: bounded
          } as any,
          { shouldDirty: true }
        )

        logBibleDebug('detached-default-bible-settings', {
          from: startPositionStyle,
          to: bounded
        })
        return
      }

      if (!currentBibleSettings) return

      const currentCustomPosition =
        currentBibleSettings.positionStyle === null ||
        currentBibleSettings.positionStyle === undefined
          ? NEW_THEME_DEFAULT_VERSE_EDGE
          : currentBibleSettings.positionStyle

      if (currentCustomPosition === bounded) {
        logBibleDebug('verse-position-change-ignored-no-real-change-custom', {
          currentCustomPosition,
          bounded
        })
        return
      }

      setValue('biblePresentationSettings.positionStyle', bounded, { shouldDirty: true })
      logBibleDebug('updated-custom-position-style', {
        from: currentCustomPosition,
        to: bounded
      })
    },
    [
      defaultBiblePresentationSettings,
      selectedBoundsTarget,
      setValue,
      watchedBibleSettingsRef,
      watchedUseDefaultBibleSettingsRef
    ]
  )

  const handleBibleVerseHorizontalBoundsChange = useCallback(
    (next: { widthPercent: number; translateX: number }) => {
      if (selectedBoundsTargetRef.current !== 'verse') {
        return
      }

      const boundedWidth = clampBibleVerseWidthPercent(next.widthPercent)
      const boundedTranslateX = Math.round(next.translateX)

      const currentTextStyle = watchedTextStyleRef.current || {}
      const currentWidth =
        (currentTextStyle as Record<string, unknown> | undefined)?.verseWidthPercent ?? null
      const currentTranslateX =
        (currentTextStyle as Record<string, unknown> | undefined)?.verseTranslateX ?? 0

      if (currentWidth === boundedWidth && currentTranslateX === boundedTranslateX) {
        return
      }

      pendingVerseHorizontalBoundsRef.current = {
        widthPercent: boundedWidth,
        translateX: boundedTranslateX
      }

      if (verseHorizontalBoundsRafRef.current !== null) {
        return
      }

      verseHorizontalBoundsRafRef.current = window.requestAnimationFrame(() => {
        verseHorizontalBoundsRafRef.current = null
        const pendingBounds = pendingVerseHorizontalBoundsRef.current
        pendingVerseHorizontalBoundsRef.current = null

        if (!pendingBounds) {
          return
        }

        const latestTextStyle = watchedTextStyleRef.current || {}
        const nextTextStyle = {
          ...latestTextStyle,
          verseWidthPercent: pendingBounds.widthPercent,
          verseTranslateX: pendingBounds.translateX
        } as React.CSSProperties

        watchedTextStyleRef.current = nextTextStyle
        setValue('textStyle', nextTextStyle, { shouldDirty: true })
      })
    },
    [setValue, watchedTextStyleRef]
  )

  const pendingVerseHorizontalBoundsRef = useRef<{
    widthPercent: number
    translateX: number
  } | null>(null)
  const verseHorizontalBoundsRafRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (verseHorizontalBoundsRafRef.current !== null) {
        cancelAnimationFrame(verseHorizontalBoundsRafRef.current)
      }
    }
  }, [])
  return (
    <div className="min-h-screen max-h-screen flex flex-col overflow-hidden">
      <div className="flex-shrink-0">
        <title>Editor de temas</title>
        {/* Fila 1: nombre, pestañas de herramientas y acciones */}
        <div className="flex h-11 items-center gap-3 border-b bg-panel-header px-3">
          <div className="flex items-center gap-2">
            <Controller
              name="name"
              control={control}
              render={({ field }) => (
                <Input
                  error={errors.name ? errors.name.message : ''}
                  className="!h-8 w-64 !bg-card"
                  placeholder="Nombre del tema"
                  {...field}
                />
              )}
            />
            <>
              <Button
                onClick={() => window.windowAPI.confirmThemeClose()}
                size="sm"
                variant="outline"
              >
                Cancelar
              </Button>
              <Button onClick={onSave} disabled={isSubmitting || !isDirty} size="sm">
                <Save />
                Guardar
              </Button>
            </>
          </div>
          <div
            role="tablist"
            aria-label="Herramientas del tema"
            className="ml-auto flex items-center gap-1 rounded-lg border bg-card p-0.5"
          >
            {RIBBON_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`ribbon-tab-${tab.id}`}
                aria-selected={ribbonTab === tab.id}
                aria-controls="ribbon-panel"
                onClick={() => setRibbonTab(tab.id)}
                className={cn(
                  'flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                  ribbonTab === tab.id
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <tab.icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Fila 2: herramientas de la pestaña activa */}
        {ribbonTab === 'texto' ? (
          <div id="ribbon-panel" role="tabpanel" aria-labelledby="ribbon-tab-texto">
            <ThemeToolbar
              setValue={setValue}
              watchedData={watchedData}
              selectedBoundsTarget={selectedBoundsTarget}
              canSelectVerseBounds={canSelectVerseBounds}
              setSelectedBoundsTarget={setSelectedBoundsTarget}
            />
          </div>
        ) : (
          <div
            id="ribbon-panel"
            role="tabpanel"
            aria-labelledby={`ribbon-tab-${ribbonTab}`}
            className="flex min-h-[52px] flex-wrap items-center gap-2 border-b bg-panel-header px-3 py-2"
          >
            {ribbonTab === 'fondo' && (
              <BackgroundSelector
                backgroundType={backgroundType}
                value={previewData.background}
                backgroundBlur={watchedData.backgroundBlur ?? 0}
                videoLoop={watchedData.backgroundVideoLoop}
                videoLoopRange={{
                  start: watchedData.backgroundVideoLoopStart,
                  end: watchedData.backgroundVideoLoopEnd
                }}
                blurClearOnHide={watchedData.backgroundBlurClearOnHide ?? false}
                onBlurClearOnHideChange={(value) =>
                  setValue('backgroundBlurClearOnHide', value, { shouldDirty: true })
                }
                onTypeChange={setBackgroundType}
                onValueChange={(v) => setValue('background', v, { shouldDirty: true })}
                onBlurChange={(v) => setValue('backgroundBlur', v, { shouldDirty: true })}
                onVideoLoopChange={(value) =>
                  setValue('backgroundVideoLoop', value, {
                    shouldDirty: true
                  })
                }
                onVideoLoopRangeChange={({ start, end }) => {
                  setValue('backgroundVideoLoopStart', start, { shouldDirty: true })
                  setValue('backgroundVideoLoopEnd', end, { shouldDirty: true })
                }}
                onMediaChange={handleMediaChange}
                selectedMedia={previewData.backgroundMedia}
              />
            )}
            {ribbonTab === 'animacion' && (
              <>
                <AnimationSelector
                  settings={animationSettings}
                  onChange={handleAnimationChange}
                  onPreview={handlePreviewAnimation}
                  label="Animación texto"
                />

                <AnimationSelector
                  settings={transitionSettings}
                  onChange={handleTransitionChange}
                  onPreview={handlePreviewTransition}
                  label="Transición tema"
                />
              </>
            )}
            {ribbonTab === 'biblia' && (
              <div className="flex items-center gap-2 rounded-lg bg-card px-2.5 py-1">
                <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
                  Biblia
                </span>
                <div className="flex h-8 items-center gap-2">
                  <Switch
                    id="useDefaultBibleSettings"
                    checked={watchedData.useDefaultBibleSettings}
                    onCheckedChange={handleSwitchBibleSetting}
                  />
                  <span className="w-[88px] text-xs text-muted-foreground">
                    {watchedData.useDefaultBibleSettings ? 'Por defecto' : 'Personalizado'}
                  </span>
                </div>
                <BiblePresentationConfiguration
                  customTheme={previewData}
                  customBibleSettings={watchedData.biblePresentationSettings ?? undefined}
                  setCustomBibleSettings={(settings) => {
                    logBibleDebug('setCustomBibleSettings-from-dialog', {
                      settings
                    })
                    setValue('biblePresentationSettings', settings, { shouldDirty: true })
                  }}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={watchedData.useDefaultBibleSettings}
                    size="icon"
                    className="size-8"
                    title="Configurar presentación de versículos"
                  >
                    <Settings className="h-4 w-4" />
                  </Button>
                </BiblePresentationConfiguration>
              </div>
            )}
          </div>
        )}
      </div>
      <div
        className="flex-1 min-h-0 bg-muted flex items-center justify-center p-4 overflow-auto"
        ref={previewRef}
      >
        <div
          style={{
            height: fittedScreenSize.height,
            width: fittedScreenSize.width
          }}
        >
          <PresentationView
            key={animationKey}
            theme={previewData}
            items={PreviewsItems}
            live
            currentIndex={selectedPreview}
            themeTransitionKey={themeTransitionPreviewKey}
            showTextBounds
            textBoundsIsSelected={selectedBoundsTarget === 'text'}
            copyrightBoundsIsSelected={selectedBoundsTarget === 'copyright'}
            bibleVerseIsSelected={selectedBoundsTarget === 'verse'}
            onTextBoundsChange={handleTextBoundsChange}
            onBibleVersePositionChange={handleBibleVersePositionChange}
            onBibleVerseHorizontalBoundsChange={handleBibleVerseHorizontalBoundsChange}
            onEditableTargetSelect={setSelectedBoundsTarget}
            onCopyrightPositionChange={handleCopyrightPositionChange}
          />
        </div>
      </div>
      <div className="flex-shrink-0 p-3 bg-muted/50 flex items-center gap-4 justify-center overflow-x-auto">
        {PreviewsItems.map((item, index) => (
          <PresentationView
            onClick={() => setSelectedPreview(index)}
            key={`preview-${item.text?.slice(0, 20)}`}
            theme={previewData}
            items={[item]}
            className="max-w-48"
            selected={selectedPreview === index}
            showTextBounds
            textBoundsIsSelected={selectedBoundsTarget === 'text'}
            bibleVerseIsSelected={selectedBoundsTarget === 'verse'}
          />
        ))}
      </div>

      <Dialog
        open={showCloseDialog}
        onOpenChange={(open) => {
          if (!open) handleCloseCancel()
        }}
      >
        <DialogContent showCloseButton={false} onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Cambios sin guardar</DialogTitle>
            <DialogDescription>
              Tienes cambios sin guardar en este tema. ¿Qué deseas hacer?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button variant="ghost" onClick={handleCloseCancel}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleCloseDiscard}>
              Salir sin guardar
            </Button>
            <Button onClick={handleCloseSave} disabled={isSubmitting}>
              <Save className="h-4 w-4" />
              Guardar y salir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
const PreviewsItems: PresentationViewItems[] = [
  {
    text: `Testing Theme Preview
          <br>Aa Áá Ee Éé Ii Íí Oo Óó Uu Úu
          <br>Çç Ññ Ää Öö Üü ß
          <br>Àà Èè Ìì Òò Ùù`,
    resourceType: 'BIBLE'
  },
  {
    text: 'Porque de tal manera amó Dios al mundo, que ha dado a su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.',
    verse: {
      bookId: 43,
      chapter: 3,
      verse: 16,
      version: 'RVR1960'
    },
    resourceType: 'BIBLE'
  },
  {
    text: 'Alma, bendice al Señor<br/>todo mi ser bendiga su santo nombre',
    resourceType: 'SONG',
    songMeta: {
      title: 'Alma, bendice al Señor',
      author: 'Autor Ejemplo',
      copyright: '2026 Iglesia Ejemplo'
    }
  }
]
