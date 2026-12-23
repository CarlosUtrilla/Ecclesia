import type { CSSProperties } from 'react'
import { BASE_PRESENTATION_HEIGHT } from '@/lib/themeConstants'

/** Duración del fundido del blur al ocultar/mostrar el texto. */
export const BLUR_FADE_MS = 450

/**
 * `blur` se configura en px a la altura de referencia y se escala como el resto
 * del tema: en px fijos, lo que se ve en el editor desaparece en 1080p.
 */
export function backgroundBlurStyle(
  blur: number,
  scaleFactor: number,
  { live = false, clear = false }: { live?: boolean; clear?: boolean } = {}
): CSSProperties {
  if (!(blur > 0)) return {}

  return {
    filter: `blur(${clear ? 0 : Number((blur * scaleFactor).toFixed(2))}px)`,
    // Agranda lo justo para sacar de cuadro los bordes translúcidos (2 × blur por lado).
    transform: `scale(${Math.max(1.06, 1 + (4 * blur) / BASE_PRESENTATION_HEIGHT)})`,
    transformOrigin: 'center',
    ...(live ? { transition: `filter ${BLUR_FADE_MS}ms ease-in-out`, willChange: 'filter' } : {})
  }
}
