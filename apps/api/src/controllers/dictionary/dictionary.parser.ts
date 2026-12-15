import type { DictionaryEntry, DictionarySection } from './dictionary.types'

const NAMED_ENTITIES: Record<string, string> = {
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', uuml: 'ü', ntilde: 'ñ',
  icirc: 'î', ccedil: 'ç', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ',
  iexcl: '¡', iquest: '¿', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’',
  hellip: '…', ndash: '–', mdash: '—', amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ',
  iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', rho: 'ρ',
  sigmaf: 'ς', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Alpha: 'Α', Beta: 'Β', Gamma: 'Γ', Delta: 'Δ', Epsilon: 'Ε', Zeta: 'Ζ', Theta: 'Θ', Iota: 'Ι',
  Kappa: 'Κ', Lambda: 'Λ', Mu: 'Μ', Nu: 'Ν', Omicron: 'Ο', Pi: 'Π', Rho: 'Ρ', Sigma: 'Σ',
  Tau: 'Τ', Phi: 'Φ', Chi: 'Χ', Omega: 'Ω'
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z]+);/g, (match, ent: string) => {
    if (ent[0] === '#') {
      const code = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10)
      return Number.isNaN(code) ? match : String.fromCodePoint(code)
    }
    return NAMED_ENTITIES[ent] ?? match
  })
}

export function htmlToText(html: string): string {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, ' ').replace(/<\/p>/gi, ' ').replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim()
}

/** Los diccionarios los aporta el usuario: se quitan scripts, manejadores y URLs peligrosas. */
export function sanitizeHtml(html: string): string {
  return html
    .replace(/<(script|style|iframe|object|embed|link|meta)\b[\s\S]*?(<\/\1>|$)/gi, '')
    .replace(/<(script|style|iframe|object|embed|link|meta)\b[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1=$2$2')
}

/** Quita acentos y mayúsculas para comparar. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f\u0591-\u05c7\u02bb-\u02bf]/g, '').toLowerCase().trim()
}

/** "g26", "G 026", "h2821" → "G26" / "H2821"; null si no parece un número Strong. */
export function normalizeStrongCode(input: string): string | null {
  const m = /^\s*([GgHh])\s*0*(\d{1,4})\s*$/.exec(input)
  return m ? `${m[1].toUpperCase()}${m[2]}` : null
}

const STRONG_CODE = /\b([GH]\d{1,4})\b/g

function collectStrongRefs(text: string): string[] {
  const refs: string[] = []
  for (const m of text.matchAll(STRONG_CODE)) {
    if (!refs.includes(m[1])) refs.push(m[1])
  }
  return refs
}

function collectBibleRefs(html: string): string[] {
  const refs: string[] = []
  for (const m of html.matchAll(/<ref>([\s\S]*?)<\/ref>/gi)) {
    const ref = htmlToText(m[1])
    if (ref && !refs.includes(ref)) refs.push(ref)
  }
  return refs
}

/**
 * Los léxicos tipo Strong abren con un párrafo de color #2E78C2 (palabra original) y otro en
 * negrita (transliteración). Solo en ese caso se separan; en el resto la entrada va entera.
 */
function splitStrongHead(html: string) {
  const paragraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
  const first = paragraphs[0]
  if (!first || !/color:\s*#2E78C2/i.test(first[0]) || paragraphs.length < 3) return null
  return {
    original: htmlToText(first[1]),
    transliteration: htmlToText(paragraphs[1][1]),
    bodyHtml: paragraphs.slice(2).map((p) => p[0]).join('')
  }
}

const SECTION_MARK = /(?:<p[^>]*>\s*)?<b>\s*-{3,}\s*<\/b>(?:\s*<br\s*\/?>)?/gi
const SOURCE_TITLE = /^\s*(Diccionario\s+\S+(?:\s+(?:NT|AT))?)/i

/** Separa un léxico compuesto en una sección por diccionario de origen. */
export function splitSections(html: string): DictionarySection[] | undefined {
  const parts = html.split(SECTION_MARK).filter((p) => htmlToText(p).length > 0)
  if (parts.length < 2) return undefined
  const sections: DictionarySection[] = []
  for (const part of parts) {
    const text = htmlToText(part)
    const title = SOURCE_TITLE.exec(text)?.[1]
    const prev = sections[sections.length - 1]
    // Un trozo sin título propio (p. ej. un segundo número de Swanson) sigue a la sección anterior.
    if (!title && prev) {
      prev.html += `<hr />${sanitizeHtml(part)}`
      prev.text += `\n${text}`
      continue
    }
    sections.push({ title: title ?? 'Definición', html: sanitizeHtml(part), text })
  }
  return sections.length > 1 ? sections : undefined
}

export function buildEntry(
  dictionaryId: string,
  dictionaryName: string,
  topic: string,
  definitions: string[]
): DictionaryEntry {
  const rawHtml = definitions.join('<hr />')
  const head = definitions.length === 1 ? splitStrongHead(rawHtml) : null
  const body = head ? head.bodyHtml : rawHtml
  const definition = htmlToText(body)
  return {
    dictionaryId,
    dictionaryName,
    topic,
    original: head?.original,
    transliteration: head?.transliteration,
    definition,
    sections: head ? undefined : splitSections(body),
    html: sanitizeHtml(body),
    strongRefs: collectStrongRefs(definition),
    bibleRefs: collectBibleRefs(rawHtml)
  }
}
