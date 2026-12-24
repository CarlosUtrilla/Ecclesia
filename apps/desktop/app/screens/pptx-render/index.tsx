/**
 * Ruta que sólo carga la ventana offscreen de rasterizado de PPTX.
 *
 * Vive en el renderer porque `@aiden0z/pptx-renderer` pinta a DOM. No pinta
 * nada para el usuario: el proceso principal captura sus frames. Ver
 * `electron/main/pptxRenderer/pptxRenderWindow.ts`.
 */

import { useEffect, useRef } from 'react'
import { buildPresentation, parseZip, renderSlide } from '@aiden0z/pptx-renderer'
import type { PresentationData } from '@aiden0z/pptx-renderer'
import { PPTX_MARKER_CSS_COLOR } from '../../../electron/main/pptxRenderer/pptxRenderTypes'

type SlideHandle = ReturnType<typeof renderSlide>

/**
 * Espera a que las imágenes decodifiquen y deja el vídeo en su primer
 * fotograma; sin esto se capturan diapositivas a medio pintar.
 *
 * Lo que no consigue cargar se oculta: una imagen rota pinta el icono de
 * Chromium (un dibujo de una palmera) y acabaría proyectado. Pasa de verdad —
 * los layouts de PowerPoint pueden traer vídeos incrustados.
 */
async function settleMedia(root: HTMLElement): Promise<void> {
  const images = Array.from(root.querySelectorAll('img'))
  // Sin esto Chromium puede componer un frame con la imagen aún sin decodificar.
  for (const img of images) img.decoding = 'sync'
  await Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) return resolve()
          const done = () => resolve()
          img.addEventListener('load', done, { once: true })
          img.addEventListener('error', done, { once: true })
          // Un recurso que no responde no debe colgar la importación entera.
          setTimeout(done, 5000)
        })
    )
  )
  for (const img of images) {
    if (img.naturalWidth === 0) img.style.visibility = 'hidden'
  }

  const videos = Array.from(root.querySelectorAll('video'))
  await Promise.all(
    videos.map((video) => {
      // Estamos rasterizando un fotograma fijo: los controles nativos no pintan.
      video.controls = false
      video.muted = true
      return new Promise<void>((resolve) => {
        if (video.readyState >= 2) return resolve()
        const done = () => resolve()
        video.addEventListener('loadeddata', done, { once: true })
        video.addEventListener('error', done, { once: true })
        setTimeout(done, 5000)
      })
    })
  )
  for (const video of videos) {
    if (video.readyState < 2 && !video.poster) video.style.visibility = 'hidden'
  }
}

/** Corrige dos efectos que `@aiden0z/pptx-renderer` pinta mal (también en la 1.4.0). */
function fixPictureEffects(root: HTMLElement): void {
  // La máscara del reflejo se voltea con él: si va hacia abajo, el reflejo
  // aparece separado de la imagen y con el degradado al revés.
  root.querySelectorAll<HTMLElement>('[style*="box-reflect"]').forEach((el) => {
    const reflect = el.style.getPropertyValue('-webkit-box-reflect')
    el.style.setProperty(
      '-webkit-box-reflect',
      reflect.replace(/linear-gradient\((?:to bottom, ?)?(?!to )/, 'linear-gradient(to top, ')
    )
  })

  // El relleno de una imagen con forma va en su caja rectangular y asoma por
  // las esquinas: se pasa al SVG, con la misma forma que recorta la imagen.
  root.querySelectorAll('clipPath[id^="picture-clip-"] > path').forEach((shape) => {
    const svg = shape.closest('svg')
    const box = svg?.parentElement
    if (!svg || !box?.style.backgroundColor) return
    const fill = shape.cloneNode() as SVGPathElement
    fill.setAttribute('fill', box.style.backgroundColor)
    svg.insertBefore(fill, svg.querySelector('g'))
    box.style.backgroundColor = ''
  })
}

function createMarker(): HTMLDivElement {
  const marker = document.createElement('div')
  marker.style.cssText = `width:100vw;height:100vh;background:${PPTX_MARKER_CSS_COLOR}`
  return marker
}

const nextPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

export default function PptxRenderHost() {
  const stageRef = useRef<HTMLDivElement>(null)
  const presRef = useRef<PresentationData | null>(null)
  const handleRef = useRef<SlideHandle | null>(null)

  useEffect(() => {
    // Ventana dedicada: se fuerza fondo blanco y sin márgenes para que el
    // frame capturado sea exactamente la diapositiva y el marcador ocupe todo.
    const { documentElement, body } = document
    documentElement.classList.remove('dark')
    // `index.html` pone `bg-background text-foreground font-sans` en el body.
    // Aquí estorban: `font-sans` sustituye la tipografía de la diapositiva y
    // cambia el ajuste de línea, y `bg-background` tiñe el fondo.
    body.className = ''
    documentElement.style.cssText = 'margin:0;padding:0;background:#fff;overflow:hidden'
    body.style.cssText = 'margin:0;padding:0;background:#fff;overflow:hidden;font-family:initial'
  }, [])

  useEffect(() => {
    const api = window.pptxRenderAPI
    if (!api) return

    const clearStage = () => {
      if (handleRef.current) {
        try {
          handleRef.current.dispose()
        } catch {
          // Un dispose fallido no debe impedir seguir con la diapositiva siguiente.
        }
        handleRef.current = null
      }
      if (stageRef.current) stageRef.current.innerHTML = ''
    }

    const offLoad = api.onLoad(async (bytes) => {
      try {
        const view = new Uint8Array(bytes)
        const files = await parseZip(
          view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength)
        )
        const pres = buildPresentation(files, {})
        presRef.current = pres
        api.sendLoaded({
          ok: true,
          width: pres.width,
          height: pres.height,
          slides: pres.slides.map((slide, index) => ({ index, hidden: !!slide.hidden }))
        })
      } catch (err) {
        api.sendLoaded({ ok: false, error: err instanceof Error ? err.message : String(err) })
      }
    })

    const offMarker = api.onMarker(async () => {
      clearStage()
      const stage = stageRef.current
      if (!stage) return
      // Bloque con tamaño real: un absolute dentro de un `#stage` de altura 0
      // lo recorta el `overflow: hidden` del body y el marcador no llega a pintarse.
      stage.appendChild(createMarker())
      await nextPaint()
      api.sendMarkered()
    })

    const offRender = api.onRenderSlide(async (index) => {
      const nodeErrors: string[] = []
      try {
        clearStage()
        const stage = stageRef.current
        const pres = presRef.current
        if (!stage || !pres) throw new Error('La ventana de rasterizado no tiene presentación cargada')

        const handle = renderSlide(pres, pres.slides[index], {
          onNodeError: (nodeId, error) => nodeErrors.push(`${nodeId}: ${error}`)
        })
        handleRef.current = handle
        // El marcador tapa la diapositiva hasta que esté completa: el proceso
        // principal captura en cuanto deja de verlo, aunque falten imágenes.
        const cover = createMarker()
        cover.style.position = 'fixed'
        cover.style.inset = '0'
        cover.style.zIndex = '2147483647'
        stage.append(cover, handle.element)

        await handle.ready
        fixPictureEffects(stage)
        await settleMedia(stage)
        if (document.fonts?.ready) await document.fonts.ready
        await nextPaint()
        cover.remove()
        await nextPaint()

        api.sendRendered({ index, nodeErrors })
      } catch (err) {
        api.sendRendered({
          index,
          nodeErrors,
          fatal: err instanceof Error ? err.message : String(err)
        })
      }
    })

    window.electron?.ipcRenderer?.send('pptx-render:ready')

    return () => {
      offLoad()
      offMarker()
      offRender()
      clearStage()
    }
  }, [])

  return <div ref={stageRef} style={{ position: 'relative', transformOrigin: 'top left' }} />
}
