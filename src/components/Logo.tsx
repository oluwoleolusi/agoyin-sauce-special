import { useState } from 'react'
import { business } from '../config/business'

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
