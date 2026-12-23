import React, { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { Button } from '@/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/ui/dialog'
import { Input } from '@/ui/input'
import {
  usesNativeLoop,
  useVideoLoop,
  type VideoLoopRange
} from '@/ui/PresentationView/hooks/useVideoLoop'

const MIN_LOOP_SECONDS = 0.1
const STRIP_FRAMES = 10
const STRIP_WIDTH = 1200
const STRIP_HEIGHT = 112

type Target = 'start' | 'end' | 'playhead'

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)
const roundToMs = (seconds: number) => Math.round(seconds * 1000) / 1000

export const formatLoopTime = (seconds: number) => {
  const ms = Math.round(seconds * 1000)
  const pad = (value: number, length: number) => String(value).padStart(length, '0')
  return `${Math.floor(ms / 60000)}:${pad(Math.floor(ms / 1000) % 60, 2)}.${pad(ms % 1000, 3)}`
}

/** Pinta fotogramas repartidos por el video, con un `<video>` aparte para no mover la vista previa. */
function FrameStrip({ videoUrl }: { videoUrl: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d')
    if (!context) return

    const video = document.createElement('video')
    video.muted = true
    video.preload = 'auto'
    let index = 0
    const seekNext = () => {
      video.currentTime = ((index + 0.5) / STRIP_FRAMES) * video.duration
    }
    video.onloadeddata = () => {
      if (Number.isFinite(video.duration)) seekNext()
    }
    video.onseeked = () => {
      const width = STRIP_WIDTH / STRIP_FRAMES
      const scale = Math.max(width / video.videoWidth, STRIP_HEIGHT / video.videoHeight)
      const cropWidth = width / scale
      const cropHeight = STRIP_HEIGHT / scale
      context.drawImage(
        video,
        (video.videoWidth - cropWidth) / 2,
        (video.videoHeight - cropHeight) / 2,
        cropWidth,
        cropHeight,
        index * width,
        0,
        width,
        STRIP_HEIGHT
      )
      index += 1
      if (index < STRIP_FRAMES) seekNext()
    }
    video.src = videoUrl

    return () => {
      video.onloadeddata = null
      video.onseeked = null
      video.removeAttribute('src')
      video.load()
    }
  }, [videoUrl])

  return (
    <canvas
      ref={canvasRef}
      width={STRIP_WIDTH}
      height={STRIP_HEIGHT}
      className="block h-full w-full bg-muted"
      aria-hidden
    />
  )
}

function TimeInput({
  label,
  value,
  disabled,
  onCommit
}: {
  label: string
  value: number
  disabled: boolean
  /** Devuelve el valor ya ajustado a los límites. */
  onCommit: (value: number) => number
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      {label}
      <Input
        // Sin controlar: ajustar a los límites en cada tecla impediría escribir "12" pasando por "1"
        key={value}
        type="number"
        aria-label={`${label} en segundos`}
        step={0.001}
        min={0}
        defaultValue={value.toFixed(3)}
        disabled={disabled}
        onBlur={(e) => {
          const typed = e.target.valueAsNumber
          const next = Number.isFinite(typed) && typed !== value ? onCommit(typed) : value
          e.target.value = next.toFixed(3)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        containerClassName="w-24"
        className="h-8 px-2 tabular-nums md:text-xs"
      />
      s
    </label>
  )
}

interface VideoLoopEditorProps {
  videoUrl: string
  range: VideoLoopRange
  onApply: (range: VideoLoopRange) => void
  onCancel: () => void
}

function VideoLoopEditor({ videoUrl, range, onApply, onCancel }: VideoLoopEditorProps) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [hasError, setHasError] = useState(false)
  const [start, setStart] = useState(range.start)
  const [end, setEnd] = useState<number | null>(range.end)
  const trackRef = useRef<HTMLDivElement>(null)
  const grabOffsetRef = useRef(0)

  const isReady = duration > 0
  const endTime = end ?? duration
  const loopRange = { start, end }
  useVideoLoop(video, true, loopRange)

  useEffect(() => {
    if (!video || !isPlaying) return
    let frame = 0
    const tick = () => {
      setCurrentTime(video.currentTime)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [video, isPlaying])

  const handleLoadedMetadata = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const total = e.currentTarget.duration
    if (!Number.isFinite(total) || total <= 0) {
      setHasError(true)
      return
    }
    setDuration(total)
    // Un rango guardado puede no caber si el archivo cambió
    const safeEnd = range.end !== null && range.end < total ? range.end : null
    setEnd(safeEnd)
    setStart(clamp(range.start, 0, Math.max(0, (safeEnd ?? total) - MIN_LOOP_SECONDS)))
  }

  const seek = (time: number) => {
    if (!video) return
    video.pause()
    video.currentTime = time
    setCurrentTime(time)
  }

  const valueOf = (target: Target) =>
    target === 'start' ? start : target === 'end' ? endTime : currentTime

  const moveTo = (target: Target, time: number) => {
    let next: number
    if (target === 'start') {
      next = roundToMs(clamp(time, 0, Math.max(0, endTime - MIN_LOOP_SECONDS)))
      setStart(next)
    } else if (target === 'end') {
      next = roundToMs(clamp(time, Math.min(duration, start + MIN_LOOP_SECONDS), duration))
      setEnd(next >= roundToMs(duration) ? null : next)
    } else {
      next = clamp(time, 0, duration)
    }
    seek(next)
    return next
  }

  const timeAt = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect()
    return ((clientX - rect.left) / rect.width) * duration
  }

  const dragProps = (target: Target, jumpToPointer = false) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (!isReady || e.button !== 0) return
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      const time = timeAt(e.clientX)
      grabOffsetRef.current = jumpToPointer ? 0 : valueOf(target) - time
      if (jumpToPointer) moveTo(target, time)
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      moveTo(target, timeAt(e.clientX) + grabOffsetRef.current)
    }
  })

  const sliderProps = (target: Target, label: string) => ({
    role: 'slider',
    tabIndex: isReady ? 0 : -1,
    'aria-label': label,
    'aria-valuemin': 0,
    'aria-valuemax': duration,
    'aria-valuenow': valueOf(target),
    'aria-valuetext': formatLoopTime(valueOf(target)),
    onKeyDown: (e: React.KeyboardEvent) => {
      const direction = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!direction || !isReady) return
      e.preventDefault()
      moveTo(target, valueOf(target) + direction * (e.shiftKey ? 1 : 0.01))
    },
    ...dragProps(target)
  })

  const togglePlay = () => {
    if (!video) return
    if (video.paused) video.play().catch(() => setHasError(true))
    else video.pause()
  }

  const percent = (time: number) => (isReady ? `${(time / duration) * 100}%` : '0%')
  const endPercent = isReady ? percent(endTime) : '100%'

  return (
    <>
      <video
        ref={setVideo}
        src={videoUrl}
        muted
        playsInline
        preload="auto"
        loop={usesNativeLoop(loopRange)}
        onLoadedMetadata={handleLoadedMetadata}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={() => setHasError(true)}
        onClick={togglePlay}
        className="aspect-video max-h-[50vh] w-full rounded-lg bg-black object-contain"
      />

      {hasError && (
        <p role="alert" className="text-xs text-destructive">
          No se pudo reproducir el video o leer su duración.
        </p>
      )}

      {/* El margen lateral deja sitio a las asas, que quedan por fuera del rango */}
      <div className="px-6 pt-5 select-none">
        <div
          ref={trackRef}
          className="relative h-14 cursor-pointer touch-none"
          {...dragProps('playhead', true)}
        >
          <FrameStrip videoUrl={videoUrl} />
          <div
            className="pointer-events-none absolute inset-y-0 left-0 bg-black/60"
            style={{ width: percent(start) }}
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 bg-black/60"
            style={{ left: endPercent }}
          />
          <div
            className="pointer-events-none absolute inset-y-0 border-y-2 border-primary"
            style={{ left: percent(start), right: `calc(100% - ${endPercent})` }}
          />

          <div
            {...sliderProps('start', 'Inicio del bucle')}
            className="group absolute inset-y-0 flex w-6 -translate-x-full cursor-ew-resize touch-none justify-end outline-none"
            style={{ left: percent(start) }}
          >
            <span className="flex h-full w-3 items-center justify-center rounded-l-md bg-primary group-focus-visible:ring-2 group-focus-visible:ring-ring">
              <span className="h-5 w-0.5 rounded-full bg-primary-foreground" />
            </span>
          </div>
          <div
            {...sliderProps('end', 'Fin del bucle')}
            className="group absolute inset-y-0 flex w-6 cursor-ew-resize touch-none outline-none"
            style={{ left: endPercent }}
          >
            <span className="flex h-full w-3 items-center justify-center rounded-r-md bg-primary group-focus-visible:ring-2 group-focus-visible:ring-ring">
              <span className="h-5 w-0.5 rounded-full bg-primary-foreground" />
            </span>
          </div>

          {/* La cabeza sobresale por arriba para poder agarrarla aunque coincida con un asa */}
          <div
            className="pointer-events-none absolute -top-2 bottom-0 w-0.5 -translate-x-1/2 bg-white ring-1 ring-black/50"
            style={{ left: percent(currentTime) }}
          />
          <div
            {...sliderProps('playhead', 'Posición del video')}
            className="group absolute -top-6 flex h-6 w-10 -translate-x-1/2 cursor-ew-resize touch-none items-end justify-center pb-1 outline-none"
            style={{ left: percent(currentTime) }}
          >
            <span className="size-3.5 rounded-full bg-foreground group-focus-visible:ring-2 group-focus-visible:ring-ring" />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={!isReady}
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pausar' : 'Reproducir bucle'}
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </Button>
        <span className="text-xs tabular-nums text-muted-foreground">
          {formatLoopTime(currentTime)} / {formatLoopTime(duration)}
        </span>
        <div className="ml-auto flex items-center gap-4">
          <TimeInput
            label="Inicio"
            value={start}
            disabled={!isReady}
            onCommit={(value) => moveTo('start', value)}
          />
          <TimeInput
            label="Fin"
            value={roundToMs(endTime)}
            disabled={!isReady}
            onCommit={(value) => moveTo('end', value)}
          />
        </div>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          className="sm:mr-auto"
          onClick={() => {
            setStart(0)
            setEnd(null)
          }}
        >
          Video completo
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="button" disabled={!isReady} onClick={() => onApply(loopRange)}>
          Aplicar
        </Button>
      </DialogFooter>
    </>
  )
}

interface VideoLoopDialogProps extends Omit<VideoLoopEditorProps, 'onCancel'> {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function VideoLoopDialog({ open, onOpenChange, onApply, ...props }: VideoLoopDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Bucle del video</DialogTitle>
          <DialogDescription>
            En vivo, el video empieza en 0; al llegar al fin, vuelve al inicio del bucle.
          </DialogDescription>
        </DialogHeader>
        <VideoLoopEditor
          {...props}
          onCancel={() => onOpenChange(false)}
          onApply={(range) => {
            onApply(range)
            onOpenChange(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
