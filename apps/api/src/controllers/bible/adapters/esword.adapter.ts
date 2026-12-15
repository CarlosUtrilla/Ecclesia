import * as fs from 'fs'
import type Database from 'better-sqlite3'
import type { BibleDTO } from '../bible.dto'
import { normalizeBibleSearchText } from '../bibleSearchText'
import type { BibleAdapter, BibleAdapterMeta } from './bible.adapter'
import { getBookCatalog } from './bookCatalog'
import { cleanEswordText } from './esword.parser'

type Row = { Book: number; Chapter: number; Verse: number; Scripture: string }

const MAX_BOOK_ID = 66
// Caché de búsqueda: el formato no trae texto normalizado, así que se calcula una vez por archivo.
const searchCache = new Map<string, BibleDTO[]>()
const SEARCH_CACHE_LIMIT = 2

/** Biblias de e-Sword (`.bbli`): tablas `Details` y `Bible(Book, Chapter, Verse, Scripture)`. */
export class EswordAdapter implements BibleAdapter {
  readonly format = 'esword'
  private db: Database.Database

  constructor(private filePath: string) {
    const Db = require('better-sqlite3') as typeof Database
    this.db = new Db(filePath, { readonly: true, fileMustExist: true })
  }

  getMeta(): BibleAdapterMeta {
    const row = this.db.prepare('SELECT Title, Abbreviation FROM Details LIMIT 1').get() as
      | { Title?: string; Abbreviation?: string }
      | undefined
    const name = row?.Title?.trim() || row?.Abbreviation?.trim()
    if (!name) throw new Error('El archivo no tiene metadatos de biblia (.bbli)')
    return { name, language: 'es' }
  }

  countVerses(): number {
    return (
      this.db.prepare('SELECT COUNT(*) AS n FROM Bible WHERE Book <= ?').get(MAX_BOOK_ID) as {
        n: number
      }
    ).n
  }

  private toDto(row: Row): BibleDTO | null {
    const info = getBookCatalog().get(row.Book)
    if (!info) return null
    const text = cleanEswordText(row.Scripture)
    return {
      id: row.Book * 1_000_000 + row.Chapter * 1000 + row.Verse,
      book: info.book,
      book_id: row.Book as unknown as string,
      book_short: info.book_short,
      testament: info.testament,
      chapter: row.Chapter,
      verse: row.Verse,
      text,
      text_normalized: normalizeBibleSearchText(text)
    }
  }

  private mapRows(rows: Row[]): BibleDTO[] {
    return rows.map((r) => this.toDto(r)).filter(Boolean) as BibleDTO[]
  }

  getVerse(book: number, chapter: number, verse: number) {
    const row = this.db
      .prepare('SELECT Book, Chapter, Verse, Scripture FROM Bible WHERE Book = ? AND Chapter = ? AND Verse = ?')
      .get(book, chapter, verse) as Row | undefined
    return row ? (this.toDto(row) ?? undefined) : undefined
  }

  getVerses(book: number, chapter: number, verses: number[]) {
    const placeholders = verses.map(() => '?').join(', ')
    const rows = this.db
      .prepare(
        `SELECT Book, Chapter, Verse, Scripture FROM Bible
         WHERE Book = ? AND Chapter = ? AND Verse IN(${placeholders}) ORDER BY Verse`
      )
      .all(book, chapter, ...verses) as Row[]
    return this.mapRows(rows)
  }

  getChapter(book: number, chapter: number) {
    const rows = this.db
      .prepare('SELECT Book, Chapter, Verse, Scripture FROM Bible WHERE Book = ? AND Chapter = ? ORDER BY Verse')
      .all(book, chapter) as Row[]
    return this.mapRows(rows)
  }

  private loadAll(): BibleDTO[] {
    const stat = fs.statSync(this.filePath)
    const key = `${this.filePath}:${stat.size}:${stat.mtimeMs}`
    const hit = searchCache.get(key)
    if (hit) return hit
    const rows = this.db
      .prepare(
        'SELECT Book, Chapter, Verse, Scripture FROM Bible WHERE Book <= ? ORDER BY Book, Chapter, Verse'
      )
      .all(MAX_BOOK_ID) as Row[]
    const all = this.mapRows(rows)
    if (searchCache.size >= SEARCH_CACHE_LIMIT) {
      searchCache.delete(searchCache.keys().next().value as string)
    }
    searchCache.set(key, all)
    return all
  }

  search(normalizedText: string, book?: number) {
    if (!normalizedText) return []
    return this.loadAll().filter(
      (v) => (!book || Number(v.book_id) === book) && v.text_normalized.includes(normalizedText)
    )
  }

  close() {
    this.db.close()
  }
}
