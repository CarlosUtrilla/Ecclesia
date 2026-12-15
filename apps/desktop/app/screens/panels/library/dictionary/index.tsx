import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Import } from 'lucide-react'
import { toast } from 'sonner'
import { Api } from '@ecclesia/queries'
import { Input } from '@/ui/input'
import { Button } from '@/ui/button'
import { Switch } from '@/ui/switch'
import { Label } from '@/ui/label'
import { ScrollArea } from '@/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { useSchedule } from '@/contexts/ScheduleContext'
import { useLive } from '@/contexts/ScheduleContext/utils/liveContext'
import { generateUniqueId } from '@/lib/utils'
import DictionaryResultItem, { buildDictionaryAccessData, DictionaryHit } from './DictionaryResultItem'

const ALL = '__all__'

function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}

export default function DictionaryPanel() {
  const [search, setSearch] = useState('')
  const [dictionaryId, setDictionaryId] = useState(ALL)
  const [fullText, setFullText] = useState(false)
  const [selected, setSelected] = useState<DictionaryHit | null>(null)
  const query = useDebounced(search.trim())
  const queryClient = useQueryClient()
  const { addItemToSchedule } = useSchedule()
  const { showItemOnLiveScreen } = useLive()

  const { data: dictionaries = [] } = useQuery(Api.query.dictionary.list())

  const { data: hits = [], isFetching } = useQuery({
    ...Api.query.dictionary.search({
      body: {
        query,
        dictionaryIds: dictionaryId === ALL ? undefined : [dictionaryId],
        fullText,
        limitPerDictionary: dictionaryId === ALL ? 5 : 100,
        limit: 200
      }
    }),
    enabled: query.length > 0,
    staleTime: 60_000
  })

  const { data: entry } = useQuery({
    ...Api.query.dictionary.getEntry({
      body: { dictionaryId: selected?.dictionaryId ?? '', topic: selected?.topic ?? '' }
    }),
    enabled: !!selected,
    staleTime: Infinity
  })

  const handleImport = async () => {
    try {
      const paths = await window.mediaAPI.selectDictionaryFiles()
      if (!paths.length) return
      const imported = await Api.fetch.dictionary.importDictionaries({ body: { paths } })
      await queryClient.invalidateQueries({ queryKey: ['dictionary'] })
      toast.success(`${imported.length} diccionario(s) importado(s)`)
    } catch (error) {
      toast.error((error as Error).message || 'No se pudo importar el diccionario')
    }
  }

  const addHit = (hit: DictionaryHit) =>
    addItemToSchedule({ type: 'DICTIONARY', accessData: buildDictionaryAccessData(hit) })

  const showHitLive = (hit: DictionaryHit) =>
    showItemOnLiveScreen(
      {
        id: generateUniqueId(),
        type: 'DICTIONARY',
        accessData: buildDictionaryAccessData(hit),
        formatting: null,
        order: -1,
        scheduleId: -1,
        updatedAt: new Date(),
        deletedAt: null
      },
      0
    )

  /** Pulsar un número Strong dentro de una definición lo busca. */
  const searchStrongRef = (code: string) => {
    setSearch(code)
    setSelected(null)
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="panel-header p-2 border-b flex items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar palabra o número (aarón, G320…)"
          className="flex-1 min-w-0"
        />
        <Select value={dictionaryId} onValueChange={setDictionaryId}>
          <SelectTrigger className="h-9 text-xs w-64 shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos los diccionarios ({dictionaries.length})</SelectItem>
            {dictionaries.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1.5 shrink-0">
          <Switch id="dict-fulltext" checked={fullText} onCheckedChange={setFullText} />
          <Label htmlFor="dict-fulltext" className="text-xs">
            En el texto
          </Label>
        </div>
        <Button variant="outline" size="icon" title="Importar diccionarios" onClick={handleImport}>
          <Import className="size-4" />
        </Button>
      </div>

      <div className="flex flex-1 min-h-0">
        <ScrollArea
          className="w-[38%] min-w-72 max-w-xl shrink-0 border-r p-2"
          viewPortClassName="[&>div]:!block [&>div]:space-y-1"
        >
          {!query ? (
            <div className="text-sm text-muted-foreground p-2">
              {dictionaries.length === 0
                ? 'No hay diccionarios. Importa archivos .lexi, .dcti o .dctx.'
                : 'Escribe una palabra o un número Strong.'}
            </div>
          ) : isFetching && hits.length === 0 ? (
            <div className="text-sm text-muted-foreground p-2">Buscando…</div>
          ) : hits.length === 0 ? (
            <div className="text-sm text-muted-foreground p-2">Sin resultados.</div>
          ) : (
            hits.map((hit) => (
              <DictionaryResultItem
                key={`${hit.dictionaryId}:${hit.topic}`}
                hit={hit}
                isSelected={
                  selected?.dictionaryId === hit.dictionaryId && selected?.topic === hit.topic
                }
                onSelect={() => setSelected(hit)}
                onAddToSchedule={() => addHit(hit)}
                onShowLive={() => showHitLive(hit)}
              />
            ))
          )}
        </ScrollArea>

        <div className="flex-1 min-w-0 overflow-auto p-4 text-sm space-y-3">
          {entry ? (
            <>
              <div>
                <p className="text-lg font-semibold">
                  {entry.original ? <span className="mr-2">{entry.original}</span> : null}
                  {entry.transliteration || entry.topic}
                </p>
                <p className="text-xs text-muted-foreground">
                  {entry.dictionaryName} · {entry.topic}
                </p>
              </div>
              {entry.sections?.length ? (
                entry.sections.map((section, i) => (
                  <div key={i} className="rounded-md border p-3 space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-primary">
                      {section.title}
                    </p>
                    <div
                      className="prose-sm [&_p]:mb-2"
                      dangerouslySetInnerHTML={{ __html: section.html }}
                    />
                  </div>
                ))
              ) : (
                <div
                  className="prose-sm [&_p]:mb-2"
                  // El HTML se sanea en el API (sin scripts ni manejadores de eventos).
                  dangerouslySetInnerHTML={{ __html: entry.html }}
                />
              )}
              {entry.strongRefs.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {entry.strongRefs.slice(0, 12).map((code) => (
                    <Button
                      key={code}
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      onClick={() => searchStrongRef(code)}
                    >
                      {code}
                    </Button>
                  ))}
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-muted-foreground">Selecciona un resultado para ver su definición.</p>
          )}
        </div>
      </div>
    </div>
  )
}
