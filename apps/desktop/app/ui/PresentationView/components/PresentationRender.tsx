import { CSSProperties, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { m } from 'framer-motion'
import { getAnimationVariants, AnimationType } from '@/lib/animations'
import { defaultAnimationSettings, AnimationSettings } from '@/lib/animationSettings'
import { BASE_PRESENTATION_HEIGHT, BASE_PRESENTATION_WIDTH } from '@/lib/themeConstants'
import { PresentationLayerItem } from '../types'
import { useMediaServer } from '@/contexts/MediaServerContext'
import { AnimatedText } from './AnimatedText'
import { BibleTextRender } from './BibleTextRender'
import { getBibleVerseText } from '@/lib/bibleVerseSteps'
import { getPresentationSlideKey, resolveSlideVerse } from '@/lib/presentationVerseController'
import { sanitizeHTML } from '@/lib/utils'

type Props = React.ComponentProps<typeof AnimatedText> & {
  presentationVerseBySlideKey?: Record<string, number>
  currentIndex?: number
  theme?: React.ComponentProps<typeof BibleTextRender>['theme']
  smallFontSize?: string
  scaleFactor?: number
  presentationHeight?: number
}

const PRESENTATION_LAYER_BASE_WIDTH = 1280
const PRESENTATION_LAYER_BASE_HEIGHT = 720

const LAYER_CONTAINER_STYLE_KEYS = new Set([
  'left',
  'top',
  'width',
  'height',
  'zIndex',
  'position',
  'inset',
  'transform',
  'display',
  'alignItems',
  'justifyContent'
])

const PLAY_RETRY_INTERVAL_MS = 150
const PLAY_RETRY_WINDOW_MS = 3000
const FIRST_FRAME_REVEAL_TIME = 0.05
// Margen por debajo del cual un `seek` del controlador se considera ruido de
// sincronizacion y no un salto pedido por el operador.
const SEEK_SYNC_TOLERANCE = 0.3

const TYPOGRAPHY_SCALE_Y_KEYS = ['fontSize', 'lineHeight'] as const
const TYPOGRAPHY_SCALE_X_KEYS = ['letterSpacing', 'wordSpacing'] as const

const scalePxValue = (value: unknown, scale: number) => {
  if (typeof value === 'number') return value * scale

  if (typeof value !== 'string') return value

  return value.replace(/(-?\d*\.?\d+)px/g, (_, rawValue) => {
    const parsedValue = Number.parseFloat(rawValue)
    if (!Number.isFinite(parsedValue)) return `${rawValue}px`
    return `${parsedValue * scale}px`
  })
}

const parseInlineStyle = (styleText?: string): CSSProperties => {
  if (!styleText) return {}

  return styleText
    .split(';')
    .map((declaration) => declaration.trim())
    .filter(Boolean)
    .reduce<CSSProperties>((acc, declaration) => {
      const [rawProperty, ...valueParts] = declaration.split(':')
      const property = rawProperty?.trim()
      const value = valueParts.join(':').trim()
      if (!property || !value) return acc

      const cssProperty = property.startsWith('--')
        ? property
        : property.replace(/-([a-z])/g, (_, char) => char.toUpperCase())
      ;(acc as Record<string, string>)[cssProperty] = value
      return acc
    }, {})
}

const renderShapeLayer = (item: PresentationLayerItem, style: CSSProperties) => {
  const fill = String(
    (style as Record<string, unknown>)['--shape-fill'] || 'rgba(59, 130, 246, 0.18)'
  )
  const stroke = String((style as Record<string, unknown>)['--shape-stroke'] || '#2563eb')
  const strokeWidth = Number((style as Record<string, unknown>)['--shape-stroke-width'] || 4)
  const opacity = Number((style as Record<string, unknown>)['--shape-opacity'] || 1)
  const resolvedShapeType = item.shapeType || 'rectangle'

  if (resolvedShapeType === 'arrow') {
    return (
      <div className="w-full h-full pointer-events-none" style={{ opacity }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
          <polygon
            points="0,35 68,35 68,12 100,50 68,88 68,65 0,65"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    )
  }

  if (resolvedShapeType === 'line-arrow') {
    return (
      <div className="w-full h-full pointer-events-none" style={{ opacity }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
          <line
            x1="8"
            y1="50"
            x2="82"
            y2="50"
            stroke={stroke}
            strokeWidth={strokeWidth * 2}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points="68,32 92,50 68,68"
            fill="none"
            stroke={stroke}
            strokeWidth={strokeWidth * 2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    )
  }

  if (resolvedShapeType === 'triangle') {
    return (
      <div className="w-full h-full pointer-events-none" style={{ opacity }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
          <polygon
            points="50,6 96,94 4,94"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    )
  }

  if (resolvedShapeType === 'line') {
    return (
      <div className="w-full h-full pointer-events-none" style={{ opacity }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
          <line
            x1="8"
            y1="50"
            x2="92"
            y2="50"
            stroke={stroke}
            strokeWidth={strokeWidth * 2}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    )
  }

  if (resolvedShapeType === 'cross') {
    return (
      <div className="w-full h-full pointer-events-none" style={{ opacity }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
          <line
            x1="15"
            y1="15"
            x2="85"
            y2="85"
            stroke={stroke}
            strokeWidth={strokeWidth * 1.5}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="85"
            y1="15"
            x2="15"
            y2="85"
            stroke={stroke}
            strokeWidth={strokeWidth * 1.5}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    )
  }

  return (
    <div className="w-full h-full pointer-events-none" style={{ opacity }}>
      <div
        className="w-full h-full"
        style={{
          backgroundColor: fill,
          border: `${strokeWidth}px solid ${stroke}`,
          borderRadius: resolvedShapeType === 'circle' ? '9999px' : '24px'
        }}
      />
    </div>
  )
}

const parseAnimationSettings = (animationSettings?: string): AnimationSettings => {
  if (!animationSettings) return defaultAnimationSettings

  try {
    return {
      ...defaultAnimationSettings,
      ...JSON.parse(animationSettings)
    }
  } catch {
    return defaultAnimationSettings
  }
}

function LiveSyncedLayerVideo({
  src,
  mediaPath,
  fallbackUrl,
  shouldLoop,
  autoPlayOnMount
}: {
  src: string
  mediaPath?: string | null
  fallbackUrl?: string | null
  shouldLoop: boolean
  autoPlayOnMount: boolean
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  // El video se pinta encima del fallback solo cuando ya tiene su primer frame.
  // Antes se usaba la miniatura (400px) como `poster`, y Chromium la mantiene
  // hasta que arranca la reproduccion: si `play()` se retrasaba, la proyeccion
  // se quedaba con una imagen pixelada en lugar del video.
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
  const isVideoLoaded = loadedSrc === src
  // Estado deseado de reproduccion. El controlador emite `play` en el mismo
  // instante en que cambia la diapositiva, antes de que esta ventana haya montado
  // el video nuevo, asi que ese comando se puede perder. Guardar la intencion
  // permite reintentar en cuanto el elemento tenga datos o la ventana recupere foco.
  const shouldBePlayingRef = useRef(autoPlayOnMount)
  const playRetryIntervalRef = useRef<number | null>(null)
  const playRetryDeadlineRef = useRef(0)

  const stopPlayRetry = useCallback(() => {
    if (playRetryIntervalRef.current === null) return

    window.clearInterval(playRetryIntervalRef.current)
    playRetryIntervalRef.current = null
  }, [])

  // Chromium mantiene el `poster` hasta que la reproduccion arranca: un video ya
  // cargado pero nunca reproducido se queda con la miniatura puesta y parece que
  // sigue cargando. Un salto minimo pinta el primer frame real en su lugar.
  const revealFirstFrame = useCallback(() => {
    const video = videoRef.current
    if (!video || video.readyState < 2 || video.currentTime > 0) return

    video.currentTime = FIRST_FRAME_REVEAL_TIME
  }, [])

  // `canplay`/`loadeddata` pueden haber disparado antes de que llegue la orden del
  // controlador, y la ventana de proyeccion rara vez recibe `focus`: si el primer
  // `play()` falla, sin este reintento el video se queda pausado para siempre.
  const schedulePlayRetry = useCallback(() => {
    playRetryDeadlineRef.current = Date.now() + PLAY_RETRY_WINDOW_MS
    if (playRetryIntervalRef.current !== null) return

    playRetryIntervalRef.current = window.setInterval(() => {
      const video = videoRef.current
      if (!video || !shouldBePlayingRef.current || !video.paused) {
        stopPlayRetry()
        return
      }

      if (Date.now() >= playRetryDeadlineRef.current) {
        stopPlayRetry()
        revealFirstFrame()
        return
      }

      video.play().catch(() => {
        // noop: se vuelve a intentar en el siguiente tick
      })
    }, PLAY_RETRY_INTERVAL_MS)
  }, [revealFirstFrame, stopPlayRetry])

  const tryPlay = useCallback(
    (time: number) => {
      const video = videoRef.current
      if (!video) return

      const shouldSyncTimeOnPlay =
        time === 0 && video.currentTime > 0.08 ? false : Math.abs(video.currentTime - time) > 0.25

      if (shouldSyncTimeOnPlay) {
        video.currentTime = time
      }

      video.play().catch(() => {
        // noop: puede fallar temporalmente por foco/autoplay policy o porque el
        // video todavia no tiene datos. El reintento acotado insiste.
      })

      schedulePlayRetry()
    },
    [schedulePlayRetry]
  )

  const ensureDesiredPlayback = useCallback(() => {
    const video = videoRef.current
    if (!video || !shouldBePlayingRef.current) return
    if (!video.paused || video.ended) return

    tryPlay(video.currentTime)
  }, [tryPlay])

  useLayoutEffect(() => {
    const video = videoRef.current
    if (!video || !window.liveMediaAPI?.onMediaState) return

    const unsubscribe = window.liveMediaAPI.onMediaState((state) => {
      // El controlador emite las ordenes en el mismo instante en que cambia la
      // diapositiva: sin filtrar por origen, el `pause` de la saliente apaga el
      // video entrante que acaba de montarse.
      if (state.path && mediaPath && state.path !== mediaPath) return

      if (state.action === 'play') {
        shouldBePlayingRef.current = true
        tryPlay(state.time)
        return
      }

      if (state.action === 'pause') {
        shouldBePlayingRef.current = false
        stopPlayRetry()
        video.currentTime = state.time
        video.pause()
        return
      }

      if (state.action === 'seek') {
        // El controlador manda `seek 0` + `play 0` juntos al entrar en una diapositiva
        // automatica, y ese `seek` suele llegar cuando el video ya arranco solo por
        // `autoPlay`. Escribir `currentTime` aborta la reproduccion en curso y obliga a
        // Chromium a rebuscar en un buffer que todavia se esta llenando: se ve como un
        // tiron o un video que se queda congelado. Solo se obedece si es un salto real.
        if (Math.abs(video.currentTime - state.time) > SEEK_SYNC_TOLERANCE) {
          video.currentTime = state.time
        }
        return
      }

      if (state.action === 'restart') {
        shouldBePlayingRef.current = true
        video.currentTime = 0
        tryPlay(0)
      }
    })

    const handleWindowFocus = () => ensureDesiredPlayback()
    window.addEventListener('focus', handleWindowFocus)

    return () => {
      if (unsubscribe) unsubscribe()
      window.removeEventListener('focus', handleWindowFocus)
    }
  }, [src, mediaPath, tryPlay, ensureDesiredPlayback, stopPlayRetry])

  // Diapositivas marcadas como reproduccion automatica no dependen del comando
  // del controlador: arrancan solas al montar el video.
  useLayoutEffect(() => {
    shouldBePlayingRef.current = autoPlayOnMount
    if (!autoPlayOnMount) {
      stopPlayRetry()
      return
    }

    tryPlay(0)
  }, [autoPlayOnMount, src, tryPlay, stopPlayRetry])

  useLayoutEffect(() => stopPlayRetry, [stopPlayRetry])

  const handlePlay = () => {
    const video = videoRef.current
    // El atributo `autoPlay` puede arrancar el video despues de que el controlador
    // haya pedido pausa (por ejemplo al pausar antes de que terminara de cargar).
    if (video && !shouldBePlayingRef.current) {
      video.pause()
    }
  }

  const handleLoadedData = () => {
    setLoadedSrc(src)
    ensureDesiredPlayback()
  }

  return (
    <div className="relative w-full h-full">
      {fallbackUrl && (
        <img
          src={fallbackUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-contain"
        />
      )}
      <video
        ref={videoRef}
        src={src}
        className="absolute inset-0 w-full h-full object-contain"
        style={{ opacity: isVideoLoaded ? 1 : 0 }}
        autoPlay={autoPlayOnMount}
        loop={shouldLoop}
        muted
        playsInline
        preload="auto"
        onCanPlay={ensureDesiredPlayback}
        onLoadedData={handleLoadedData}
        onPlay={handlePlay}
      />
    </div>
  )
}

function PresentationLayer({
  item,
  theme,
  smallFontSize,
  scaleFactor = 1,
  presentationHeight = BASE_PRESENTATION_HEIGHT,
  baseTextStyle,
  baseVerticalAlign,
  textBoundsScale,
  isPreview = false,
  hideTextInLive = false,
  slideStepController,
  slideVideoLiveBehavior,
  slideVideoLoop = false
}: {
  item: PresentationLayerItem
  theme?: React.ComponentProps<typeof BibleTextRender>['theme']
  smallFontSize?: string
  scaleFactor?: number
  presentationHeight?: number
  baseTextStyle: CSSProperties
  baseVerticalAlign?: 'top' | 'center' | 'bottom'
  textBoundsScale?: {
    x: number
    y: number
  }
  isPreview?: boolean
  hideTextInLive?: boolean
  slideStepController?: ReturnType<typeof resolveSlideVerse>
  slideVideoLiveBehavior?: 'auto' | 'manual'
  slideVideoLoop?: boolean
}) {
  const { buildMediaUrl } = useMediaServer()

  const style = useMemo(
    () => ({
      position: 'absolute',
      inset: 0,
      zIndex: Number(item.layer || 0),
      ...parseInlineStyle(item.customStyle)
    }),
    [item.customStyle, item.layer]
  ) as CSSProperties

  const animationSettings = parseAnimationSettings(item.animationSettings)
  const animationType = (animationSettings.type || 'fade') as AnimationType
  const variants = getAnimationVariants(
    animationType,
    animationSettings.duration,
    animationSettings.delay,
    animationSettings.easing
  )

  const layerVerticalAlign =
    style.alignItems === 'flex-start'
      ? 'top'
      : style.alignItems === 'flex-end'
        ? 'bottom'
        : baseVerticalAlign || 'center'

  const textOnlyStyle = useMemo(() => {
    const layerTextStyle = { ...style } as Record<string, unknown>

    for (const key of LAYER_CONTAINER_STYLE_KEYS) {
      delete layerTextStyle[key]
    }

    const rawScaleY = textBoundsScale?.y ?? 1
    const rawScaleX = textBoundsScale?.x ?? 1

    const scaleY = (rawScaleY * BASE_PRESENTATION_HEIGHT) / PRESENTATION_LAYER_BASE_HEIGHT
    const scaleX = (rawScaleX * BASE_PRESENTATION_WIDTH) / PRESENTATION_LAYER_BASE_WIDTH

    for (const key of TYPOGRAPHY_SCALE_Y_KEYS) {
      if (layerTextStyle[key] !== undefined) {
        layerTextStyle[key] = scalePxValue(layerTextStyle[key], scaleY)
      }
    }

    for (const key of TYPOGRAPHY_SCALE_X_KEYS) {
      if (layerTextStyle[key] !== undefined) {
        layerTextStyle[key] = scalePxValue(layerTextStyle[key], scaleX)
      }
    }

    return {
      ...baseTextStyle,
      ...layerTextStyle
    } as CSSProperties
  }, [baseTextStyle, style, textBoundsScale?.x, textBoundsScale?.y])

  if (item.resourceType === 'MEDIA' && item.media) {
    const mediaUrl = buildMediaUrl(item.media.filePath)
    const mediaThumbnailUrl = item.media.thumbnail ? buildMediaUrl(item.media.thumbnail) : null
    const mediaFallbackUrl = item.media.fallback
      ? buildMediaUrl(item.media.fallback)
      : mediaThumbnailUrl

    if (isPreview) {
      return (
        <div style={style}>
          <div className="w-full h-full flex items-center justify-center">
            {item.media.type === 'VIDEO' ? (
              mediaThumbnailUrl ? (
                <img
                  src={mediaThumbnailUrl}
                  alt={item.media.name}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-full h-full bg-black" />
              )
            ) : (
              <img src={mediaUrl} alt={item.media.name} className="w-full h-full object-contain" />
            )}
          </div>
        </div>
      )
    }

    return (
      <m.div initial="initial" animate="animate" exit="exit" variants={variants} style={style}>
        <div className="w-full h-full flex items-center justify-center">
          {item.media.type === 'VIDEO' ? (
            <LiveSyncedLayerVideo
              src={mediaUrl}
              mediaPath={item.media.filePath}
              fallbackUrl={mediaFallbackUrl}
              shouldLoop={item.videoLoop === true || slideVideoLoop}
              autoPlayOnMount={slideVideoLiveBehavior === 'auto'}
            />
          ) : (
            <img src={mediaUrl} alt={item.media.name} className="w-full h-full object-contain" />
          )}
        </div>
      </m.div>
    )
  }

  if (item.resourceType === 'SHAPE') {
    return (
      <m.div initial="initial" animate="animate" exit="exit" variants={variants} style={style}>
        <div className="relative w-full h-full">
          {renderShapeLayer(item, style)}
          {item.text && !(hideTextInLive && !isPreview) ? (
            <div
              className="absolute inset-0 flex items-center justify-center px-4 text-center break-words overflow-hidden pointer-events-none"
              style={textOnlyStyle}
              dangerouslySetInnerHTML={{ __html: sanitizeHTML(item.text) }}
            />
          ) : null}
        </div>
      </m.div>
    )
  }

  if (item.resourceType === 'BIBLE' && item.verse && theme) {
    if (hideTextInLive && !isPreview) {
      return null
    }

    // Siempre hay chunks (incluso si es 1 solo) - leer del chunk actual
    const chunkIndex = (slideStepController?.current ?? 1) - 1
    const currentChunk = item.chunks?.[chunkIndex]
    const chunkText = currentChunk?.content
    const chunkVerse = currentChunk?.verse
    const resolvedVerse = chunkVerse ?? item.verse.verse
    const resolvedText = chunkText ?? getBibleVerseText(item.text, resolvedVerse) ?? item.text ?? ''

    return (
      <div style={style} className="pointer-events-none">
        <BibleTextRender
          key={`${item.id}-${resolvedVerse}`}
          item={{
            id: item.id,
            text: resolvedText,
            verse: {
              ...item.verse,
              verse: resolvedVerse
            },
            resourceType: item.resourceType
          }}
          animationType={animationType}
          variants={variants}
          textStyle={textOnlyStyle}
          isPreview={isPreview}
          theme={theme}
          smallFontSize={smallFontSize || '18px'}
          textContainerPadding={{ horizontal: 0, vertical: 0 }}
          textContainerOffset={{ x: 0, y: 0 }}
          verticalAlign={layerVerticalAlign}
          scaleFactor={scaleFactor}
          presentationHeight={presentationHeight}
          constrainScreenVerseToSingleLine="auto"
          autoSplitVerseText={!item.chunks}
          forceHideVerseNumberPrefix={(slideStepController?.current ?? 1) > 1}
          showTextBounds={false}
          hideTextInLive={hideTextInLive}
        />
      </div>
    )
  }

  if (hideTextInLive && !isPreview) {
    return null
  }

  // Calcular chunk verse para texto plano (no BIBLE con tema)
  const chunkIndex = (slideStepController?.current ?? 1) - 1
  const currentChunk = item.chunks?.[chunkIndex]
  const chunkVerse = currentChunk?.verse
  const resolvedLayerVerse = chunkVerse ?? item.verse?.verse ?? 1

  return (
    <div style={style} className="pointer-events-none">
      <AnimatedText
        key={`${item.id}-${resolvedLayerVerse}`}
        item={{
          id: item.id,
          text:
            item.resourceType === 'BIBLE' && item.verse
              ? (getBibleVerseText(item.text, resolvedLayerVerse) ?? item.text ?? '')
              : item.text || '',
          verse:
            item.resourceType === 'BIBLE' && item.verse
              ? {
                  ...item.verse,
                  verse: resolvedLayerVerse
                }
              : item.verse,
          resourceType: item.resourceType
        }}
        animationType={animationType}
        variants={variants}
        textStyle={textOnlyStyle}
        isPreview={isPreview}
        textContainerPadding={{ horizontal: 0, vertical: 0 }}
        textContainerOffset={{ x: 0, y: 0 }}
        verticalAlign={layerVerticalAlign}
        showTextBounds={false}
        hideTextInLive={hideTextInLive}
      />
    </div>
  )
}

export default function PresentationRender(props: Props) {
  const {
    item,
    isPreview = false,
    textStyle,
    verticalAlign,
    textBoundsScale,
    presentationVerseBySlideKey,
    currentIndex = 0,
    theme,
    smallFontSize,
    scaleFactor = 1,
    presentationHeight = BASE_PRESENTATION_HEIGHT
  } = props

  const slideStepController = resolveSlideVerse(item, currentIndex, presentationVerseBySlideKey)

  const getLegacyResolvedVerse = () => {
    if (!item.verse) return undefined

    const start = item.verse.verse
    const end = item.verse.verseEnd

    if (end === undefined || end <= start) {
      return start
    }

    const slideKey = getPresentationSlideKey(item, currentIndex)
    const active = presentationVerseBySlideKey?.[slideKey]

    if (active === undefined) {
      return start
    }

    return Math.max(start, Math.min(end, active))
  }

  if (!item.presentationItems || item.presentationItems.length === 0) {
    if (item.verse && theme) {
      // Siempre hay chunks (incluso si es 1 solo) - leer del chunk actual
      const chunkIndex = (slideStepController?.current ?? 1) - 1
      const currentChunk = item.chunks?.[chunkIndex]
      const chunkText = currentChunk?.content
      const chunkVerse = currentChunk?.verse
      const resolvedVerse = chunkVerse ?? getLegacyResolvedVerse() ?? item.verse.verse
      const resolvedText =
        chunkText ?? getBibleVerseText(item.text, resolvedVerse) ?? item.text ?? ''

      return (
        <BibleTextRender
          item={{
            ...item,
            text: resolvedText,
            verse: {
              ...item.verse,
              verse: resolvedVerse
            }
          }}
          animationType={props.animationType}
          variants={props.variants}
          textStyle={textStyle}
          isPreview={isPreview}
          theme={theme}
          smallFontSize={smallFontSize || '18px'}
          textContainerPadding={props.textContainerPadding}
          textContainerOffset={props.textContainerOffset}
          verticalAlign={verticalAlign}
          scaleFactor={scaleFactor}
          presentationHeight={presentationHeight}
          showTextBounds={false}
          hideTextInLive={props.hideTextInLive}
          constrainScreenVerseToSingleLine="auto"
          autoSplitVerseText={!item.chunks}
          forceHideVerseNumberPrefix={(slideStepController?.current ?? 1) > 1}
        />
      )
    }

    return <AnimatedText {...props} />
  }

  return (
    <>
      {item.presentationItems.map((layerItem) => (
        <PresentationLayer
          key={layerItem.id}
          item={layerItem}
          slideStepController={slideStepController}
          slideVideoLiveBehavior={item.videoLiveBehavior}
          slideVideoLoop={item.videoLoop === true}
          theme={theme}
          smallFontSize={smallFontSize}
          scaleFactor={scaleFactor}
          presentationHeight={presentationHeight}
          isPreview={isPreview}
          baseTextStyle={textStyle}
          baseVerticalAlign={verticalAlign}
          textBoundsScale={textBoundsScale}
          hideTextInLive={props.hideTextInLive}
        />
      ))}
    </>
  )
}
