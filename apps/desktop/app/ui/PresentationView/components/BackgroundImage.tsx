interface BackgroundImageProps {
  url: string
  blur?: number
  /** Anima el blur a 0 (fondo nítido) sin perder el valor configurado. */
  clearBlur?: boolean
}

/** Duración del fundido del blur al ocultar/mostrar el texto. */
export const BLUR_FADE_MS = 450

/**
 * Fondo de imagen en `live`. Se pinta a opacidad plena desde el primer frame:
 * el desvanecido lo hace la capa de tema que envuelve a este componente
 * (`LiveThemeTransitionShell`). Con un fade propio anidado, la capa entrante
 * de un cross aparecia vacia durante medio segundo y se veia el fondo negro.
 */
export function BackgroundImage({ url, blur = 0, clearBlur = false }: BackgroundImageProps) {
  const hasBlur = blur > 0

  return (
    <img
      key={`img-${url}`}
      src={url}
      alt="Background"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        zIndex: 0,
        ...(hasBlur
          ? {
              filter: `blur(${clearBlur ? 0 : blur}px)`,
              transform: 'scale(1.06)',
              transformOrigin: 'center',
              transition: `filter ${BLUR_FADE_MS}ms ease-in-out`,
              willChange: 'filter'
            }
          : {})
      }}
    />
  )
}
