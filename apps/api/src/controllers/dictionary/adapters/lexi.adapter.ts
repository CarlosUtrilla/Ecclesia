import { SqliteDictionaryAdapter } from './dictionary.adapter'
import { fold, htmlToText, normalizeStrongCode } from '../dictionary.parser'
import type { TopicMatch } from './dictionary.adapter'

/** `.lexi`: léxicos indexados por número Strong (G26, H2821). Tabla `Lexicon`. */
export class LexiAdapter extends SqliteDictionaryAdapter {
  readonly format = 'lexi' as const
  readonly extensions = ['.lexi'] as const
  protected readonly table = 'Lexicon'

  protected topicVariants(query: string): string[] {
    const code = normalizeStrongCode(query)
    return code ? [code, query] : [query]
  }

  protected exactOnly(query: string): boolean {
    return normalizeStrongCode(query) !== null
  }

  private wordIndex: { topic: string; words: string[] }[] | null = null

  /** Palabras de cabecera (original + transliteración) de cada entrada, para buscar por palabra. */
  private getWordIndex() {
    if (!this.wordIndex) {
      const rows = this.db
        .prepare(`SELECT Topic, substr(Definition, 1, 700) AS Head FROM ${this.table}`)
        .all() as { Topic: string; Head: string }[]
      this.wordIndex = rows.map((r) => ({
        topic: r.Topic,
        words: fold(htmlToText(r.Head).slice(0, 120)).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
      }))
    }
    return this.wordIndex
  }

  matchTopics(query: string, limit: number): TopicMatch[] {
    const byCode = super.matchTopics(query, limit)
    if (this.exactOnly(query)) return byCode
    const needle = fold(query)
    if (!needle) return byCode
    const seen = new Set(byCode.map((m) => m.topic))
    const exact: TopicMatch[] = []
    const prefix: TopicMatch[] = []
    for (const { topic, words } of this.getWordIndex()) {
      if (seen.has(topic)) continue
      if (words.includes(needle)) exact.push({ topic, matchType: 'exact' })
      else if (words.some((w) => w.startsWith(needle))) prefix.push({ topic, matchType: 'prefix' })
    }
    return [...byCode.filter((m) => m.matchType === 'exact'), ...exact, ...prefix, ...byCode.filter((m) => m.matchType !== 'exact')].slice(0, limit)
  }
}
