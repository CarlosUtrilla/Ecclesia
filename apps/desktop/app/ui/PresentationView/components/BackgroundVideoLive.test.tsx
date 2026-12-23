// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BackgroundVideoLive } from './BackgroundVideoLive'

const setup = (shouldLoop: boolean, loopStart: number, loopEnd: number | null = null) => {
  const { container } = render(
    <BackgroundVideoLive
      videoUrl="/video.mp4"
      fallbackUrl={null}
      shouldLoop={shouldLoop}
      loopStart={loopStart}
      loopEnd={loopEnd}
      isVideoLoaded
      hasError={false}
      onVideoLoaded={() => {}}
      onVideoError={() => {}}
    />
  )
  const video = container.querySelector('video')!
  const play = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(video, 'duration', { value: 10 })
  Object.defineProperty(video, 'currentTime', { value: 10, writable: true })
  video.play = play
  return { video, play }
}

describe('BackgroundVideoLive', () => {
  it('debería usar el loop nativo cuando el bucle empieza en 0', () => {
    expect(setup(true, 0).video.loop).toBe(true)
  })

  it.each([
    [3, 3],
    [15, 0]
  ])('al terminar con inicio %d debería repetir desde %d', (loopStart, expected) => {
    const { video, play } = setup(true, loopStart)
    expect(video.loop).toBe(false)
    fireEvent.ended(video)
    expect(video.currentTime).toBe(expected)
    expect(play).toHaveBeenCalledOnce()
  })

  it('debería cortar en el fin del bucle sin esperar al final del video', async () => {
    const { video, play } = setup(true, 3, 7.25)
    Object.defineProperty(video, 'paused', { value: false })
    video.currentTime = 7.2
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(play).not.toHaveBeenCalled()
    video.currentTime = 7.25
    await vi.waitFor(() => expect(video.currentTime).toBe(3))
  })

  it('no debería repetir si el bucle está desactivado', () => {
    const { video, play } = setup(false, 3)
    fireEvent.ended(video)
    expect(play).not.toHaveBeenCalled()
  })
})
