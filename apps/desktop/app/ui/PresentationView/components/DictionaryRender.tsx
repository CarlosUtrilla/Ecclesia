import { useMemo } from 'react'
import type { PresentationViewProps } from '../types'
import { resolveThemeTextColor } from './TimerRender'

type Props = {
  item: PresentationViewProps['items'][number]
  theme: PresentationViewProps['theme']
  // Altura real del contenedor (px): todo el texto escala proporcional a ella.
  presentationHeight: number
}

// Solo si el origen es un único código; con varios ("de G2095 y G3529; …") el texto va seguido.
const FROM_PATTERN = /^de\s+([GH]\d{1,4})\s*(?:[;,]\s*|$)/i

/**
 * Divide la definición del diccionario en: origen ("De H2821"), significado y usos
 * (lo que va después de ":-").
 */
function splitDefinition(definition: string) {
  let rest = definition.trim()
  let from: string | null = null
  const fromMatch = FROM_PATTERN.exec(rest)
  if (fromMatch) {
    from = fromMatch[1].toUpperCase()
    rest = rest.slice(fromMatch[0].length)
  }
  const sep = rest.indexOf(':-')
  const meaning = sep >= 0 ? rest.slice(0, sep + 1).trim() : rest
  const uses = sep >= 0 ? rest.slice(sep + 2).trim() : ''
  return { from, meaning: capitalize(meaning), uses }
}

function capitalize(text: string) {
  return text ? text[0].toUpperCase() + text.slice(1) : text
}

/** Subraya los códigos Strong (G2095, H5) dentro del texto. */
function withUnderlinedCodes(text: string) {
  return text.split(/\b([GH]\d{1,4})\b/g).map((piece, i) =>
    i % 2 === 1 ? (
      <span key={i} style={{ textDecoration: 'underline' }}>
        {piece}
      </span>
    ) : (
      piece
    )
  )
}

export function DictionaryRender({ item, theme, presentationHeight }: Props) {
  const entry = item.dictionary
  const color = useMemo(() => resolveThemeTextColor(theme), [theme])
  const parts = useMemo(() => (entry ? splitDefinition(entry.definition) : null), [entry])

  if (!entry || !parts) return null

  const base = presentationHeight > 0 ? presentationHeight : 200
  // Las entradas largas (diccionarios temáticos) bajan el cuerpo para que quepan.
  const length = parts.meaning.length + parts.uses.length
  const bodySize = base * (length > 600 ? 0.035 : length > 300 ? 0.05 : 0.075)

  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center text-center"
      style={{ color, padding: `${base * 0.05}px ${base * 0.08}px`, gap: base * 0.02 }}
    >
      <div
        style={{
          fontSize: base * 0.14,
          fontWeight: 800,
          lineHeight: 1,
          textTransform: 'uppercase',
          textShadow: '0 2px 12px rgba(0,0,0,0.25)'
        }}
      >
        {entry.transliteration || entry.topic}
      </div>
      {entry.original ? (
        <div style={{ fontSize: base * 0.07, opacity: 0.8, lineHeight: 1 }}>
          {/^[GH]\d{1,4}$/i.test(entry.topic) ? `${entry.topic.toUpperCase()} - ` : ''}
          {entry.original}
        </div>
      ) : null}
      {parts.from ? (
        <div style={{ fontSize: base * 0.06, lineHeight: 1.1 }}>
          De <span style={{ textDecoration: 'underline' }}>{parts.from}</span>
        </div>
      ) : null}
      {entry.sectionTitle ? (
        <div
          style={{
            fontSize: base * 0.04,
            opacity: 0.75,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            marginTop: base * 0.015
          }}
        >
          {entry.sectionTitle}
        </div>
      ) : null}
      <div style={{ fontSize: bodySize, lineHeight: 1.15, marginTop: base * 0.02 }}>
        {withUnderlinedCodes(parts.meaning)}
        {parts.uses ? <> {withUnderlinedCodes(capitalize(parts.uses))}</> : null}
      </div>
    </div>
  )
}
