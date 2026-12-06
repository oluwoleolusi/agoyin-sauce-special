import { ButtonLink } from '../components/Button'
import { SiteImg } from '../components/SiteImg'
import { siteImages } from '../config/siteImages'

export function NotFoundPage() {
  return (
    <section className="container-page grid flex-1 items-center gap-12 py-16 sm:py-24 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div>
        <p className="text-mega font-extrabold tracking-tighter text-brand" aria-hidden="true">
          404
        </p>
        <h1 className="mt-4 text-headline">Page not found</h1>
        <p className="mt-4 max-w-md text-lg text-ink-muted">
          The page you requested does not exist. It may have moved, or the link may be mistyped.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink to="/" size="lg">
            Return to the homepage
          </ButtonLink>
          <ButtonLink to="/shop" variant="secondary" size="lg">
            Shop all products
          </ButtonLink>
        </div>
      </div>
      <SiteImg
        image={siteImages.servingSquare}
        sizes="(min-width: 768px) 40vw, 80vw"
        className="mx-auto aspect-square w-full max-w-md rounded-full object-cover"
      />
    </section>
  )
}
