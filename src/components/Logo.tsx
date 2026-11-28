import { useState } from 'react'
import { business } from '../config/business'

/**
 * Shows the original brand logo unaltered when the file is present at
 * business.logoPath; otherwise a plain text wordmark (no invented artwork).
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
    <img
      src={business.logoPath}
      alt={business.name}
      className={`${className} w-auto object-contain`}
      onError={() => {
        setFailed(true)
      }}
    />
  )
}
