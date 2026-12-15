import * as fs from 'fs'
import * as path from 'path'
import { getBiblesResourcesPath } from '../../../prisma'

export type BookInfo = { book: string; book_short: string; testament: 'Old' | 'New' }

let cache: Map<number, BookInfo> | null = null

function loadDatabase(): typeof import('better-sqlite3') {
  return require('better-sqlite3')
}

/**
 * Nombres de libro por `book_id` (1-66). Los formatos que no los traen (e-Sword) los
 * toman de la biblia base, igual que el esquema de la app, que también sale de RVR1960.
 */
export function getBookCatalog(): Map<number, BookInfo> {
  if (cache) return cache
  const folder = getBiblesResourcesPath()
  const candidates = ['RVR1960.ebbl']
  try {
    candidates.push(...fs.readdirSync(folder).filter((f) => f.endsWith('.ebbl')))
  } catch {
    /* carpeta inexistente */
  }
  for (const file of candidates) {
    try {
      const db = loadDatabase()(path.join(folder, file), { readonly: true, fileMustExist: true })
      try {
        const rows = db
          .prepare('SELECT DISTINCT book_id, book, book_short, testament FROM verses ORDER BY book_id')
          .all() as { book_id: number; book: string; book_short: string; testament: 'Old' | 'New' }[]
        if (rows.length) {
          cache = new Map(
            rows.map((r) => [r.book_id, { book: r.book, book_short: r.book_short, testament: r.testament }])
          )
          return cache
        }
      } finally {
        db.close()
      }
    } catch {
      /* probar el siguiente */
    }
  }
  return new Map()
}

export function resetBookCatalogCache() {
  cache = null
}
