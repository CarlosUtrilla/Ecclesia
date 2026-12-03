import { RefObject, SyntheticEvent, useEffect, useRef, useState } from 'react'
import useRemoteVideoSync from '../useRemoteVideoSync'

type LiveMediaAction = 'play' | 'pause' | 'seek' | 'restart'

const PROGRESS_TICK_MS = 200

type SendLiveMediaState = (payload: {
  action: LiveMediaAction
  time: number
  path?: string
}) => void

type Props = {
  controllerVideoRef: RefObject<HTMLVideoElement | null>
  sendLiveMediaState: SendLiveMediaState
  activeSlideHasVideo: boolean
  activeSlideVideoBehavior: 'auto' | 'manual'
  activeVideoDurationHint: number
  activeVideoUrl: string | null
  activeVideoPath: string | null
  activeSlideVideoLoop: boolean
  liveScreensReady: boolean
  slideIndex: number
}

export default function usePresentationVideoController({
  controllerVideoRef,
  sendLiveMediaState,
  activeSlideHasVideo,
  activeSlideVideoBehavior,
  activeVideoDurationHint,
  activeVideoUrl,
  activeVideoPath,
  activeSlideVideoLoop,
  liveScreensReady,
  slideIndex
}: Props) {
  const sendLiveMediaStateRef = useRef(sendLiveMediaState)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)

  useEffect(() => {
    sendLiveMediaStateRef.current = sendLiveMediaState
  }, [sendLiveMediaState])

  useEffect(() => {
    setIsPlaying(false)
    setCurrentTime(0)
    setDuration(activeVideoDurationHint)

    if (!liveScreensReady) return

    let retryTimeouts: number[] = []

    const queueSyncPlay = () => {
      // Solo forzamos el seek inicial una vez para no reiniciar el video en cada reintento.
      sendLiveMediaStateRef.current({ action: 'seek', time: 0, path: activeVideoPath ?? undefined })
      sendLiveMediaStateRef.current({ action: 'play', time: 0, path: activeVideoPath ?? undefined })

      const syncDelays = [180, 420]
      retryTimeouts = syncDelays.map((delayMs) =>
        window.setTimeout(() => {
          sendLiveMediaStateRef.current({ action: 'play', time: 0, path: activeVideoPath ?? undefined })
        }, delayMs)
      )
    }

    if (activeSlideHasVideo) {
      if (activeSlideVideoBehavior === 'auto') {
        setIsPlaying(true)
        // Reintentos cortos para cubrir desmontaje/montaje al cambiar de slide.
        queueSyncPlay()
      } else {
        sendLiveMediaStateRef.current({ action: 'seek', time: 0, path: activeVideoPath ?? undefined })
        sendLiveMediaStateRef.current({ action: 'pause', time: 0, path: activeVideoPath ?? undefined })
      }
    }

    return () => {
      retryTimeouts.forEach((timeoutId) => window.clearTimeout(timeoutId))
    }
  }, [
    activeSlideHasVideo,
    activeSlideVideoBehavior,
    activeVideoPath,
    controllerVideoRef,
    liveScreensReady,
    slideIndex
  ])

  useEffect(() => {
    if (!activeVideoUrl || duration > 0) return

    let attempts = 0
    const maxAttempts = 20
    const pollInterval = window.setInterval(() => {
      const nextDuration = Number(controllerVideoRef.current?.duration || 0)
      if (Number.isFinite(nextDuration) && nextDuration > 0) {
        setDuration(nextDuration)
        window.clearInterval(pollInterval)
        return
      }

      attempts += 1
      if (attempts >= maxAttempts) {
        window.clearInterval(pollInterval)
      }
    }, 150)

    return () => window.clearInterval(pollInterval)
  }, [activeVideoUrl, controllerVideoRef, duration])

  // El progreso se lleva con un reloj propio en vez de reproducir el <video> oculto del
  // controlador. Ese elemento mide 1x1 px, pero Chromium lo decodifica a resolucion
  // completa igual: con un video pesado la ventana del operador y la de proyeccion
  // decodificaban el mismo archivo a la vez y la proyeccion perdia frames (el video "se
  // trababa"). Ahora el elemento solo sirve para leer la duracion (`preload="metadata"`).
  useEffect(() => {
    if (!isPlaying || !activeSlideHasVideo) return

    let lastTick = performance.now()
    const intervalId = window.setInterval(() => {
      const now = performance.now()
      const elapsedSeconds = (now - lastTick) / 1000
      lastTick = now

      setCurrentTime((previous) => {
        const next = previous + elapsedSeconds
        if (duration <= 0 || next < duration) return next
        return activeSlideVideoLoop ? next % duration : duration
      })
    }, PROGRESS_TICK_MS)

    return () => window.clearInterval(intervalId)
  }, [activeSlideHasVideo, activeSlideVideoLoop, duration, isPlaying])

  useEffect(() => {
    if (activeSlideVideoLoop || duration <= 0) return
    if (currentTime < duration) return

    setIsPlaying(false)
  }, [activeSlideVideoLoop, currentTime, duration])

  const handlePlay = () => {
    setIsPlaying(true)
    sendLiveMediaStateRef.current({ action: 'play', time: currentTime, path: activeVideoPath ?? undefined })
  }

  const handlePause = () => {
    setIsPlaying(false)
    sendLiveMediaStateRef.current({ action: 'pause', time: currentTime, path: activeVideoPath ?? undefined })
  }

  const handleRestart = () => {
    setIsPlaying(true)
    setCurrentTime(0)
    sendLiveMediaStateRef.current({ action: 'restart', time: 0, path: activeVideoPath ?? undefined })
  }

  const handleSeek = (time: number) => {
    const nextTime = Math.max(0, Math.min(time, duration || time))
    setCurrentTime(nextTime)
    sendLiveMediaStateRef.current({ action: 'seek', time: nextTime, path: activeVideoPath ?? undefined })
  }

  const handleVolumeChange = (nextVolume: number) => {
    setVolume(nextVolume)
  }

  const handleHiddenVideoLoadedMetadata = (event: SyntheticEvent<HTMLVideoElement>) => {
    const nextDuration = event.currentTarget.duration
    setDuration(Number.isFinite(nextDuration) ? nextDuration : 0)
  }

  const handleHiddenVideoDurationChange = (event: SyntheticEvent<HTMLVideoElement>) => {
    const nextDuration = event.currentTarget.duration
    if (Number.isFinite(nextDuration) && nextDuration > 0) {
      setDuration(nextDuration)
    }
  }

  const { state: playback, handlers: playbackHandlers } = useRemoteVideoSync({
    path: activeSlideHasVideo ? activeVideoPath : null,
    videoRef: controllerVideoRef,
    state: { isPlaying, currentTime, duration, volume },
    handlers: {
      play: handlePlay,
      pause: handlePause,
      restart: handleRestart,
      seek: handleSeek,
      volumeChange: handleVolumeChange
    }
  })

  return {
    isPlaying: playback.isPlaying,
    currentTime: playback.currentTime,
    duration: playback.duration,
    volume: playback.volume,
    handlePlay: playbackHandlers.play,
    handlePause: playbackHandlers.pause,
    handleRestart: playbackHandlers.restart,
    handleSeek: playbackHandlers.seek,
    handleVolumeChange: playbackHandlers.volumeChange,
    handleHiddenVideoLoadedMetadata,
    handleHiddenVideoDurationChange
  }
}
