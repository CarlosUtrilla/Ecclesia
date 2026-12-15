import type Database from 'better-sqlite3'
import type { BibleDTO } from '../bible.dto'
import type { BibleAdapter, BibleAdapterMeta } from './bible.adapter'

/** Formato propio de la app (`.ebbl`): tablas `meta` y `verses`, con `text_normalized` indexado. */
export class EbblAdapter implements BibleAdapter {
  readonly format = 'ebbl'
  private db: Database.Database

  constructor(filePath: string) {
    const Db = require('better-sqlite3') as typeof Database
    this.db = new Db(filePath, { readonly: true, fileMustExist: true })
  }

  getMeta(): BibleAdapterMeta {
    const rows = this.db
      .prepare(`SELECT value, key FROM meta WHERE key IN ('name', 'language')`)
      .all() as { key: string; value: string }[]
    const obj = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    if (!obj.name) throw new Error('El archivo no tiene metadatos de biblia (.ebbl)')
    return { name: obj.name, language: obj.language ?? '' }
  }

  countVerses(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM verses').get() as { n: number }).n
  }

  getVerse(book: number, chapter: number, verse: number) {
    return this.db
      .prepare('SELECT * FROM verses WHERE book_id = ? AND chapter = ? AND verse = ?')
      .get(book, chapter, verse) as BibleDTO | undefined
  }

  getVerses(book: number, chapter: number, verses: number[]) {
    const placeholders = verses.map(() => '?').join(', ')
    return this.db
      .prepare(
        `SELECT * FROM verses WHERE book_id = ? AND chapter = ? AND verse IN(${placeholders}) ORDER BY verse`
      )
      .all(book, chapter, ...verses) as BibleDTO[]
  }

  getChapter(book: number, chapter: number) {
    return this.db
      .prepare('SELECT * FROM verses WHERE book_id = ? AND chapter = ? ORDER BY verse')
      .all(book, chapter) as BibleDTO[]
  }

  search(normalizedText: string, book?: number) {
    const pattern = `%${normalizedText.replace(/[\\%_]/g, '\\$&')}%`
    let query = `SELECT * FROM verses WHERE text_normalized LIKE ? ESCAPE '\\'`
    const params: (string | number)[] = [pattern]
    if (book) {
      query += ' AND book_id = ?'
      params.push(book)
    }
    query += ' ORDER BY book_id, chapter, verse'
    return this.db.prepare(query).all(...params) as BibleDTO[]
  }

  close() {
    this.db.close()
  }
}
