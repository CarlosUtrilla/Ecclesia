/**
 * Énfasis de texto por palabra para versículos de un item BIBLE del cronograma.
 * Se guarda en ScheduleItem.formatting como JSON:
 *   { "RVR1960": { "16": [{ "s": 3, "e": 4, "b": 1, "c": "#ff0000" }] } }
 * donde las claves son la versión y el número de versículo y s/e son índices de palabra (inclusivos)
 * sobre el texto del versículo dividido por espacios.
 */

export type BibleMarkSpan = {
  s: number
  e: number
  b?: 1
  i?: 1
  u?: 1
  c?: string
}

export type VerseFormatting = Record<string, BibleMarkSpan[]>
/** Por versión de la Biblia: { RVR1960: { "16": [...] } } */
export type BibleFormatting = Record<string, VerseFormatting>

export type WordMarks = { b?: boolean; i?: boolean; u?: boolean; c?: string }

const HEX_COLOR = /^#[0-9a-fA-F]{3,8}$/

export function splitVerseWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean)
}

export function parseBibleFormatting(raw: string | null | undefined): BibleFormatting {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const result: BibleFormatting = {}
    for (const [version, verses] of Object.entries(parsed as Record<string, unknown>)) {
      if (!verses || typeof verses !== 'object') continue
      const byVerse: VerseFormatting = {}
      for (const [verse, spans] of Object.entries(verses as Record<string, unknown>)) {
        if (!Array.isArray(spans)) continue
        const valid = spans.filter(
          (sp): sp is BibleMarkSpan =>
            !!sp && Number.isInteger(sp.s) && Number.isInteger(sp.e) && sp.s >= 0 && sp.e >= sp.s
        )
        if (valid.length) byVerse[verse] = valid
      }
      if (Object.keys(byVerse).length) result[version] = byVerse
    }
    return result
  } catch {
    return {}
  }
}

/** Énfasis de una versión concreta (vacío si no hay). */
export function getVersionFormatting(
  raw: string | null | undefined,
  version: string | undefined
): VerseFormatting {
  return parseBibleFormatting(raw)[version ?? ''] ?? {}
}

/** Reemplaza el énfasis de una versión conservando el de las demás. */
export function setVersionFormatting(
  raw: string | null | undefined,
  version: string | undefined,
  verses: VerseFormatting
): string | null {
  const all = parseBibleFormatting(raw)
  const cleaned: VerseFormatting = {}
  for (const [verse, spans] of Object.entries(verses)) if (spans.length) cleaned[verse] = spans
  if (Object.keys(cleaned).length) all[version ?? ''] = cleaned
  else delete all[version ?? '']
  return Object.keys(all).length ? JSON.stringify(all) : null
}

/** Expande los spans de un versículo a marcas por palabra. */
export function spansToWordMarks(spans: BibleMarkSpan[] | undefined): Map<number, WordMarks> {
  const map = new Map<number, WordMarks>()
  for (const sp of spans ?? []) {
    for (let idx = sp.s; idx <= sp.e; idx++) {
      const prev = map.get(idx) ?? {}
      map.set(idx, {
        b: prev.b || !!sp.b,
        i: prev.i || !!sp.i,
        u: prev.u || !!sp.u,
        c: sp.c && HEX_COLOR.test(sp.c) ? sp.c : prev.c
      })
    }
  }
  return map
}

function marksKey(m: WordMarks | undefined): string {
  return m ? `${m.b ? 'b' : ''}${m.i ? 'i' : ''}${m.u ? 'u' : ''}${m.c ?? ''}` : ''
}

/** Compacta marcas por palabra a spans consecutivos con las mismas marcas. */
export function wordMarksToSpans(map: Map<number, WordMarks>): BibleMarkSpan[] {
  const indexes = [...map.keys()].sort((a, b) => a - b)
  const spans: BibleMarkSpan[] = []
  for (const idx of indexes) {
    const m = map.get(idx)!
    if (!marksKey(m)) continue
    const last = spans[spans.length - 1]
    const lastKey = last
      ? marksKey({ b: !!last.b, i: !!last.i, u: !!last.u, c: last.c })
      : null
    if (last && last.e === idx - 1 && lastKey === marksKey(m)) {
      last.e = idx
    } else {
      const span: BibleMarkSpan = { s: idx, e: idx }
      if (m.b) span.b = 1
      if (m.i) span.i = 1
      if (m.u) span.u = 1
      if (m.c) span.c = m.c
      spans.push(span)
    }
  }
  return spans
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Envuelve una palabra con las etiquetas permitidas por sanitizeHTML. */
export function wrapWordWithMarks(word: string, marks: WordMarks | undefined): string {
  let html = escapeHtml(word)
  if (!marks) return html
  if (marks.c && HEX_COLOR.test(marks.c)) html = `<span style="color: ${marks.c}">${html}</span>`
  if (marks.u) html = `<u>${html}</u>`
  if (marks.i) html = `<em>${html}</em>`
  if (marks.b) html = `<strong>${html}</strong>`
  return html
}

/**
 * Aplica los énfasis a los chunks de un versículo ya dividido.
 * Los chunks pueden llevar "..." de continuidad al inicio/final; se conservan fuera
 * de las etiquetas y las palabras se alinean en orden contra las del versículo completo.
 * Si no hay marcas devuelve los chunks sin tocar.
 */
export function applyFormattingToChunks(
  chunks: string[],
  spans: BibleMarkSpan[] | undefined
): string[] {
  if (!spans || spans.length === 0) return chunks
  const marks = spansToWordMarks(spans)
  if (marks.size === 0) return chunks

  let cursor = 0
  return chunks.map((chunk) => {
    const lead = chunk.startsWith('...') ? '...' : ''
    const trail = chunk.length > lead.length && chunk.endsWith('...') ? '...' : ''
    const body = chunk.slice(lead.length, chunk.length - trail.length)
    const words = splitVerseWords(body)
    const html = words.map((word) => wrapWordWithMarks(word, marks.get(cursor++))).join(' ')
    return `${lead}${html}${trail}`
  })
}
