/**
 * primary: tomato red, the main action. dark: charcoal. secondary: outlined on
 * light grounds. light / outline-light: for charcoal, red and cocoa grounds.
 */
export type Variant =
  'primary' | 'dark' | 'secondary' | 'light' | 'outline-light' | 'ghost' | 'danger'
export type Size = 'md' | 'lg' | 'sm'

const base =
  'inline-flex items-center justify-center gap-2 rounded-full text-center font-semibold tracking-[-0.01em] transition-[background-color,border-color,color,transform] duration-200 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0'

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-deep',
  dark: 'bg-ink text-cream hover:bg-brand',
  secondary: 'border-2 border-ink/80 text-ink hover:border-ink hover:bg-ink hover:text-cream',
  light: 'bg-cream text-ink hover:bg-gold',
  'outline-light':
    'border-2 border-cream/70 text-cream hover:border-cream hover:bg-cream hover:text-ink',
  ghost: 'text-ink hover:bg-stone',
  danger: 'border-2 border-brand/50 text-brand-deep hover:bg-brand-tint',
}

const sizes: Record<Size, string> = {
  sm: 'min-h-9 px-4 text-sm',
  md: 'min-h-11 px-6 text-[0.95rem]',
  lg: 'min-h-13 px-8 text-base',
}

export function buttonClasses(variant: Variant = 'primary', size: Size = 'md', extra = ''): string {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`.trim()
}
