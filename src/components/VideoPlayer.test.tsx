import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { siteVideos } from '../config/siteImages'
import { VideoPlayer } from './VideoPlayer'

afterEach(cleanup)

describe('VideoPlayer', () => {
  it('shows only a lazy poster until the visitor presses play', () => {
    const { container } = render(<VideoPlayer video={siteVideos.preparationGuide} />)
    expect(container.querySelector('video')).toBeNull()
    const poster = container.querySelector('img')
    expect(poster?.getAttribute('src')).toBe(siteVideos.preparationGuide.poster)
    expect(poster?.getAttribute('loading')).toBe('lazy')
    expect(
      screen.getByRole('button', {
        name: 'Play video: making Ewa Agoyin at home with our sauce (1 min)',
      }),
    ).toBeDefined()
  })

  it('mounts a native-controls player on click, with no preloading', () => {
    const { container } = render(<VideoPlayer video={siteVideos.productDemo} />)
    fireEvent.click(screen.getByRole('button', { name: /Play video/ }))
    const video = container.querySelector('video')
    expect(video).not.toBeNull()
    expect(video?.hasAttribute('controls')).toBe(true)
    expect(video?.getAttribute('preload')).toBe('none')
    expect(video?.hasAttribute('autoplay')).toBe(false)
    expect(video?.getAttribute('src')).toBe(siteVideos.productDemo.src)
    expect(document.activeElement).toBe(video)
  })

  it('falls back to the poster and a direct link when the video cannot load', () => {
    const { container } = render(<VideoPlayer video={siteVideos.productDemo} />)
    fireEvent.click(screen.getByRole('button', { name: /Play video/ }))
    const video = container.querySelector('video')
    if (!video) throw new Error('video not mounted')
    fireEvent.error(video)
    expect(container.querySelector('video')).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('couldn’t load')
    expect(screen.getByRole('link', { name: 'Open the video file' }).getAttribute('href')).toBe(
      siteVideos.productDemo.src,
    )
  })
})
