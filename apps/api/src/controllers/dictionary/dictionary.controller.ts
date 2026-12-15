import { RequestHandler } from '../../utils/RequestHandler'
import * as path from 'path'
import { UpdateQueryKey } from '../../decorators/UpdateQueryKey.decorator'
import { DictionaryService } from './dictionary.service'
import type { DictionaryInfo, DictionarySearchParams } from './dictionary.types'

export default class DictionaryController {
  private service = new DictionaryService()

  async list() {
    return this.service.list()
  }

  /** Búsqueda única en todos los diccionarios (o en los indicados). */
  async search({ body }: RequestHandler<DictionarySearchParams>) {
    return this.service.search(body)
  }

  async getEntry({ body }: RequestHandler<{ dictionaryId: string; topic: string }>) {
    return this.service.getEntry(body.dictionaryId, body.topic)
  }

  async getEntryByAccessData({ body }: RequestHandler<{ accessData: string }>) {
    return this.service.getEntryByAccessData(body.accessData)
  }

  /** Importa por ruta local: los diccionarios pesan decenas de MB y no merece la pena subirlos. */
  @UpdateQueryKey(['dictionary'])
  async importDictionaries({ body }: RequestHandler<{ paths: string[] }>) {
    const imported: DictionaryInfo[] = []
    for (const filePath of body.paths) {
      imported.push(await this.service.importFile(filePath, path.basename(filePath)))
    }
    return imported
  }
}
