import type { BibleDTO } from '../bible.dto'

export type BibleAdapterMeta = { name: string; language: string }

/**
 * Contrato común para leer una biblia sin importar su formato de archivo.
 * Todos los métodos devuelven `BibleDTO` con `book_id` en la numeración 1-66 de las `.ebbl`.
 */
export interface BibleAdapter {
  readonly format: string
  getMeta(): BibleAdapterMeta
  countVerses(): number
  getVerse(book: number, chapter: number, verse: number): BibleDTO | undefined
  getVerses(book: number, chapter: number, verses: number[]): BibleDTO[]
  getChapter(book: number, chapter: number): BibleDTO[]
  /** `normalizedText` ya viene normalizado con `normalizeBibleSearchText`. */
  search(normalizedText: string, book?: number): BibleDTO[]
  close(): void
}
