import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-3 px-4 py-16">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-ink-muted">The page you requested does not exist.</p>
      <Link to="/" className="text-brand underline underline-offset-4">
        Return to the homepage
      </Link>
    </section>
  )
}
