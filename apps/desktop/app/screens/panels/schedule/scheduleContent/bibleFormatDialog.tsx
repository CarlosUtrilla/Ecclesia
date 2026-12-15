import { useCallback, useEffect, useRef, useState } from 'react'
import { Bold, Eraser, Italic, Underline } from 'lucide-react'
import { Api } from '@ecclesia/queries'
import type { ScheduleItem } from '@ecclesia/api'
import { useSchedule } from '@/contexts/ScheduleContext'
import { Button } from '@/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/ui/dialog'
import { cn } from '@/lib/utils'
import {
  getVersionFormatting,
  setVersionFormatting,
  spansToWordMarks,
  splitVerseWords,
  wordMarksToSpans,
  type WordMarks
} from '@/lib/bibleFormatting'
import { parseBibleAccessData, parseBibleVerseRange } from '../../library/bible/accessData'

const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#a855f7']

type VerseWords = { verse: number; words: string[] }
type MarksByVerse = Record<number, Map<number, WordMarks>>

type Props = {
  item: ScheduleItem
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function BibleFormatDialog({ item, open, onOpenChange }: Props) {
  const { updateItemFormatting } = useSchedule()
  const [verses, setVerses] = useState<VerseWords[]>([])
  const [marks, setMarks] = useState<MarksByVerse>({})
  const [loading, setLoading] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const selectionRef = useRef<{ verse: number; idx: number }[]>([])

  useEffect(() => {
    if (!open) return
    const access = parseBibleAccessData(item.accessData)
    if (!access) return
    let cancelled = false
    setLoading(true)
    Api.fetch.bible
      .getVerses({
        body: {
          book: access.bookId,
          chapter: access.chapter,
          verses: parseBibleVerseRange(access.verseRange),
          version: access.version
        }
      })
      .then((texts) => {
        if (cancelled) return
        const parsed = getVersionFormatting(item.formatting, access.version)
        const list = texts.map((t) => ({ verse: t.verse, words: splitVerseWords(t.text) }))
        setVerses(list)
        const initial: MarksByVerse = {}
        for (const { verse } of list) initial[verse] = spansToWordMarks(parsed[String(verse)])
        setMarks(initial)
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [open, item.accessData, item.formatting])

  // Guarda la selección actual como lista de palabras (verso + índice).
  const captureSelection = useCallback(() => {
    const sel = window.getSelection()
    const container = containerRef.current
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !container) return
    const range = sel.getRangeAt(0)
    if (!container.contains(range.commonAncestorContainer)) return
    const picked: { verse: number; idx: number }[] = []
    container.querySelectorAll<HTMLElement>('[data-w]').forEach((el) => {
      if (range.intersectsNode(el)) {
        const [verse, idx] = el.dataset.w!.split(':').map(Number)
        picked.push({ verse, idx })
      }
    })
    selectionRef.current = picked
  }, [])

  useEffect(() => {
    if (!open) return
    document.addEventListener('selectionchange', captureSelection)
    return () => document.removeEventListener('selectionchange', captureSelection)
  }, [open, captureSelection])

  const applyToSelection = (mutate: (current: WordMarks, allHave: boolean) => WordMarks, key?: keyof WordMarks) => {
    const picked = selectionRef.current
    if (picked.length === 0) return
    setMarks((prev) => {
      const next: MarksByVerse = { ...prev }
      const allHave = key
        ? picked.every(({ verse, idx }) => !!prev[verse]?.get(idx)?.[key])
        : false
      for (const { verse, idx } of picked) {
        const map = new Map(next[verse] ?? [])
        map.set(idx, mutate(map.get(idx) ?? {}, allHave))
        next[verse] = map
      }
      return next
    })
  }

  const toggle = (key: 'b' | 'i' | 'u') =>
    applyToSelection((cur, allHave) => ({ ...cur, [key]: !allHave }), key)
  const setColor = (c: string | undefined) => applyToSelection((cur) => ({ ...cur, c }))
  const clearAll = () => applyToSelection(() => ({}))

  const save = () => {
    const out: Record<string, ReturnType<typeof wordMarksToSpans>> = {}
    for (const [verse, map] of Object.entries(marks)) out[verse] = wordMarksToSpans(map)
    const version = parseBibleAccessData(item.accessData)?.version
    updateItemFormatting(item.id, setVersionFormatting(item.formatting, version, out))
    onOpenChange(false)
  }

  const keepSelection = (e: React.MouseEvent) => e.preventDefault()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Dar énfasis al texto</DialogTitle>
          <DialogDescription>
            Selecciona palabras o frases y aplica negrita, cursiva, subrayado o color. Se verá así
            en pantalla. El énfasis se guarda para la versión de Biblia actual.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-1 rounded-md border bg-muted p-1">
          <Button size="icon" variant="ghost" title="Negrita" onMouseDown={keepSelection} onClick={() => toggle('b')}>
            <Bold className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" title="Cursiva" onMouseDown={keepSelection} onClick={() => toggle('i')}>
            <Italic className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" title="Subrayado" onMouseDown={keepSelection} onClick={() => toggle('u')}>
            <Underline className="h-4 w-4" />
          </Button>
          <span className="mx-1 h-5 w-px bg-border" />
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              title={`Color ${c}`}
              className="h-6 w-6 rounded-full border border-border"
              style={{ backgroundColor: c }}
              onMouseDown={keepSelection}
              onClick={() => setColor(c)}
            />
          ))}
          <Button size="sm" variant="ghost" onMouseDown={keepSelection} onClick={() => setColor(undefined)}>
            Sin color
          </Button>
          <span className="mx-1 h-5 w-px bg-border" />
          <Button size="sm" variant="ghost" title="Quitar todo el formato" onMouseDown={keepSelection} onClick={clearAll}>
            <Eraser className="h-4 w-4" />
            Limpiar
          </Button>
        </div>

        <div
          ref={containerRef}
          className="max-h-[50vh] overflow-y-auto rounded-md border p-4 text-lg leading-relaxed select-text"
        >
          {loading && <p className="text-sm text-muted-foreground">Cargando…</p>}
          {verses.map(({ verse, words }) => (
            <p key={verse} className="mb-3">
              <sup className="mr-1 text-xs text-muted-foreground select-none">{verse}</sup>
              {words.map((word, idx) => {
                const m = marks[verse]?.get(idx)
                return (
                  <span key={idx}>
                    <span
                      data-w={`${verse}:${idx}`}
                      className={cn({
                        'font-bold': m?.b,
                        italic: m?.i,
                        underline: m?.u
                      })}
                      style={m?.c ? { color: m.c } : undefined}
                    >
                      {word}
                    </span>{' '}
                  </span>
                )
              })}
            </p>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={save}>Guardar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
