import { useState } from 'react'
import { usesNativeLoop, useVideoLoop } from '../hooks/useVideoLoop'

interface BackgroundVideoLiveProps {
  videoUrl: string
  fallbackUrl: string | null
  shouldLoop: boolean
  /** Segundo desde el que arranca cada repetición; la primera pasada empieza en 0. */
  loopStart?: number
  /** Segundo en el que se corta cada pasada; `null` = final del video. */
  loopEnd?: number | null
  onVideoLoaded: () => void
  onVideoError: () => void
  isVideoLoaded: boolean
  hasError: boolean
  /** Ver `backgroundBlurStyle`. */
  blurStyle?: React.CSSProperties
}

/**
 * Fondo de video en `live`. Ni el fallback ni el video se desvanecen por su
 * cuenta: el cross lo hace la capa de tema que los envuelve
 * (`LiveThemeTransitionShell`). Con fades propios anidados la capa entrante
 * tardaba medio segundo en pintar su fondo y, mientras, el cross mostraba el
 * negro del frame.
 *
 * El fallback va debajo a opacidad plena desde el primer frame para que nunca
 * haya un hueco mientras el video carga; el video lo tapa en cuanto esta listo.
 */
export function BackgroundVideoLive({
  videoUrl,
  fallbackUrl,
  shouldLoop,
  loopStart = 0,
  loopEnd = null,
  onVideoLoaded,
  onVideoError,
  isVideoLoaded,
  hasError,
  blurStyle
}: BackgroundVideoLiveProps) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const loopRange = { start: loopStart, end: loopEnd }
  useVideoLoop(video, shouldLoop, loopRange)

  const layerStyle: React.CSSProperties = {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    zIndex: 0,
    ...blurStyle
  }

  return (
    <>
      {/* Imagen de fallback mientras carga el video */}
      {fallbackUrl && (
        <img key={`fallback-${fallbackUrl}`} src={fallbackUrl} alt="" style={layerStyle} />
      )}

      {/* Video */}
      {!hasError && (
        <video
          key={`video-${videoUrl}`}
          ref={setVideo}
          src={videoUrl}
          autoPlay
          loop={shouldLoop && usesNativeLoop(loopRange)}
          muted
          playsInline
          onLoadedData={onVideoLoaded}
          onError={(e) => {
            console.error('Video error:', e.currentTarget.error)
            onVideoError()
          }}
          style={{ ...layerStyle, opacity: isVideoLoaded ? 1 : 0 }}
        />
      )}
    </>
  )
}
