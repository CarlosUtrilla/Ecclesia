import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Api } from '@ecclesia/queries'
import { useSchedule } from '@/contexts/ScheduleContext'
import { Button } from '@/ui/button'
import { useLive } from '@/contexts/ScheduleContext/utils/liveContext'
import { cn } from '@/lib/utils'
import type { PresentationViewItems } from '@/ui/PresentationView/types'

/** Controles en vivo de una entrada de diccionario: ver el texto y saltar a sus referencias Strong. */
export const RenderDictionaryControls = ({ data }: { data: PresentationViewItems[] }) => {
  const { itemOnLive, setItemOnLive } = useSchedule()
  const { itemIndex, setItemIndex } = useLive()
  const accessData = itemOnLive?.type === 'DICTIONARY' ? itemOnLive.accessData : ''

  const { data: entry } = useQuery({
    ...Api.query.dictionary.getEntryByAccessData({ body: { accessData } }),
    enabled: !!accessData,
    staleTime: Infinity
  })

  if (!itemOnLive || !entry) {
    return <div className="p-4 text-sm text-muted-foreground">Entrada no encontrada.</div>
  }

  const goTo = async (code: string) => {
    const next = await Api.fetch.dictionary.getEntry({
      body: { dictionaryId: entry.dictionaryId, topic: code }
    })
    if (!next) {
      toast.info(`${code} no está en «${entry.dictionaryName}»`)
      return
    }
    setItemOnLive({ ...itemOnLive, accessData: `${entry.dictionaryId}:${code}` })
  }

  return (
    <div className="h-full min-h-0 overflow-auto p-4 space-y-3 text-sm">
      <div>
        <p className="text-lg font-semibold">
          {entry.original ? <span className="mr-2">{entry.original}</span> : null}
          {entry.transliteration || entry.topic}
        </p>
        <p className="text-xs text-muted-foreground">
          {entry.dictionaryName} · {entry.topic}
        </p>
      </div>
      <div className="space-y-2">
        {data.map((slide, i) => (
          <button
            key={slide.id}
            type="button"
            onClick={() => setItemIndex(i)}
            className={cn(
              'block w-full rounded-md border p-3 text-left transition-colors',
              i === itemIndex ? 'border-primary bg-primary/10' : 'hover:bg-muted/40'
            )}
          >
            {slide.dictionary?.sectionTitle ? (
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-primary">
                {slide.dictionary.sectionTitle}
              </p>
            ) : null}
            <p className="whitespace-pre-line">{slide.text}</p>
          </button>
        ))}
      </div>
      {entry.strongRefs.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-muted-foreground mr-1">Ir a:</span>
          {entry.strongRefs.map((code) => (
            <Button key={code} variant="outline" size="sm" className="h-7 px-2" onClick={() => goTo(code)}>
              {code}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
