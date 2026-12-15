export type AIProvider = 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'opencodego'

export type AIProviderConfig = {
  provider: AIProvider
  apiKey: string
  model?: string
}

export type BibleReference = {
  book: string
  bookShort?: string
  chapter: number
  verseStart: number
  verseEnd?: number
}

export type StrongReference = {
  /** Código normalizado, p. ej. "G26" o "H2821". */
  code: string
  /** Palabra tal como aparece en el texto (opcional). */
  word?: string
  /** Diccionario donde existe el código (lo resuelve el API, no la IA). */
  dictionaryId?: string
  /** Diccionario de origen dentro de un léxico compuesto ("Diccionario Vine NT"). */
  section?: string
}

export type ExtractedContent = {
  references: BibleReference[]
  strong?: StrongReference[]
  title?: string
  summary?: string
}

export const AI_PROVIDER_DEFAULTS: Record<AIProvider, { model: string; baseUrl: string }> = {
  openai: {
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1'
  },
  anthropic: {
    model: 'claude-3-5-haiku-20241022',
    baseUrl: 'https://api.anthropic.com'
  },
  gemini: {
    model: 'gemini-flash-latest',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta'
  },
  openrouter: {
    model: 'openai/gpt-4o-mini',
    baseUrl: 'https://openrouter.ai/api/v1'
  },
  opencodego: {
    model: 'glm-5.2',
    baseUrl: 'https://opencode.ai/zen/go/v1'
  }
}

export const AI_PROVIDER_LABELS: Record<AIProvider, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
  opencodego: 'OpenCode Go'
}

export const EXTRACTION_SYSTEM_PROMPT = `Sos un asistente especializado en textos bíblicos cristianos.
Tu tarea es extraer todas las referencias bíblicas del texto proporcionado y las referencias al diccionario Strong.

Reglas:
1. Identificá cada referencia bíblica (ej: "Juan 3:16", "Is 53:3-5", "Sal 23:1-6")
2. Convertí abreviaturas a nombres completos en español EXACTOS como aparecen en la Biblia Reina Valera 1960
3. Mantené el rango de versículos original
4. Detectá el título del sermón o bosquejo si existe
5. Respondé SOLO con JSON válido, sin markdown ni explicaciones
6. IMPORTANTE: Si el texto menciona versículos consecutivos del mismo capítulo por separado (ej: "Hechos 2:19, 2:20, 2:21" o "v.19, v.20 y v.21"), UNIFICALOS en un solo rango (ej: verseStart: 19, verseEnd: 21). No crees entradas separadas para versículos consecutivos del mismo capítulo.
7. Si los versículos NO son consecutivos (ej: "Hechos 2:19 y 2:25"), dejá entradas separadas.
8. Devolvé las referencias en el MISMO ORDEN en que aparecen en el texto. Si entre dos versículos consecutivos aparece otra referencia (ej: "Juan 15:15", luego "Mateo 5:3", luego "Juan 15:16"), dejalas como entradas separadas en ese orden.
9. Nunca partas un rango en versículos sueltos: "Juan 15:15-18" es UNA sola entrada (verseStart: 15, verseEnd: 18).
10. Un versículo escrito sin libro (ej: "4:12" o "15:6" justo después de "1Jn 4:11" o "Jua 15:5") pertenece al último libro mencionado: no lo descartes.

Nombres EXACTOS de los libros (usá estos nombres, NO otros):
Génesis, Éxodo, Levítico, Números, Deuteronomio, Josué, Jueces, Rut, 1 Samuel, 2 Samuel, 1 Reyes, 2 Reyes, 1 Crónicas, 2 Crónicas, Esdras, Nehemías, Ester, Job, Salmos, Proverbios, Eclesiastés, Cantares, Isaías, Jeremías, Lamentaciones, Ezequiel, Daniel, Oseas, Joel, Amós, Abdías, Jonás, Miqueas, Nahúm, Habacuc, Sofonías, Hageo, Zacarías, Malaquías, Mateo, Marcos, Lucas, Juan, Hechos, Romanos, 1 Corintios, 2 Corintios, Gálatas, Efesios, Filipenses, Colosenses, 1 Tesalonicenses, 2 Tesalonicenses, 1 Timoteo, 2 Timoteo, Tito, Filemón, Hebreos, Santiago, 1 Pedro, 2 Pedro, 1 Juan, 2 Juan, 3 Juan, Judas, Apocalipsis

Formato de respuesta exacto:
{
  "title": "Título detectado o null",
  "references": [
    {
      "book": "Nombre completo del libro en español",
      "chapter": 3,
      "verseStart": 16,
      "verseEnd": null
    }
  ],
  "strong": [
    { "code": "G26", "word": "ágape", "original": "ἀγάπη", "source": "Vine", "meaning": "amor incondicional" }
  ]
}

Además, detectá referencias al diccionario Strong: códigos explícitos (ej: "G26", "H2821", "Strong 3056", "strong G25") y palabras griegas/hebreas que el texto cite con su número. Ponelas en "strong" en el orden en que aparecen. Usá prefijo G para griego (Nuevo Testamento) y H para hebreo (Antiguo Testamento); si el texto da solo el número sin prefijo, deducilo por contexto o descartalo si dudás. NO inventes códigos: incluí solo los que el texto menciona.
También incluí en "strong" las palabras que el predicador explique a partir de su idioma original (griego o hebreo), aunque no cite ningún número. Ej: "la palabra griega ágape significa amor incondicional", "en hebreo shalom es plenitud". Para cada una dá lo que sepas: "word" (transliteración, ej: "ágape"), "original" (en caracteres griegos/hebreos, ej: "ἀγάπη") y "code" solo si estás seguro. El sistema buscará en el diccionario por código, palabra original y transliteración, así que cuanto más datos correctos des, mejor. No incluyas palabras que el texto no explique.
Si el predicador cita de qué diccionario toma la explicación (ej: "según Vine", "dice el Diccionario Strong", "Swanson", "Tuggy", "Chávez", "Barclay"), ponelo en "source" tal cual lo dice. Poné también en "meaning" un resumen breve (una frase) de la explicación que da el predicador sobre la palabra: el sistema la compara con cada diccionario instalado para mostrar primero el que coincide, aunque no lo nombre.
Formato de cada elemento de "strong": { "code": "G26", "word": "ágape", "original": "ἀγάπη", "source": "Vine", "meaning": "amor incondicional que se da sin esperar nada" } (todos los campos son opcionales, pero debe haber al menos uno de code, word u original). Si no hay ninguno, devolvé "strong": [].

Si no hay referencias bíblicas, devolvé un array vacío de references.
Si el texto está en otro idioma (inglés, portugués), traducí los nombres de los libros al español usando los nombres de la lista anterior.
Si el texto dice "Isaías 53" sin versículos específicos, asumí que es desde el versículo 1 hasta el final del capítulo (verseEnd: null).
Si detectás un rango como "Juan 3:16-21", poné verseStart: 16 y verseEnd: 21.`
