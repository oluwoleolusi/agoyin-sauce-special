import type { ReactNode } from 'react'
import { PageHeader } from '../components/PageHeader'
import { Link } from 'react-router'
import { buttonClasses } from '../components/buttonClasses'
import { deliveryPolicy, whatsappLink } from '../config/business'

/**
 * Every answer restates wording already published and approved elsewhere on
 * the site (Delivery, Returns & refunds, Terms, Account, product data), and
 * links to its source. Do not add answers that are not backed by an approved
 * policy or owner decision.
 */
interface Faq {
  q: string
  a: ReactNode
}

const more = (to: string, label: string) => (
  <p>
    <Link to={to}>{label}</Link>
  </p>
)

const groups: { id: string; title: string; items: Faq[] }[] = [
  {
    id: 'ordering',
    title: 'Ordering',
    items: [
      {
        q: 'Do I need an account to order?',
        a: (
          <p>No. You can check out as a guest. An account lets you see your orders in one place.</p>
        ),
      },
      {
        q: 'Why do some products ask me to choose a bean type?',
        a: (
          <p>
            Some products that include beans come in a choice of Oloyin (Honey) Beans or Drum Beans.
            Your choice is recorded with your order.
          </p>
        ),
      },
      {
        q: 'What is Kitchen Power?',
        a: (
          <>
            <p>
              Our Ewa Agoyin sauce sold by the litre, from 4 litres in whole litres. It is made to
              order: production takes 3–5 working days after payment is confirmed, and delivery time
              is in addition to that.
            </p>
            {more('/products/kitchen-power-sauce-by-the-litre', 'See Kitchen Power')}
          </>
        ),
      },
    ],
  },
  {
    id: 'delivery',
    title: 'Delivery',
    items: [
      {
        q: 'How much is delivery?',
        a: (
          <>
            <p>
              Delivery is charged separately and shown at checkout before you pay. Where we cannot
              price it online, we quote you first.
            </p>
            {more('/delivery', 'See delivery fees')}
          </>
        ),
      },
      {
        q: 'How long does delivery take?',
        a: (
          <>
            <ul className="space-y-1">
              {deliveryPolicy.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p>These are estimates until we confirm dispatch.</p>
          </>
        ),
      },
    ],
  },
  {
    id: 'payment',
    title: 'Payment',
    items: [
      {
        q: 'How can I pay?',
        a: (
          <p>
            Online, securely through Paystack. Pay on Delivery is also available for eligible orders
            delivered in Lagos, Mowe and Redemption Camp. No account is needed for either.
          </p>
        ),
      },
      {
        q: 'Can I pay on delivery for Kitchen Power?',
        a: (
          <p>
            No. Kitchen Power is online payment only, so Pay on Delivery is not available for any
            order that includes it.
          </p>
        ),
      },
      {
        q: 'Can I change a Pay on Delivery order at the door?',
        a: (
          <p>
            No. Pay on Delivery orders are paid in full on arrival, and quantities cannot be reduced
            or products exchanged at the door. Contact us before dispatch if you need a change.
          </p>
        ),
      },
    ],
  },
  {
    id: 'returns',
    title: 'Cancellations & returns',
    items: [
      {
        q: 'Can I cancel my order?',
        a: (
          <>
            <p>
              Yes, before it is dispatched. Contact us with your order number, and we refund what
              you have paid. After dispatch, you can keep the order or return it; the Returns policy
              explains how refunds work then.
            </p>
            {more('/returns', 'Read the Returns & refunds policy')}
          </>
        ),
      },
      {
        q: 'What if my order arrives damaged?',
        a: (
          <>
            <p>
              Contact us with your order number and a photo or video of the damage, and we replace
              the damaged product.
            </p>
            {more('/returns', 'Read the Returns & refunds policy')}
          </>
        ),
      },
      {
        q: 'What if you send the wrong item?',
        a: (
          <>
            <p>
              Contact us with your order number. We collect the wrong item and deliver the right
              one, at our cost.
            </p>
            {more('/returns', 'Read the Returns & refunds policy')}
          </>
        ),
      },
    ],
  },
  {
    id: 'products',
    title: 'Products',
    items: [
      {
        q: 'Where can I find ingredients, shelf life and storage?',
        a: (
          <p>
            On each product page. If you have an allergy or dietary concern, check the ingredients
            and contact us before ordering.
          </p>
        ),
      },
      {
        q: 'How do I prepare the sauce?',
        a: (
          <p>
            Heat a pan and add palm oil or Spicy Ewa Agoyin Oil. Reduce the heat to low, add the
            sauce, then stir and heat for about one minute.
          </p>
        ),
      },
      {
        q: 'Do you supply businesses?',
        a: (
          <>
            <p>
              Business accounts are not open yet. You can order Kitchen Power, our sauce by the
              litre, now; for anything else, message us with what you need.
            </p>
            {more('/wholesale', 'About wholesale')}
          </>
        ),
      },
    ],
  },
]

export function FaqPage() {
  const whatsapp = whatsappLink('Hello, I have a question.')
  return (
    <>
      <PageHeader eyebrow="FAQ" title="Questions answered" tone="red" size="sm" />
      <div className="container-page grid gap-12 pt-8 pb-14 sm:pt-10 sm:pb-20 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-16">
        <nav aria-label="FAQ topics" className="lg:sticky lg:top-28 lg:self-start">
          <p className="eyebrow text-brand-deep">Topics</p>
          <ul className="mt-4 flex flex-wrap gap-x-2 gap-y-2.5 lg:flex-col lg:gap-1">
            {groups.map((g) => (
              <li key={g.id}>
                <a
                  href={`#${g.id}`}
                  className="block rounded-full border border-ink/15 px-4 py-2 text-[0.95rem] font-semibold text-ink transition-colors hover:bg-stone lg:rounded-xl lg:border-transparent"
                >
                  {g.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="max-w-3xl space-y-12 lg:space-y-10">
          {groups.map((g) => (
            <section
              key={g.id}
              id={g.id}
              aria-labelledby={`${g.id}-title`}
              className="scroll-mt-28"
            >
              <h2 id={`${g.id}-title`} className="eyebrow text-brand-deep">
                {g.title}
              </h2>
              <div className="mt-4 border-t border-ink/20">
                {g.items.map((item) => (
                  <details key={item.q} className="group border-b border-ink/15">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-lg font-semibold text-ink marker:content-none hover:text-brand-deep [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <span
                        aria-hidden="true"
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-stone text-xl transition-transform group-open:rotate-45 group-open:bg-brand group-open:text-cream"
                      >
                        +
                      </span>
                    </summary>
                    <div className="prose-brand space-y-3 pb-5">{item.a}</div>
                  </details>
                ))}
              </div>
            </section>
          ))}
          <div className="on-dark rounded-[2rem] bg-ink p-8 text-cream sm:p-10">
            <h2 className="text-title text-cream">Still have a question?</h2>
            <p className="mt-3 text-lg text-cream/80">
              Message us, and include your order number if it is about an order.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {whatsapp && (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClasses('primary', 'lg')}
                >
                  Chat on WhatsApp
                </a>
              )}
              <Link to="/contact" className={buttonClasses('outline-light', 'lg')}>
                Contact us
              </Link>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
