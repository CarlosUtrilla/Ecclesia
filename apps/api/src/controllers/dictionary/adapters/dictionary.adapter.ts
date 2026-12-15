import type Database from 'better-sqlite3'
import { fold, htmlToText } from '../dictionary.parser'
import type { DictionaryFormat, DictionaryMatchType } from '../dictionary.types'

export interface TopicMatch {
  topic: string
  matchType: DictionaryMatchType
}

/** Contrato que cumple cada formato de diccionario. El servicio solo habla con esto. */
export interface DictionaryAdapter {
  readonly format: DictionaryFormat
  readonly extensions: readonly string[]
  getDetails(): { name: string; abbreviation: string }
  countEntries(): number
  /** Tema exacto (con su nombre canónico en el archivo) y sus definiciones HTML; varias si se repite. */
  getDefinitions(topic: string): { topic: string; definitions: string[] } | null
  /** Temas que coinciden con la consulta (exacto, empieza por, contiene). */
  matchTopics(query: string, limit: number): TopicMatch[]
  /** Búsqueda dentro del texto de las definiciones. */
  searchText(query: string, limit: number): { topic: string; snippet: string }[]
  close(): void
}

let DatabaseConstructor: typeof Database | null = null

function openReadonly(filePath: string): Database.Database {
  if (!DatabaseConstructor) DatabaseConstructor = require('better-sqlite3')
  return new DatabaseConstructor!(filePath, { readonly: true, fileMustExist: true })
}

/**
 * Base común: todos los formatos de e-Sword son SQLite con `Details` y una tabla
 * `(Topic, Definition)`; lo único que cambia entre formatos es el nombre de esa tabla
 * y cómo se interpreta el tema.
 */
export abstract class SqliteDictionaryAdapter implements DictionaryAdapter {
  abstract readonly format: DictionaryFormat
  abstract readonly extensions: readonly string[]
  protected abstract readonly table: string

  protected db: Database.Database
  private topicIndex: { topic: string; folded: string }[] | null = null

  constructor(filePath: string) {
    this.db = openReadonly(filePath)
  }

  getDetails() {
    try {
      const row = this.db.prepare('SELECT Title, Abbreviation FROM Details LIMIT 1').get() as
        | { Title?: string; Abbreviation?: string }
        | undefined
      return { name: row?.Title?.trim() || '', abbreviation: row?.Abbreviation?.trim() || '' }
    } catch {
      return { name: '', abbreviation: '' }
    }
  }

  countEntries(): number {
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM ${this.table}`).get() as { n: number }).n
  }

  /** Cada formato decide qué temas considera "el mismo" que lo que escribió el usuario. */
  protected topicVariants(query: string): string[] {
    return [query]
  }

  getDefinitions(topic: string) {
    const stmt = this.db.prepare(`SELECT Definition FROM ${this.table} WHERE Topic = ?`)
    for (const variant of this.topicVariants(topic)) {
      const rows = stmt.all(variant) as { Definition: string }[]
      if (rows.length) return { topic: variant, definitions: rows.map((r) => r.Definition) }
    }
    return null
  }

  private getTopicIndex() {
    if (!this.topicIndex) {
      const rows = this.db.prepare(`SELECT DISTINCT Topic FROM ${this.table}`).all() as { Topic: string }[]
      this.topicIndex = rows
        .filter((r) => typeof r.Topic === 'string')
        .map((r) => ({ topic: r.Topic, folded: fold(r.Topic) }))
    }
    return this.topicIndex
  }

  matchTopics(query: string, limit: number): TopicMatch[] {
    const index = this.getTopicIndex()
    const exactTopics = new Set(
      this.topicVariants(query).map((v) => fold(v))
    )
    const needle = fold(query)
    if (!needle) return []

    const exact: TopicMatch[] = []
    const prefix: TopicMatch[] = []
    const contains: TopicMatch[] = []
    for (const { topic, folded } of index) {
      if (exactTopics.has(folded)) exact.push({ topic, matchType: 'exact' })
      else if (!this.exactOnly(query)) {
        if (folded.startsWith(needle)) prefix.push({ topic, matchType: 'prefix' })
        else if (folded.includes(needle)) contains.push({ topic, matchType: 'contains' })
      }
    }
    return [...exact, ...prefix, ...contains].slice(0, limit)
  }

  /** Para consultas que solo tienen sentido como coincidencia exacta (p. ej. "G320"). */
  protected exactOnly(_query: string): boolean {
    return false
  }

  searchText(query: string, limit: number) {
    const needle = fold(query)
    const hits: { topic: string; snippet: string }[] = []
    if (!needle) return hits
    for (const row of this.db.prepare(`SELECT Topic, Definition FROM ${this.table}`).iterate() as Iterable<{
      Topic: string
      Definition: string
    }>) {
      const text = htmlToText(row.Definition)
      const at = fold(text).indexOf(needle)
      if (at < 0) continue
      hits.push({ topic: row.Topic, snippet: text.slice(Math.max(0, at - 40), at + 120) })
      if (hits.length >= limit) break
    }
    return hits
  }

  close() {
    this.db.close()
  }
}
