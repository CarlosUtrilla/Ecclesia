import * as path from 'path'
import type { DictionaryAdapter } from './dictionary.adapter'
import { LexiAdapter } from './lexi.adapter'
import { DctiAdapter } from './dcti.adapter'

type AdapterFactory = new (filePath: string) => DictionaryAdapter

/** Registro extensión → adaptador. Para soportar un formato nuevo basta con añadirlo aquí. */
const REGISTRY: Record<string, AdapterFactory> = {
  '.lexi': LexiAdapter,
  '.dcti': DctiAdapter,
  '.dctx': DctiAdapter
}

export const SUPPORTED_EXTENSIONS = Object.keys(REGISTRY)

export function isSupportedDictionaryFile(fileName: string): boolean {
  return path.extname(fileName).toLowerCase() in REGISTRY
}

export function createAdapter(filePath: string): DictionaryAdapter {
  const Adapter = REGISTRY[path.extname(filePath).toLowerCase()]
  if (!Adapter) throw new Error(`Formato de diccionario no soportado: ${path.basename(filePath)}`)
  return new Adapter(filePath)
}
