import React, { useState } from 'react'
import { Button } from '@/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/ui/dropdown-menu'
import { ChevronDown, Palette, Image as ImageIcon, Video, Scissors, Sparkles } from 'lucide-react'
import { MediaPicker, Media, MediaType } from '@/screens/panels/library/media/exports'
import { ColorPicker } from '@/ui/colorPicker'
import { useMediaServer } from '@/contexts/MediaServerContext'
import { Switch } from '@/ui/switch'
import { Slider } from '@/ui/slider'
import { usesNativeLoop, type VideoLoopRange } from '@/ui/PresentationView/hooks/useVideoLoop'
import { formatLoopTime, VideoLoopDialog } from './videoLoopDialog'

type BackgroundType = 'color' | 'gradient' | 'image' | 'video'

interface BackgroundSelectorProps {
  backgroundType: BackgroundType
  value: string
  backgroundBlur?: number
  videoLoop?: boolean
  videoLoopRange?: VideoLoopRange
  blurClearOnHide?: boolean
  onBlurClearOnHideChange?: (value: boolean) => void
  onTypeChange: (type: BackgroundType) => void
  onValueChange: (value: string) => void
  onBlurChange?: (value: number) => void
  onVideoLoopChange?: (value: boolean) => void
  onVideoLoopRangeChange?: (range: VideoLoopRange) => void
  onMediaChange?: (mediaId: number | null, media: Media | null) => void
  selectedMedia?: Media | null
}

const backgroundTypeLabels: Record<BackgroundType, string> = {
  color: 'Color Sólido',
  gradient: 'Degradado',
  image: 'Imagen',
  video: 'Video'
}

const backgroundTypeIcons: Record<BackgroundType, React.ReactNode> = {
  color: <Palette className="h-4 w-4" />,
  gradient: <Sparkles className="h-4 w-4" />,
  image: <ImageIcon className="h-4 w-4" />,
  video: <Video className="h-4 w-4" />
}

export default function BackgroundSelector({
  backgroundType,
  value,
  backgroundBlur = 0,
  videoLoop = true,
  videoLoopRange = { start: 0, end: null },
  blurClearOnHide = false,
  onBlurClearOnHideChange,
  onTypeChange,
  onValueChange,
  onBlurChange,
  onVideoLoopChange,
  onVideoLoopRangeChange,
  onMediaChange,
  selectedMedia
}: BackgroundSelectorProps) {
  const { buildMediaUrl } = useMediaServer()
  const [isPickerOpen, setIsPickerOpen] = useState(false)
  const [isLoopDialogOpen, setIsLoopDialogOpen] = useState(false)
  const [pickerType, setPickerType] = useState<MediaType | undefined>(undefined)

  const handleSelectMedia = async (media: Media) => {
    // Marcar que el background es un medio
    onValueChange('media')
    // Pasar el ID del medio y el objeto completo al parent
    onMediaChange?.(media.id, media)
  }

  return (
    <div className="flex items-center gap-2 rounded-lg bg-card px-2.5 py-1">
      <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">Fondo</span>
      <div className="flex items-center gap-1.5">
        {/* Background Type Selector */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline" className="h-8 gap-2 bg-card">
              {backgroundTypeIcons[backgroundType]}
              <span className="text-xs">{backgroundTypeLabels[backgroundType]}</span>
              <ChevronDown className="h-3 w-3 opacity-50" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={() => onTypeChange('color')} className="gap-2">
              <Palette className="h-4 w-4" />
              Color Sólido
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onTypeChange('image')} className="gap-2">
              <ImageIcon className="h-4 w-4" />
              Imagen
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onTypeChange('video')} className="gap-2">
              <Video className="h-4 w-4" />
              Video
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Background Input based on type */}
        {backgroundType === 'color' && (
          <ColorPicker value={value || '#ffffff'} onChange={onValueChange} />
        )}

        {backgroundType === 'image' && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPickerType('IMAGE')
                setIsPickerOpen(true)
              }}
              className="h-8"
            >
              {value === 'media' && selectedMedia ? 'Cambiar imagen' : 'Seleccionar imagen'}
            </Button>
            {value === 'media' && selectedMedia && (
              <>
                <div className="h-8 w-8 rounded border overflow-hidden flex items-center justify-center bg-muted">
                  {selectedMedia.thumbnail ? (
                    <img
                      src={buildMediaUrl(selectedMedia.thumbnail)}
                      alt="Preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    onValueChange('')
                    onMediaChange?.(null, null)
                  }}
                  className="h-8"
                >
                  Limpiar
                </Button>
              </>
            )}
          </div>
        )}

        {backgroundType === 'video' && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPickerType('VIDEO')
                setIsPickerOpen(true)
              }}
              className="h-8"
            >
              {value === 'media' && selectedMedia ? 'Cambiar video' : 'Seleccionar video'}
            </Button>
            {value === 'media' && selectedMedia && (
              <>
                <div className="h-8 w-8 rounded border overflow-hidden flex items-center justify-center bg-muted">
                  {selectedMedia.thumbnail ? (
                    <img
                      src={buildMediaUrl(selectedMedia.thumbnail)}
                      alt="Video preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Video className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    onValueChange('')
                    onMediaChange?.(null, null)
                  }}
                  className="h-8"
                >
                  Limpiar
                </Button>
              </>
            )}

            {value === 'media' && selectedMedia && (
              <div className="flex items-center gap-2 border rounded-md px-2 h-8">
                <span className="text-xs text-muted-foreground whitespace-nowrap">Repetir</span>
                <Switch
                  checked={videoLoop}
                  onCheckedChange={(checked) => onVideoLoopChange?.(checked)}
                  aria-label="Repetir video de fondo"
                />
                {videoLoop && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 gap-1.5 px-1.5 text-xs tabular-nums"
                    onClick={() => setIsLoopDialogOpen(true)}
                    aria-label="Editar bucle del video"
                  >
                    <Scissors className="h-3.5 w-3.5" />
                    {usesNativeLoop(videoLoopRange)
                      ? 'Editar bucle'
                      : `${formatLoopTime(videoLoopRange.start)} – ${
                          videoLoopRange.end === null ? 'fin' : formatLoopTime(videoLoopRange.end)
                        }`}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {(backgroundType === 'image' || backgroundType === 'video') && (
          <div className="flex items-center gap-2 border rounded-md px-2 h-8 min-w-[150px]">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Blur</span>
            <Slider
              value={[backgroundBlur]}
              min={0}
              max={24}
              step={1}
              onValueChange={([value]) => onBlurChange?.(value)}
              className="w-20"
              aria-label="Desenfoque del fondo"
            />
            <span className="text-xs tabular-nums text-muted-foreground w-5 text-right">
              {backgroundBlur}
            </span>
            <span className="h-4 w-px bg-border" aria-hidden />
            <span
              className="text-xs text-muted-foreground whitespace-nowrap"
              title="En pantalla en vivo, el fondo se muestra nítido con un fundido suave mientras el texto está oculto, y vuelve a desenfocarse al mostrarlo"
            >
              Quitar al ocultar texto
            </span>
            <Switch
              checked={blurClearOnHide}
              disabled={backgroundBlur === 0}
              onCheckedChange={(checked) => onBlurClearOnHideChange?.(checked)}
              aria-label="Quitar el blur del fondo al ocultar el texto"
            />
          </div>
        )}
      </div>

      {backgroundType === 'video' && selectedMedia && (
        <VideoLoopDialog
          open={isLoopDialogOpen}
          onOpenChange={setIsLoopDialogOpen}
          videoUrl={buildMediaUrl(selectedMedia.filePath)}
          range={videoLoopRange}
          onApply={(range) => onVideoLoopRangeChange?.(range)}
        />
      )}

      <MediaPicker
        open={isPickerOpen}
        onOpenChange={setIsPickerOpen}
        onSelect={handleSelectMedia}
        filterType={pickerType}
        title={pickerType === 'IMAGE' ? 'Seleccionar imagen' : 'Seleccionar video'}
      />
    </div>
  )
}
