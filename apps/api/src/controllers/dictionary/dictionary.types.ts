export type DictionaryFormat = 'lexi' | 'dcti' | 'dctx'

export interface DictionaryInfo {
  /** Nombre del archivo sin extensión; es el id estable que se guarda en el cronograma. */
  id: string
  name: string
  abbreviation: string
  format: DictionaryFormat
  entryCount: number
}

/** Resultado común: lo devuelve igual cualquier adaptador. */
export interface DictionarySection {
  /** Diccionario de origen dentro de un léxico compuesto ("Diccionario Tuggy", "Diccionario Vine NT"…). */
  title: string
  html: string
  text: string
}

export interface DictionaryEntry {
  /** Secciones, cuando el léxico reúne varios diccionarios en una sola definición (Multiléxico). */
  sections?: DictionarySection[]
  /** Sección a mostrar primero (viene del `accessData`). */
  preferredSection?: string
  dictionaryId: string
  dictionaryName: string
  topic: string
  /** Palabra original (griego/hebreo) si el diccionario la separa en su primer párrafo. */
  original?: string
  transliteration?: string
  /** Texto plano. */
  definition: string
  /** HTML ya saneado, para mostrar en el panel. */
  html: string
  /** Números Strong citados en la definición (G25, H2821…), sin repetir. */
  strongRefs: string[]
  /** Referencias bíblicas marcadas con <ref> en el diccionario. */
  bibleRefs: string[]
}

export type DictionaryMatchType = 'exact' | 'prefix' | 'contains' | 'text'

export interface DictionarySearchHit {
  dictionaryId: string
  dictionaryName: string
  topic: string
  matchType: DictionaryMatchType
  /** Primeros caracteres de la definición. */
  snippet: string
  original?: string
  transliteration?: string
}

export interface DictionarySearchParams {
  query: string
  /** Si se omite se busca en todos los diccionarios instalados. */
  dictionaryIds?: string[]
  /** Buscar también dentro del texto de las definiciones (más lento). */
  fullText?: boolean
  /** Máximo de resultados por diccionario. */
  limitPerDictionary?: number
  limit?: number
}
