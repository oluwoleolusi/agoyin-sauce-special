import { Link, useLocation } from 'react-router'
import { Wordmark } from '../components/Brand'
import { buttonClasses } from '../components/buttonClasses'
import { business, confirmedSocialLinks, whatsappLink } from '../config/business'
import { NewsletterForm } from '../features/marketing/NewsletterForm'

const columns = [
  {
    title: 'Shop',
    links: [
      { to: '/shop', label: 'All products' },
      { to: '/shop?category=sauce', label: 'Sauce' },
      { to: '/shop?category=bundles', label: 'Bundles' },
      { to: '/wholesale', label: 'Wholesale' },
    ],
  },
  {
    title: 'Help',
    links: [
      { to: '/faq', label: 'FAQ' },
      { to: '/delivery', label: 'Delivery & payment' },
      { to: '/returns', label: 'Returns & refunds' },
      { to: '/contact', label: 'Contact us' },
      { to: '/account', label: 'Your account' },
    ],
  },
  {
    title: 'About',
    links: [
      { to: '/about', label: 'Our story' },
      { to: '/privacy', label: 'Privacy Policy' },
      { to: '/terms', label: 'Terms & Conditions' },
    ],
  },
]

const link = 'text-cream/75 transition-colors hover:text-cream'

/**
 * Full footer (contact promotion, large wordmark) on the homepage and About;
 * minimal on checkout, so nothing pulls attention from the order; compact
 * everywhere else, where the page already carries its own contact actions.
 */
type FooterVariant = 'full' | 'compact' | 'minimal'

function footerVariant(pathname: string): FooterVariant {
  if (pathname === '/' || pathname === '/about') return 'full'
  if (pathname === '/checkout') return 'minimal'
  return 'compact'
}

// These pages end with their own contact call to action.
const hasOwnContactCta = ['/faq', '/contact', '/wholesale']

/** Compact newsletter sign-up; the homepage has its own full section instead. */
function FooterNewsletter() {
  const { pathname } = useLocation()
  if (pathname === '/') return null
  return (
    <div className="mt-8 max-w-md">
      <p className="mb-3 font-semibold text-cream">Get news and offers by email</p>
      <NewsletterForm source="footer" compact />
    </div>
  )
}

function Copyright() {
  return (
    <>
      © {new Date().getFullYear()} {business.name}. All rights reserved.
    </>
  )
}

function LinkColumns({ compact }: { compact: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 sm:gap-10">
      {columns.map((col) => (
        <div key={col.title}>
          <p className="eyebrow text-gold">{col.title}</p>
          <ul className={`text-[0.95rem] ${compact ? 'mt-3 space-y-2' : 'mt-5 space-y-3'}`}>
            {col.links.map((l) => (
              <li key={l.to}>
                <Link to={l.to} className={link}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

export function SiteFooter() {
  const { pathname } = useLocation()
  const variant = footerVariant(pathname)
  const whatsapp = whatsappLink('Hello Agoyin Sauce Special')

  if (variant === 'minimal') {
    return (
      <footer className="mt-auto border-t border-ink/10 bg-cream">
        <div className="container-page flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-6 text-sm text-ink-muted">
          <p>
            <Copyright />
          </p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {[
              { to: '/contact', label: 'Help' },
              { to: '/returns', label: 'Returns & refunds' },
              { to: '/privacy', label: 'Privacy' },
              { to: '/terms', label: 'Terms' },
            ].map((l) => (
              <li key={l.to}>
                <Link to={l.to} className="underline-offset-4 hover:text-ink hover:underline">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </footer>
    )
  }

  if (variant === 'compact') {
    return (
      <footer className="on-dark mt-auto bg-ink text-cream">
        <div className="container-page grid gap-10 py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
          <div>
            <p className="text-2xl leading-none text-cream">
              <Wordmark />
            </p>
            {whatsapp && !hasOwnContactCta.includes(pathname) && (
              <p className="mt-4 text-[0.95rem] text-cream/75">
                Questions?{' '}
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-cream underline decoration-gold underline-offset-4"
                >
                  Message us on WhatsApp
                </a>
              </p>
            )}
            <FooterNewsletter />
          </div>
          <LinkColumns compact />
        </div>
        <div className="border-t border-cream/10">
          <p className="container-page py-5 text-sm text-cream/70">
            <Copyright />
          </p>
        </div>
      </footer>
    )
  }

  return (
    <footer className="on-dark mt-auto bg-ink text-cream">
      <div className="container-page grid gap-12 pt-16 pb-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)] lg:gap-20 lg:pt-20">
        <div>
          <p className="mb-6 text-3xl leading-none text-cream sm:text-4xl">
            <Wordmark />
          </p>
          <p className="max-w-md text-title font-semibold text-cream">
            Questions about an order, or cooking for a crowd?{' '}
            <span className="accent text-gold">We’re here.</span>
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            {whatsapp && (
              <a
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
                className={buttonClasses('primary', 'md')}
              >
                Chat on WhatsApp
              </a>
            )}
            <Link to="/contact" className={buttonClasses('outline-light', 'md')}>
              Contact us
            </Link>
          </div>
          <ul className="mt-8 space-y-1.5 text-[0.95rem]">
            {business.supportPhone && (
              <li>
                <a href={`tel:${business.supportPhone.replace(/\s/g, '')}`} className={link}>
                  {business.supportPhone}
                </a>
              </li>
            )}
            {business.supportEmail && (
              <li>
                <a href={`mailto:${business.supportEmail}`} className={`break-all ${link}`}>
                  {business.supportEmail}
                </a>
              </li>
            )}
            {confirmedSocialLinks().map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer" className={link}>
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
          <FooterNewsletter />
        </div>
        <LinkColumns compact={false} />
      </div>

      <div className="border-t border-cream/10">
        <p className="container-page py-6 text-sm text-cream/70">
          <Copyright />
        </p>
      </div>
    </footer>
  )
}
