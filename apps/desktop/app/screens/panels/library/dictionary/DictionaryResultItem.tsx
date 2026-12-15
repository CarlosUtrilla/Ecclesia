import { useDraggable } from '@dnd-kit/core'
import { BookA, CalendarPlus, Radio } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/ui/context-menu'
import { Card } from '@/ui/card'

export type DictionaryHit = {
  dictionaryId: string
  dictionaryName: string
  topic: string
  snippet: string
  original?: string
  transliteration?: string
}

type Props = {
  hit: DictionaryHit
  isSelected: boolean
  onSelect: () => void
  onAddToSchedule: () => void
  onShowLive: () => void
}

/** Formato del `accessData` de un item DICTIONARY: "<dictionaryId>:<tema>". */
export const buildDictionaryAccessData = (hit: Pick<DictionaryHit, 'dictionaryId' | 'topic'>) =>
  `${hit.dictionaryId}:${hit.topic}`

export default function DictionaryResultItem({
  hit,
  isSelected,
  onSelect,
  onAddToSchedule,
  onShowLive
}: Props) {
  const accessData = buildDictionaryAccessData(hit)
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `dictionary-${accessData}`,
    data: { type: 'DICTIONARY', accessData, label: `${hit.topic} (${hit.dictionaryName})` }
  })

  return (
    <ContextMenu>
      <ContextMenuTrigger className="block">
        <Card
          ref={setNodeRef}
          {...attributes}
          {...listeners}
          onClick={onSelect}
          onDoubleClick={onShowLive}
          className={cn('p-2 cursor-pointer border hover:bg-muted/30 transition-colors', {
            'bg-secondary/20 border-secondary': isSelected,
            'opacity-40': isDragging
          })}
        >
          <div className="flex items-start gap-2">
            <BookA className="size-4 shrink-0 mt-0.5 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">
                {[hit.transliteration, hit.original, hit.topic].filter(Boolean).join(' - ')}
              </p>
              <p className="text-xs font-bold text-primary truncate">{hit.dictionaryName}</p>
              {hit.snippet ? (
                <p className="text-xs text-muted-foreground/80 line-clamp-2 mt-0.5">{hit.snippet}</p>
              ) : null}
            </div>
          </div>
        </Card>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={onAddToSchedule}>
          <CalendarPlus className="size-4" />
          Añadir al cronograma
        </ContextMenuItem>
        <ContextMenuItem onClick={onShowLive}>
          <Radio className="size-4 text-green-600" />
          Presentar en vivo
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
