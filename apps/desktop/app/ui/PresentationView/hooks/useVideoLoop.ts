import { useEffect } from 'react'

export interface VideoLoopRange {
  /** Segundo desde el que arranca cada repetición; la primera pasada empieza en 0. */
  start: number
  /** Segundo en el que se corta cada pasada; `null` = final del video. */
  end: number | null
}

/** El `loop` nativo solo sirve para el video completo: nunca dispara `ended` y vuelve a 0. */
export const usesNativeLoop = ({ start, end }: VideoLoopRange) => start <= 0 && end === null

export function useVideoLoop(
  video: HTMLVideoElement | null,
  enabled: boolean,
  { start, end }: VideoLoopRange
) {
  useEffect(() => {
    if (!video || !enabled || usesNativeLoop({ start, end })) return

    const restart = () => {
      const limit = Math.min(end ?? Infinity, video.duration)
      video.currentTime = start < limit ? start : 0
      // play() se rechaza si el video se desmonta a mitad del salto
      video.play().catch(() => {})
    }
    video.addEventListener('ended', restart)

    // `timeupdate` llega cada ~250 ms; por frame el corte es exacto
    let frame = 0
    const tick = () => {
      if (end !== null && !video.paused && !video.seeking && video.currentTime >= end) restart()
      frame = requestAnimationFrame(tick)
    }
    if (end !== null) frame = requestAnimationFrame(tick)

    return () => {
      video.removeEventListener('ended', restart)
      cancelAnimationFrame(frame)
    }
  }, [video, enabled, start, end])
}
