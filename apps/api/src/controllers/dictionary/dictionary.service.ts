import * as fs from 'fs'
import * as path from 'path'
import { getBiblesResourcesPath } from '../../prisma'
import { createAdapter, isSupportedDictionaryFile, SUPPORTED_EXTENSIONS } from './adapters'
import type { DictionaryAdapter } from './adapters/dictionary.adapter'
import { buildEntry, fold, htmlToText } from './dictionary.parser'
import type {
  DictionaryEntry,
  DictionaryInfo,
  DictionarySearchHit,
  DictionarySearchParams
} from './dictionary.types'

const MATCH_ORDER = { exact: 0, prefix: 1, contains: 2, text: 3 } as const

interface LoadedDictionary {
  info: DictionaryInfo
  adapter: DictionaryAdapter
  signature: string
}

/** Carpeta `dictionaries`, hermana de `bibles` dentro de los recursos. */
export function getDictionariesResourcesPath(): string {
  return path.join(path.dirname(getBiblesResourcesPath()), 'dictionaries')
}

const loaded = new Map<string, LoadedDictionary>()

/** Sincroniza la caché con lo que hay en disco (archivos añadidos o borrados a mano). */
function refresh(): LoadedDictionary[] {
  const dir = getDictionariesResourcesPath()
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(isSupportedDictionaryFile) : []
  const seen = new Set<string>()

  for (const file of files) {
    const filePath = path.join(dir, file)
    const id = path.basename(file, path.extname(file))
    const stat = fs.statSync(filePath)
    const signature = `${stat.size}:${stat.mtimeMs}`
    seen.add(id)

    const current = loaded.get(id)
    if (current?.signature === signature) continue
    current?.adapter.close()
    loaded.delete(id)

    try {
      const adapter = createAdapter(filePath)
      const details = adapter.getDetails()
      loaded.set(id, {
        signature,
        adapter,
        info: {
          id,
          name: details.name || id,
          abbreviation: details.abbreviation || id,
          format: adapter.format === 'dcti' && file.toLowerCase().endsWith('.dctx') ? 'dctx' : adapter.format,
          entryCount: adapter.countEntries()
        }
      })
    } catch (error) {
      console.warn(`[Dictionary] No se pudo abrir ${file}:`, (error as Error).message)
    }
  }

  for (const [id, dict] of loaded) {
    if (!seen.has(id)) {
      dict.adapter.close()
      loaded.delete(id)
    }
  }
  return [...loaded.values()]
}

export class DictionaryService {
  list(): DictionaryInfo[] {
    return refresh()
      .map((d) => d.info)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }

  getEntry(dictionaryId: string, topic: string): DictionaryEntry | null {
    const dict = refresh().find((d) => d.info.id === dictionaryId)
    if (!dict) return null
    const found = dict.adapter.getDefinitions(topic)
    if (!found) return null
    return buildEntry(dict.info.id, dict.info.name, found.topic, found.definitions)
  }

  /** Entrada a partir del `accessData` del cronograma: "<dictionaryId>:<tema>". */
  getEntryByAccessData(accessData: string): DictionaryEntry | null {
    const sep = accessData.indexOf(':')
    if (sep < 0) return null
    // Sufijo opcional "#Sección" para abrir primero la parte que citó el predicador.
    const [topic, section] = accessData.slice(sep + 1).split('#')
    const entry = this.getEntry(accessData.slice(0, sep), topic)
    if (entry && section) entry.preferredSection = section
    return entry
  }

  /**
   * Búsqueda única para todos los formatos: cada adaptador resuelve la consulta a su manera
   * ("G320" en un .lexi, "aaron" en un .dcti) y todos devuelven el mismo tipo de resultado.
   */
  search(params: DictionarySearchParams): DictionarySearchHit[] {
    const query = params.query?.trim()
    if (!query) return []
    const limitPerDictionary = params.limitPerDictionary ?? 20
    const limit = params.limit ?? 100
    const targets = refresh().filter(
      (d) => !params.dictionaryIds?.length || params.dictionaryIds.includes(d.info.id)
    )

    const hits: DictionarySearchHit[] = []
    for (const { info, adapter } of targets) {
      try {
        const base = { dictionaryId: info.id, dictionaryName: info.name }
        const seen = new Set<string>()
        for (const match of adapter.matchTopics(query, limitPerDictionary)) {
          seen.add(match.topic)
          const found = adapter.getDefinitions(match.topic)
          const entry = found ? buildEntry(info.id, info.name, found.topic, found.definitions) : null
          hits.push({
            ...base,
            topic: match.topic,
            matchType: match.matchType,
            snippet: (entry?.definition ?? '').slice(0, 160),
            original: entry?.original,
            transliteration: entry?.transliteration
          })
        }
        if (params.fullText) {
          for (const text of adapter.searchText(query, limitPerDictionary)) {
            if (seen.has(text.topic)) continue
            hits.push({ ...base, topic: text.topic, matchType: 'text', snippet: text.snippet })
          }
        }
      } catch (error) {
        console.warn(`[Dictionary] Error buscando en ${info.id}:`, (error as Error).message)
      }
    }
    return hits.sort((a, b) => MATCH_ORDER[a.matchType] - MATCH_ORDER[b.matchType]).slice(0, limit)
  }

  /** Códigos Strong de la lista que existen en algún léxico (valida lo que devuelve la IA). */
  /**
   * Busca el código Strong de una palabra (original griega/hebrea o transliteración).
   * Solo acepta coincidencias exactas para no inventar relaciones.
   */
  findStrongByWord(terms: string[]): { code: string; dictionaryId: string; topic: string } | null {
    const lexis = refresh().filter((d) => d.info.format === 'lexi')
    for (const term of terms.map((t) => t?.trim()).filter(Boolean)) {
      for (const d of lexis) {
        const match = d.adapter.matchTopics(term, 5).find((m) => m.matchType === 'exact')
        if (match) return { code: match.topic, dictionaryId: d.info.id, topic: match.topic }
      }
    }
    return null
  }

  /**
   * Elige en qué léxico y en qué sección está la explicación que usó el predicador:
   * por el nombre de la fuente que citó ("Vine", "Tuggy"…) y por parecido con su explicación.
   */
  pickStrongSource(
    code: string,
    opts: { source?: string; meaning?: string } = {}
  ): { code: string; dictionaryId: string; topic: string; section?: string } | null {
    const source = opts.source ? fold(opts.source) : ''
    const tokens = [
      ...new Set(
        fold(opts.meaning ?? '')
          .split(/[^\p{L}\p{N}]+/u)
          .filter((w) => w.length > 3)
      )
    ]
    let best: { score: number; value: { code: string; dictionaryId: string; topic: string; section?: string } } | null = null
    for (const d of refresh().filter((x) => x.info.format === 'lexi')) {
      const entry = this.getEntry(d.info.id, code)
      if (!entry) continue
      const parts = entry.sections?.length
        ? entry.sections.map((s) => ({ title: s.title as string | undefined, text: s.text }))
        : [{ title: undefined, text: entry.definition }]
      for (const part of parts) {
        const hay = fold(part.text)
        let score = tokens.filter((t) => hay.includes(t)).length
        if (source && (fold(part.title ?? '').includes(source) || fold(d.info.name).includes(source))) score += 100
        if (!best || score > best.score) {
          best = {
            score,
            value: { code, dictionaryId: d.info.id, topic: entry.topic, section: part.title }
          }
        }
      }
    }
    return best?.value ?? null
  }

  /** Resuelve códigos Strong a (diccionario, tema canónico); descarta los que ningún léxico contiene. */
  resolveStrongCodes(codes: string[]): { code: string; dictionaryId: string; topic: string }[] {
    const lexis = refresh().filter((d) => d.info.format === 'lexi')
    const out: { code: string; dictionaryId: string; topic: string }[] = []
    for (const code of codes) {
      for (const d of lexis) {
        const found = d.adapter.getDefinitions(code)
        if (found) {
          out.push({ code, dictionaryId: d.info.id, topic: found.topic })
          break
        }
      }
    }
    return out
  }

  async importFile(sourcePath: string, originalName: string): Promise<DictionaryInfo> {
    if (!sourcePath) throw new Error(`Archivo vacío: ${originalName}`)
    if (!isSupportedDictionaryFile(originalName)) {
      throw new Error(`Formato no soportado: ${originalName}. Admitidos: ${SUPPORTED_EXTENSIONS.join(', ')}`)
    }

    // Se valida abriéndolo con su adaptador antes de copiarlo.
    const probe = createAdapter(sourcePath)
    try {
      probe.countEntries()
    } catch {
      probe.close()
      throw new Error(`El archivo no es un diccionario válido: ${originalName}`)
    }
    probe.close()

    const dir = getDictionariesResourcesPath()
    fs.mkdirSync(dir, { recursive: true })
    const ext = path.extname(originalName)
    const base = path.basename(originalName, ext)
    let finalName = originalName
    for (let n = 1; fs.existsSync(path.join(dir, finalName)); n++) finalName = `${base}-${n}${ext}`
    await fs.promises.copyFile(sourcePath, path.join(dir, finalName))

    const id = path.basename(finalName, path.extname(finalName))
    const info = this.list().find((d) => d.id === id)
    if (!info) throw new Error(`No se pudo cargar el diccionario: ${originalName}`)
    return info
  }
}
