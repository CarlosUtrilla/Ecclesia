import type {
  GetCompleteChapterDTO,
  GetVersesDTO,
  TextFragmentSearchDTO
} from './bible.dto'
import { getPrisma } from '../../prisma'
import { openBibleAdapter } from './adapters'
import { normalizeBibleSearchText } from './bibleSearchText'
import { BiblePresentationSettings } from '@prisma/client'

class BibleService {
  prisma = getPrisma()

  async getVerses({ book, chapter, verses, version }: GetVersesDTO) {
    if (!verses || verses.length === 0) return []
    const bible = openBibleAdapter(version)
    try {
      if (verses.length === 1) {
        const verse = bible.getVerse(book, chapter, verses[0])
        return verse ? [verse] : []
      }
      return bible.getVerses(book, chapter, verses)
    } finally {
      bible.close()
    }
  }

  async getCompleteChapter({ version, book, chapter }: GetCompleteChapterDTO) {
    const bible = openBibleAdapter(version)
    try {
      return bible.getChapter(book, chapter)
    } finally {
      bible.close()
    }
  }

  async searchTextFragment({ text, version, book }: TextFragmentSearchDTO) {
    const bible = openBibleAdapter(version)
    try {
      return bible.search(normalizeBibleSearchText(text), book ? Number(book) : undefined)
    } finally {
      bible.close()
    }
  }

  async getDefaultBibleSettings() {
    const settings = await this.prisma.biblePresentationSettings.findFirst({
      where: { isGlobal: true }
    })
    return settings!
  }

  async updateDefaultBibleSettings(data: BiblePresentationSettings) {
    return await this.prisma.biblePresentationSettings.update({
      where: { id: data.id, isGlobal: true },
      data: {
        description: data.description,
        position: data.position,
        showVerseNumber: data.showVerseNumber,
        showVersion: data.showVersion,
        positionStyle: data.positionStyle,
        chunkMaxLength: data.chunkMaxLength,
        defaultTheme: data.defaultTheme
      }
    })
  }
}

export default BibleService
