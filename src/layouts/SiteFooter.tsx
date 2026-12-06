import { Link } from 'react-router'
import { Spark } from '../components/Brand'
import { buttonClasses } from '../components/buttonClasses'
import { business, confirmedSocialLinks, whatsappLink } from '../config/business'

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

export function SiteFooter() {
  const whatsapp = whatsappLink('Hello Agoyin Sauce Special')
  return (
    <footer className="on-dark mt-auto overflow-hidden bg-ink text-cream">
      <div className="container-page grid gap-12 pt-16 pb-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)] lg:gap-20 lg:pt-20">
        <div>
          <p className="max-w-md text-title font-bold text-cream">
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
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
          {columns.map((col) => (
            <div key={col.title}>
              <p className="eyebrow text-gold">{col.title}</p>
              <ul className="mt-5 space-y-3 text-[0.95rem]">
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
      </div>

      {/* The name as type (the logo itself is never altered). */}
      <div aria-hidden="true" className="container-page select-none">
        <p className="flex items-center gap-[0.12em] text-[clamp(1.9rem,9.2vw,9.5rem)] leading-[0.85] font-extrabold tracking-[-0.05em] whitespace-nowrap text-cream">
          Agoyin
          <span className="accent text-brand">Sauce</span>
          Special
          <Spark className="ml-[0.08em] size-[0.42em] shrink-0 text-gold" />
        </p>
      </div>

      <div className="mt-8 border-t border-cream/10">
        <p className="container-page py-6 text-sm text-cream/70">
          © {new Date().getFullYear()} {business.name}. Prices in Nigerian naira. Delivery is
          charged separately.
        </p>
      </div>
    </footer>
  )
}
