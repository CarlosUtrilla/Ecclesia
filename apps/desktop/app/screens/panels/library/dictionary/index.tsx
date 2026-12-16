import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, EllipsisVertical, Import, Radio, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { Api } from '@ecclesia/queries'
import { Input } from '@/ui/input'
import { Button } from '@/ui/button'
import { Switch } from '@/ui/switch'
import { Label } from '@/ui/label'
import { ScrollArea } from '@/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/ui/dropdown-menu'
import { useSchedule } from '@/contexts/ScheduleContext'
import { useLive } from '@/contexts/ScheduleContext/utils/liveContext'
import { cn, generateUniqueId } from '@/lib/utils'
import DictionaryResultItem, {
  buildDictionaryAccessData,
  CodePill,
  DictionaryDot,
  DictionaryGroup,
  DictionaryHit,
  groupHits,
  isStrongCode
} from './DictionaryResultItem'

const ALL = '__all__'
const HEBREW = /[֐-׿]/

/**
 * Los diccionarios traen colores incrustados (rojo y azul oscuros) que no se leen sobre fondo
 * oscuro. Se unifican en un acento que funciona en ambos temas.
 */
const DEFINITION_CLASS =
  "prose-sm [&_p]:mb-2 [&_[style*='color']]:!text-amber-700 dark:[&_[style*='color']]:!text-amber-300"

function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}

type Tab = {
  key: string
  label: string
  hit: DictionaryHit
  /** Título de la sección si el léxico es compuesto (Strong, Tuggy, Vine…). */
  section?: string
  html: string
  strongRefs: string[]
}

export default function DictionaryPanel() {
  const [search, setSearch] = useState('')
  const [dictionaryId, setDictionaryId] = useState(ALL)
  const [fullText, setFullText] = useState(false)
  const [selected, setSelected] = useState<DictionaryGroup | null>(null)
  const [activeTab, setActiveTab] = useState<string | null>(null)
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

  const groups = useMemo(() => groupHits(hits), [hits])

  const entryQueries = useQueries({
    queries: (selected?.hits ?? []).map((hit) => ({
      ...Api.query.dictionary.getEntry({
        body: { dictionaryId: hit.dictionaryId, topic: hit.topic }
      }),
      staleTime: Infinity
    }))
  })
  const entries = entryQueries.map((q) => q.data)
  const entriesLoading = entryQueries.some((q) => q.isLoading)

  // Una pestaña por diccionario; los léxicos compuestos aportan una por sección.
  const tabs: Tab[] = useMemo(() => {
    if (!selected) return []
    return selected.hits.flatMap((hit, i) => {
      const entry = entries[i]
      if (!entry) return []
      if (entry.sections?.length) {
        return entry.sections.map((section, s) => ({
          key: `${hit.dictionaryId}:${s}`,
          label: section.title,
          section: section.title,
          hit,
          html: section.html,
          strongRefs: entry.strongRefs
        }))
      }
      return [
        {
          key: hit.dictionaryId,
          label: hit.dictionaryName,
          hit,
          html: entry.html,
          strongRefs: entry.strongRefs
        }
      ]
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, entryQueries.map((q) => q.dataUpdatedAt).join(',')])

  const currentTab = tabs.find((t) => t.key === activeTab) ?? tabs[0]
  const headEntry = entries.find((e) => e?.original || e?.transliteration)
  const original = headEntry?.original ?? selected?.primary.original
  const transliteration = headEntry?.transliteration ?? selected?.primary.transliteration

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

  const withSection = (hit: DictionaryHit, section?: string) =>
    buildDictionaryAccessData(hit) + (section ? `#${section}` : '')

  const addHit = (hit: DictionaryHit, section?: string) =>
    addItemToSchedule({ type: 'DICTIONARY', accessData: withSection(hit, section) })

  const showHitLive = (hit: DictionaryHit, section?: string) =>
    showItemOnLiveScreen(
      {
        id: generateUniqueId(),
        type: 'DICTIONARY',
        accessData: withSection(hit, section),
        formatting: null,
        order: -1,
        scheduleId: -1,
        updatedAt: new Date(),
        deletedAt: null
      },
      0
    )

  const selectGroup = (group: DictionaryGroup | null) => {
    setSelected(group)
    setActiveTab(null)
  }

  /** Pulsar un número Strong dentro de una definición lo busca. */
  const searchStrongRef = (code: string) => {
    setSearch(code)
    selectGroup(null)
  }

  const actionHit = currentTab?.hit ?? selected?.primary

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="panel-header p-2 border-b flex items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar una palabra o un número Strong (G2095)…"
            className="pl-8 pr-8"
          />
          {search ? (
            <button
              type="button"
              aria-label="Limpiar búsqueda"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              onClick={() => {
                setSearch('')
                selectGroup(null)
              }}
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        <Select value={dictionaryId} onValueChange={setDictionaryId}>
          <SelectTrigger className="h-9 text-xs w-56 shrink-0">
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
          <Label htmlFor="dict-fulltext" className="mb-0 text-xs whitespace-nowrap cursor-pointer">
            Buscar en definiciones
          </Label>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" title="Más opciones">
              <EllipsisVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={handleImport}>
              <Import className="size-4" />
              Importar diccionarios
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex flex-1 min-h-0">
        <ScrollArea
          className="w-[38%] min-w-72 max-w-xl shrink-0 border-r p-2"
          viewPortClassName="[&>div]:!block [&>div]:space-y-0.5"
        >
          {!query ? (
            <div className="text-sm text-muted-foreground p-2">
              {dictionaries.length === 0
                ? 'No hay diccionarios. Impórtalos desde el menú ⋯ (.lexi, .dcti o .dctx).'
                : 'Escribe una palabra o un número Strong.'}
            </div>
          ) : isFetching && hits.length === 0 ? (
            <div className="text-sm text-muted-foreground p-2">Buscando…</div>
          ) : groups.length === 0 ? (
            <div className="text-sm text-muted-foreground p-2">Sin resultados.</div>
          ) : (
            groups.map((group) => (
              <DictionaryResultItem
                key={`${group.primary.dictionaryId}:${group.topic.toLowerCase()}`}
                group={group}
                isSelected={
                  selected?.primary.dictionaryId === group.primary.dictionaryId &&
                  selected.topic.toLowerCase() === group.topic.toLowerCase()
                }
                onSelect={() => selectGroup(group)}
                onAddToSchedule={() => addHit(group.primary)}
                onShowLive={() => showHitLive(group.primary)}
              />
            ))
          )}
        </ScrollArea>

        <div className="flex-1 min-w-0 flex flex-col">
          {selected ? (
            <>
              <div className="flex items-start gap-4 border-b p-4 pb-3">
                <div className="min-w-0 flex-1">
                  {original ? (
                    <p
                      dir={HEBREW.test(original) ? 'rtl' : 'ltr'}
                      className="text-left font-serif text-3xl leading-tight"
                    >
                      {original}
                    </p>
                  ) : null}
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="text-lg font-semibold">
                      {transliteration || selected.topic}
                    </span>
                    {isStrongCode(selected.topic) ? <CodePill>{selected.topic}</CodePill> : null}
                  </div>
                </div>
                {actionHit ? (
                  <div className="flex shrink-0 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => addHit(actionHit, currentTab?.section)}
                    >
                      <CalendarPlus className="size-4" />
                      Añadir al cronograma
                    </Button>
                    <Button size="sm" onClick={() => showHitLive(actionHit, currentTab?.section)}>
                      <Radio className="size-4" />
                      Presentar en vivo
                    </Button>
                  </div>
                ) : null}
              </div>

              {tabs.length > 1 ? (
                <div className="flex gap-1 overflow-x-auto border-b px-3" role="tablist">
                  {tabs.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={tab.key === currentTab?.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={cn(
                        '-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs transition-colors',
                        tab.key === currentTab?.key
                          ? 'border-foreground font-medium text-foreground'
                          : 'border-transparent text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <DictionaryDot id={tab.hit.dictionaryId} />
                      {tab.label}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="flex-1 min-h-0 overflow-auto p-4 text-sm space-y-4">
                {entriesLoading && !currentTab ? (
                  <p className="text-muted-foreground">Cargando…</p>
                ) : currentTab ? (
                  <>
                    {tabs.length === 1 ? (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <DictionaryDot id={currentTab.hit.dictionaryId} />
                        {currentTab.label}
                      </p>
                    ) : null}
                    <div
                      className={DEFINITION_CLASS}
                      // El HTML se sanea en el API (sin scripts ni manejadores de eventos).
                      dangerouslySetInnerHTML={{ __html: currentTab.html }}
                    />
                    {currentTab.strongRefs.length > 0 ? (
                      <div className="space-y-1.5 border-t pt-3">
                        <p className="text-xs text-muted-foreground">Números Strong citados</p>
                        <div className="flex flex-wrap gap-1">
                          {currentTab.strongRefs.slice(0, 12).map((code) => (
                            <Button
                              key={code}
                              variant="outline"
                              size="sm"
                              className="h-6 px-2 font-mono text-xs"
                              onClick={() => searchStrongRef(code)}
                            >
                              {code}
                            </Button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="text-muted-foreground">Sin definición.</p>
                )}
              </div>
            </>
          ) : (
            <p className="p-4 text-sm text-muted-foreground">
              Selecciona un resultado para ver su definición.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
