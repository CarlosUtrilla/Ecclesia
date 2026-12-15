import { BiblePresentationSettings } from '@prisma/client'
import {
  GetCompleteChapterDTO,
  GetVersesDTO,
  TextFragmentSearchDTO,
  ImportBibleResult
} from './bible.dto'
import BibleService from './bible.service'
import { BibleManagmentService } from './bibleManagment.service'
import { RequestHandler } from '../../utils/RequestHandler'
import { UsingMulter } from '../../decorators/multerDecorator'
import * as path from 'path'
import { UpdateQueryKey } from '../../decorators/UpdateQueryKey.decorator'
class BibleController {
  private BibleService = new BibleService()
  private BibleManagmentService = new BibleManagmentService()

  async getVerses({ body }: RequestHandler<GetVersesDTO>) {
    return this.BibleService.getVerses(body)
  }

  async getBibleSchema() {
    return this.BibleManagmentService.getBibleSchema()
  }

  async getCompleteChapter({ body }: RequestHandler<GetCompleteChapterDTO>) {
    return this.BibleService.getCompleteChapter(body)
  }
  async getAvailableBibles() {
    return this.BibleManagmentService.getAvalableBibles()
  }

  async searchTextFragment({ body }: RequestHandler<TextFragmentSearchDTO>) {
    return this.BibleService.searchTextFragment(body)
  }

  async getDefaultBibleSettings() {
    return this.BibleService.getDefaultBibleSettings()
  }

  @UpdateQueryKey(['bible'])
  async updateDefaultBibleSettings({ body }: RequestHandler<BiblePresentationSettings>) {
    return this.BibleService.updateDefaultBibleSettings(body)
  }

  @UsingMulter({ fieldName: 'file', maxFiles: 10 })
  @UpdateQueryKey(['bible'])
  async importBible({
    file,
    files
  }: RequestHandler<unknown, Express.Multer.File>): Promise<ImportBibleResult[]> {
    const targetFiles = file ? [file] : (files ?? [])
    return Promise.all(
      targetFiles.map((f) => this.BibleManagmentService.importBibleFile(f?.path, f?.originalname))
    )
  }

  @UpdateQueryKey(['bible'])
  async deleteBible({ body }: RequestHandler<{ version: string }>) {
    return this.BibleManagmentService.deleteBible(body.version)
  }

  /** Importa por ruta local (sin subir los bytes): las biblias e-Sword pesan decenas de MB. */
  @UpdateQueryKey(['bible'])
  async importBibleFiles({
    body
  }: RequestHandler<{ paths: string[] }>): Promise<{ imported: ImportBibleResult[]; errors: string[] }> {
    const imported: ImportBibleResult[] = []
    const errors: string[] = []
    for (const filePath of body.paths ?? []) {
      try {
        imported.push(await this.BibleManagmentService.importBibleFile(filePath, path.basename(filePath)))
      } catch (e: any) {
        errors.push(e?.message ?? String(e))
      }
    }
    return { imported, errors }
  }
}

export default BibleController
