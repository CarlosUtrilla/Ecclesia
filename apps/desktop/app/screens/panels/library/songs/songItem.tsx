import { useSchedule } from '@/contexts/ScheduleContext'
import { useLive } from '@/contexts/ScheduleContext/utils/liveContext'
import { cn, generateUniqueId } from '@/lib/utils'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/ui/context-menu'
import { SongResponseDTO } from '@ecclesia/api/src/controllers/songs/songs.dto'
import { CalendarPlus, Edit2, Music, Radio, Trash2 } from 'lucide-react'
import { useDraggable } from '@dnd-kit/core'
import { Tooltip } from '@/ui/tooltip'

type Props = {
  song: SongResponseDTO
  selectedSong: number | null
  setSelectedSong: (song: number | null) => void
  handleDeleteSong: (songId: number) => void
}

export default function SongItem({ song, selectedSong, setSelectedSong, handleDeleteSong }: Props) {
  const dragData = {
    type: 'SONG',
    accessData: song.id,
    label: song.title
  }

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `song-${song.id}`,
    data: dragData
  })

  const { addItemToSchedule } = useSchedule()
  const { showItemOnLiveScreen } = useLive()

  return (
    <ContextMenu key={song.id}>
      <ContextMenuTrigger>
        <div
          className={cn('py-1.5 px-3 hover:bg-muted/40', 'cursor-pointer transition-colors', {
            'bg-secondary/20 hover:bg-secondary/10': selectedSong === song.id,
            'opacity-50 bg-muted ': isDragging
          })}
          ref={setNodeRef}
          {...listeners}
          {...attributes}
          onClick={() => setSelectedSong(song.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setSelectedSong(song.id)
            }
          }}
          onDoubleClick={() => addItemToSchedule({ type: 'SONG', accessData: song.id })}
        >
          <h3 className="font-medium text-sm flex gap-2 items-center">
            <Music className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            {song.title}
            {song.author ? (
              <Tooltip content={song.author}>
                <div className="text-xs font-normal text-muted-foreground max-w-1/3 ml-auto text-nowrap overflow-hidden text-ellipsis">
                  ({song.author && <span>{song.author}</span>})
                </div>
              </Tooltip>
            ) : null}
          </h3>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={() => window.windowAPI.openSongWindow(song.id)}>
          <Edit2 />
          Editar canción
        </ContextMenuItem>
        <ContextMenuItem onClick={() => addItemToSchedule({ type: 'SONG', accessData: song.id })}>
          <CalendarPlus />
          Añadir canción al cronograma
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() =>
            showItemOnLiveScreen(
              {
                accessData: song.id.toString(),
                type: 'SONG',
                id: generateUniqueId(),
                formatting: null,
                order: -1,
                scheduleId: -1,
                updatedAt: new Date(),
                deletedAt: null
              },
              0
            )
          }
        >
          <Radio className="text-green-600" />
          Presentar canción en vivo
        </ContextMenuItem>
        <ContextMenuItem onClick={() => handleDeleteSong(song.id)}>
          <Trash2 className="text-destructive" />
          Eliminar canción
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
