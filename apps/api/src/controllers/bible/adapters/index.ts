import * as fs from 'fs'
import * as path from 'path'
import { getBiblesResourcesPath } from '../../../prisma'
import type { BibleAdapter } from './bible.adapter'
import { EbblAdapter } from './ebbl.adapter'
import { EswordAdapter } from './esword.adapter'

type AdapterFactory = new (filePath: string) => BibleAdapter

/** Registro extensión → adaptador. Para soportar un formato nuevo basta con añadirlo aquí. */
const REGISTRY: Record<string, AdapterFactory> = {
  '.ebbl': EbblAdapter,
  '.bbli': EswordAdapter
}

export const SUPPORTED_BIBLE_EXTENSIONS = Object.keys(REGISTRY)

export function isSupportedBibleFile(fileName: string): boolean {
  return path.extname(fileName).toLowerCase() in REGISTRY
}

/** `.bblx` es el mismo contenedor de e-Sword pero con el texto cifrado: no se puede leer. */
export function isEncryptedEswordFile(fileName: string): boolean {
  return path.extname(fileName).toLowerCase() === '.bblx'
}

export function bibleIdFromFileName(fileName: string): string {
  return path.basename(fileName, path.extname(fileName))
}

export function createBibleAdapter(filePath: string): BibleAdapter {
  const Adapter = REGISTRY[path.extname(filePath).toLowerCase()]
  if (!Adapter) throw new Error(`Formato de biblia no soportado: ${path.basename(filePath)}`)
  return new Adapter(filePath)
}

/** Busca `<carpeta>/<version>.<ext>` probando cada extensión soportada. */
export function resolveBiblePath(version: string): string {
  const folder = getBiblesResourcesPath()
  for (const ext of SUPPORTED_BIBLE_EXTENSIONS) {
    const candidate = path.join(folder, `${version}${ext}`)
    if (fs.existsSync(candidate)) return candidate
  }
  throw new Error(`No se encontró la biblia "${version}"`)
}

export function openBibleAdapter(version: string): BibleAdapter {
  if (!version) throw new Error('Version is required to open a Bible database.')
  return createBibleAdapter(resolveBiblePath(version))
}
