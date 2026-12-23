import { describe, expect, it } from 'vitest'
import { backgroundBlurStyle } from './backgroundBlurStyle'

describe('backgroundBlurStyle', () => {
  it('debería escalar el blur con la altura de la pantalla', () => {
    expect(backgroundBlurStyle(2, 1).filter).toBe('blur(2px)')
    expect(backgroundBlurStyle(2, 1080 / 320).filter).toBe('blur(6.75px)')
  })

  it('debería agrandar más el fondo con blurs altos para ocultar los bordes', () => {
    expect(backgroundBlurStyle(2, 1).transform).toBe('scale(1.06)')
    expect(backgroundBlurStyle(24, 1).transform).toBe('scale(1.3)')
  })

  it('debería quitar solo el blur, sin zoom, al limpiar', () => {
    const style = backgroundBlurStyle(24, 3, { live: true, clear: true })
    expect(style.filter).toBe('blur(0px)')
    expect(style.transform).toBe('scale(1.3)')
  })

  it('no debería aplicar estilos sin blur', () => {
    expect(backgroundBlurStyle(0, 3)).toEqual({})
  })
})
