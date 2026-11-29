import { Link } from 'react-router'
import { business, confirmedSocialLinks, whatsappLink } from '../config/business'

export function SiteFooter() {
  const whatsapp = whatsappLink('Hello Agoyin Sauce Special')
  return (
    <footer className="mt-auto bg-ink text-white/80">
      <div className="container-page grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <p className="font-display text-2xl font-semibold text-white">
            Agoyin <span className="text-brand">Sauce</span> Special
          </p>
          <p className="mt-3 max-w-sm text-sm">
            Bringing authentic African cuisine to your table and helping preserve our food and
            culinary traditions.
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-white uppercase">Shop</p>
          <ul className="mt-4 space-y-2 text-sm">
            <li>
              <Link to="/shop" className="hover:text-white">
                All products
              </Link>
            </li>
            <li>
              <Link to="/wholesale" className="hover:text-white">
                Wholesale
              </Link>
            </li>
            <li>
              <Link to="/delivery" className="hover:text-white">
                Delivery &amp; payment
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-white uppercase">Help</p>
          <ul className="mt-4 space-y-2 text-sm">
            <li>
              <Link to="/contact" className="hover:text-white">
                Contact us
              </Link>
            </li>
            {whatsapp && (
              <li>
                <a href={whatsapp} target="_blank" rel="noreferrer" className="hover:text-white">
                  WhatsApp
                </a>
              </li>
            )}
            {business.supportPhone && (
              <li>
                <a
                  href={`tel:${business.supportPhone.replace(/\s/g, '')}`}
                  className="hover:text-white"
                >
                  {business.supportPhone}
                </a>
              </li>
            )}
            {business.supportEmail && (
              <li>
                <a href={`mailto:${business.supportEmail}`} className="break-all hover:text-white">
                  {business.supportEmail}
                </a>
              </li>
            )}
            <li>
              <Link to="/returns" className="hover:text-white">
                Returns &amp; refunds
              </Link>
            </li>
            <li>
              <Link to="/privacy" className="hover:text-white">
                Privacy Policy
              </Link>
            </li>
            <li>
              <Link to="/terms" className="hover:text-white">
                Terms &amp; Conditions
              </Link>
            </li>
            {confirmedSocialLinks().map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer" className="hover:text-white">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="container-page py-5 text-xs text-white/60">
          © {new Date().getFullYear()} {business.name}. Prices in Nigerian naira. Delivery is
          charged separately.
        </p>
      </div>
    </footer>
  )
}
