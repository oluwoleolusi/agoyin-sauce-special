import { useState } from 'react'
import { business } from '../config/business'

/**
 * Christmas: the owner-supplied Santa-hat logo (public/brand/logo-christmas.webp)
 * replaces the original everywhere. Set to false after Christmas to show the
 * original again; neither asset is touched by the switch.
 */
const CHRISTMAS_LOGO = true as boolean

/**
 * Shows the original brand logo unaltered (resized copies of the master at
 * business.logoPath); otherwise a plain text wordmark (no invented artwork).
 */
export function Logo({ className = 'h-10' }: { className?: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <span className="font-display text-lg leading-none font-semibold text-ink sm:text-xl">
        Agoyin <span className="text-brand">Sauce</span> Special
      </span>
    )
  }
  if (CHRISTMAS_LOGO) {
    return (
      // Keeps the original logo's square footprint: the emblem fills it exactly (the circle is
      // 1/1.184 of the trimmed image's height) and the hat rises above, so no layout moves.
      <span className={`${className} relative inline-block aspect-square`}>
        <img
          src="/brand/logo-christmas-120.webp"
          srcSet="/brand/logo-christmas-120.webp 2x, /brand/logo-christmas-180.webp 3x"
          width={108}
          height={120}
          alt={business.name}
          className="absolute bottom-0 left-0 h-[118.4%] w-auto max-w-none"
          onError={() => {
            setFailed(true)
          }}
        />
      </span>
    )
  }
  return (
    // Small derivatives of the unaltered logo (scripts/media/optimise-images.js),
    // instead of the 949 KB master, for a 40–48 px header mark.
    <img
      src="/brand/logo-96.png"
      srcSet="/brand/logo-96.png 2x, /brand/logo-144.png 3x"
      width={96}
      height={96}
      alt={business.name}
      className={`${className} w-auto object-contain`}
      onError={() => {
        setFailed(true)
      }}
    />
  )
}
