import { useDraggable } from '@dnd-kit/core'
import { CalendarPlus, Radio } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/ui/context-menu'

export type DictionaryHit = {
  dictionaryId: string
  dictionaryName: string
  topic: string
  snippet: string
  original?: string
  transliteration?: string
}

/** Resultados de varios diccionarios que comparten el mismo tema (p. ej. G2095). */
export type DictionaryGroup = {
  topic: string
  primary: DictionaryHit
  hits: DictionaryHit[]
}

type Props = {
  group: DictionaryGroup
  isSelected: boolean
  onSelect: () => void
  onAddToSchedule: () => void
  onShowLive: () => void
}

/** Formato del `accessData` de un item DICTIONARY: "<dictionaryId>:<tema>". */
export const buildDictionaryAccessData = (hit: Pick<DictionaryHit, 'dictionaryId' | 'topic'>) =>
  `${hit.dictionaryId}:${hit.topic}`

const STRONG_CODE = /^[GH]\d+$/i
export const isStrongCode = (topic: string) => STRONG_CODE.test(topic.trim())

/** Un grupo por diccionario y tema: cada libro es su propia fila. */
export function groupHits(hits: DictionaryHit[]): DictionaryGroup[] {
  const groups = new Map<string, DictionaryHit[]>()
  for (const hit of hits) {
    const key = `${hit.dictionaryId}:${hit.topic.trim().toLowerCase()}`
    groups.set(key, [...(groups.get(key) ?? []), hit])
  }
  return [...groups.values()].map((list) => ({
    topic: list[0].topic,
    hits: list,
    primary: list.find((h) => h.transliteration || h.original) ?? list[0]
  }))
}

/** Punto de color estable por diccionario, para distinguirlos sin usar el color primario. */
export function dictionaryDotColor(dictionaryId: string): string {
  let hash = 2166136261
  for (const ch of dictionaryId) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
  // Ángulo áureo: reparte los tonos para que diccionarios distintos no se parezcan.
  const hue = (((hash >>> 0) % 997) * 137.508) % 360
  return `hsl(${hue.toFixed(0)} 60% 55%)`
}

export function DictionaryDot({ id }: { id: string }) {
  return (
    <span
      className="inline-block size-1.5 shrink-0 rounded-full"
      style={{ backgroundColor: dictionaryDotColor(id) }}
    />
  )
}

export function CodePill({ children }: { children: string }) {
  return (
    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] leading-none text-muted-foreground">
      {children}
    </span>
  )
}

export default function DictionaryResultItem({
  group,
  isSelected,
  onSelect,
  onAddToSchedule,
  onShowLive
}: Props) {
  const { primary, hits, topic } = group
  const accessData = buildDictionaryAccessData(primary)
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `dictionary-${accessData}`,
    data: { type: 'DICTIONARY', accessData, label: `${primary.topic} (${primary.dictionaryName})` }
  })

  const code = isStrongCode(topic)
  const title = code
    ? primary.transliteration || primary.original || topic
    : primary.transliteration || topic
  const hasOriginal = !!primary.original && primary.original !== title
  const snippet = primary.snippet || hits.find((h) => h.snippet)?.snippet

  return (
    <ContextMenu>
      <ContextMenuTrigger className="block">
        <div
          ref={setNodeRef}
          {...attributes}
          {...listeners}
          onClick={onSelect}
          onDoubleClick={onShowLive}
          className={cn(
            'cursor-pointer rounded-md border-l-2 border-l-transparent px-3 py-2 transition-colors hover:bg-muted/50',
            { 'border-l-foreground/60 bg-muted': isSelected, 'opacity-40': isDragging }
          )}
        >
          <div className="flex items-center gap-2">
            <span className="min-w-0 truncate text-sm font-medium">{title}</span>
            {hasOriginal ? (
              <span className="shrink-0 font-serif text-sm text-muted-foreground">
                {primary.original}
              </span>
            ) : null}
            {code ? <CodePill>{topic}</CodePill> : null}
          </div>
          {snippet ? (
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{snippet}</p>
          ) : null}
          <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <DictionaryDot id={primary.dictionaryId} />
            <span
              className="truncate font-semibold text-foreground/80"
              title={primary.dictionaryName}
            >
              {primary.dictionaryName}
            </span>
            {hits.length > 1 ? (
              <span className="shrink-0 rounded-full bg-muted px-1.5 py-px">
                +{hits.length - 1} más
              </span>
            ) : null}
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={onAddToSchedule}>
          <CalendarPlus className="size-4" />
          Añadir al cronograma
        </ContextMenuItem>
        <ContextMenuItem onClick={onShowLive}>
          <Radio className="size-4" />
          Presentar en vivo
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
