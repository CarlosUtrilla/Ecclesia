import { decodeEntities } from '../../dictionary/dictionary.parser'

const HEADING = /text-align:\s*center[^>]*font-weight:\s*bold|font-weight:\s*bold[^>]*text-align:\s*center/i

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '')
}

/**
 * Convierte el contenido de `Bible.Scripture` de e-Sword a texto plano:
 * - interlineales: deja solo la glosa en español (`<blu>`), o el original si no hay glosa
 * - quita números Strong (`<num>`), notas (`<RF>`) y títulos (`<TS>` o párrafos centrados en negrita)
 * - resuelve entidades HTML y colapsa espacios
 */
export function cleanEswordText(raw: string | null | undefined): string {
  if (!raw) return ''
  let html = String(raw)
    .replace(/<RF>[\s\S]*?<Rf>/g, '')
    .replace(/<TS>[\s\S]*?<Ts>/g, '')
    .replace(/<num>[\s\S]*?<\/num>/gi, '')
    .replace(/<sup>[\s\S]*?<\/sup>/gi, '')

  if (/<blu>/i.test(html)) {
    const glosses = [...html.matchAll(/<blu>([\s\S]*?)<\/blu>/gi)].map((m) => m[1])
    return decodeEntities(stripTags(glosses.join(' '))).replace(/\s+/g, ' ').trim()
  }

  const paragraphs = html.split(/<\/p>/i)
  if (paragraphs.length > 1) {
    const kept = paragraphs.filter((p) => !HEADING.test(p))
    const hasContent = kept.some((p) => stripTags(decodeEntities(p)).replace(/\s+/g, ' ').trim())
    if (hasContent) html = kept.join(' ')
  }

  html = html.replace(/<br\s*\/?>|<\/p>|<\/tr>|<\/td>/gi, ' ')
  return decodeEntities(stripTags(html)).replace(/\s+/g, ' ').trim()
}
