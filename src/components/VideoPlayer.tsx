import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { SiteVideo } from '../config/siteImages'

/**
 * Click-to-play video. Until the visitor presses play, only the (lazy) poster
 * image loads: no <video> element exists, so no video bytes are requested.
 * Playback then uses the browser's native controls.
 */
export function VideoPlayer({ video, className = '' }: { video: SiteVideo; className?: string }) {
  const [state, setState] = useState<'idle' | 'playing' | 'error'>('idle')
  const ref = useRef<HTMLVideoElement>(null)

  function play() {
    // Mount the player synchronously so play() runs inside the click, which
    // lets mobile browsers (iOS in particular) start playback with sound.
    flushSync(() => {
      setState('playing')
    })
    const el = ref.current
    if (!el) return
    el.focus()
    // If the browser blocks playback (or play() is unsupported), the native controls remain.
    try {
      el.play().catch(() => undefined)
    } catch {
      // Nothing to do: the visitor can press play in the controls.
    }
  }

  const poster = (
    <img
      src={video.poster}
      alt=""
      width={video.width}
      height={video.height}
      loading="lazy"
      decoding="async"
      className="size-full object-cover"
    />
  )

  return (
    <div
      className={`relative aspect-[9/16] overflow-hidden rounded-[var(--radius-card)] bg-ink ${className}`}
    >
      {state === 'idle' && (
        <button
          type="button"
          onClick={play}
          aria-label={`Play video: ${video.title} (${video.durationLabel})`}
          className="group absolute inset-0 cursor-pointer"
        >
          {poster}
          <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
            <span className="grid size-16 place-items-center rounded-full bg-brand text-white shadow-lg transition-colors group-hover:bg-brand-deep">
              <svg viewBox="0 0 24 24" className="ml-1 size-7" fill="currentColor">
                <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
              </svg>
            </span>
          </span>
          <span
            aria-hidden="true"
            className="absolute bottom-3 left-3 rounded-full bg-ink/80 px-3 py-1 text-xs font-semibold text-white"
          >
            {video.durationLabel}
          </span>
        </button>
      )}
      {state === 'playing' && (
        <video
          ref={ref}
          src={video.src}
          poster={video.poster}
          width={video.width}
          height={video.height}
          controls
          playsInline
          // Focus moves here from the play button, which unmounts on click.
          tabIndex={0}
          preload="none"
          className="size-full bg-ink object-contain"
          onError={() => {
            setState('error')
          }}
        >
          Your browser can’t play this video.{' '}
          <a href={video.src} className="underline">
            Open the video file
          </a>
          .
        </video>
      )}
      {state === 'error' && (
        <>
          {poster}
          <div
            role="alert"
            className="absolute inset-x-3 bottom-3 rounded-xl bg-white/95 p-3 text-sm text-ink"
          >
            This video couldn’t load.{' '}
            <a href={video.src} className="font-semibold underline">
              Open the video file
            </a>
          </div>
        </>
      )}
    </div>
  )
}
