import { SqliteDictionaryAdapter } from './dictionary.adapter'

/** `.dcti` / `.dctx`: diccionarios temáticos indexados por palabra. Tabla `Dictionary`. */
export class DctiAdapter extends SqliteDictionaryAdapter {
  readonly format = 'dcti' as const
  readonly extensions = ['.dcti', '.dctx'] as const
  protected readonly table = 'Dictionary'
}
