import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { buttonClasses } from '../components/buttonClasses'
import { PageHeader } from '../components/PageHeader'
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
          <p>
            No. You can always check out as a guest. An account lets you see your orders in one
            place.
          </p>
        ),
      },
      {
        q: 'Why do some products ask me to choose a bean type?',
        a: (
          <p>
            Some products need a choice, such as the bean type (Oloyin (Honey) Beans or Drum Beans),
            which is recorded with your order.
          </p>
        ),
      },
      {
        q: 'What is Kitchen Power?',
        a: (
          <>
            <p>
              Our Ewa Agoyin sauce sold by the litre: minimum 4 litres, in whole litres. It is made
              to order. Production takes 3–5 working days after payment is confirmed, and delivery
              starts once production is complete. Delivery time is additional.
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
              Delivery is charged separately from product prices and shown before you pay. Where we
              cannot price delivery online, we will give you a quote first.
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
            <p>Delivery times are estimates, not guarantees, until we confirm dispatch.</p>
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
            Online payments are processed securely by Paystack. Pay on Delivery is offered where
            your delivery location qualifies (currently Lagos, Mowe and Redemption Camp), for guests
            and account holders alike. No account is needed.
          </p>
        ),
      },
      {
        q: 'Can I pay on delivery for Kitchen Power?',
        a: (
          <p>
            No. Kitchen Power is online payment only. Pay on Delivery is not available for any order
            that includes Kitchen Power, even if other items in the order would qualify.
          </p>
        ),
      },
      {
        q: 'Can I change a Pay on Delivery order at the door?',
        a: (
          <p>
            Pay on Delivery orders must be paid in full when they arrive. Once an order has been
            dispatched, quantities cannot be reduced and products cannot be exchanged at the door.
            If you need to change your order, please contact us before it is dispatched.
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
          <p>
            You can cancel your order at any time before it is dispatched, and you will receive a
            full refund of anything you have paid. Contact us with your order number to cancel.
          </p>
        ),
      },
      {
        q: 'What if my order arrives damaged?',
        a: (
          <>
            <p>
              If a product arrives damaged, we will replace it. Please contact us and send a photo
              or video showing the damage, with your order number, so we can arrange the
              replacement.
            </p>
            {more('/returns', 'Read the Returns & refunds policy')}
          </>
        ),
      },
      {
        q: 'What if you send the wrong item?',
        a: (
          <p>
            If we make a mistake and send the wrong item, we will collect it and deliver the correct
            item to you. You will not pay anything to put our mistake right.
          </p>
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
            Ingredients, shelf life and storage instructions are shown on each product page. Please
            follow the storage instructions. If you have an allergy or dietary concern, check the
            ingredients and contact us before ordering if you have questions.
          </p>
        ),
      },
      {
        q: 'How do I prepare the sauce?',
        a: (
          <p>
            Heat a pan and add palm oil or Spicy Ewa Agoyin Oil. Reduce the heat to low, add the
            sauce, stir and heat for about one minute.
          </p>
        ),
      },
      {
        q: 'Do you supply businesses?',
        a: (
          <>
            <p>
              Restaurants, stores, caterers and event organisers can buy in larger quantities with a
              business account. Business applications are opening soon; in the meantime, get in
              touch to discuss your requirements.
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
      <PageHeader
        eyebrow="FAQ"
        title={
          <>
            Questions, <span className="accent">answered</span>
          </>
        }
        tone="red"
      >
        Ordering, delivery, payment and returns, in short. The full details are in our customer
        policies.
      </PageHeader>
      <div className="container-page grid gap-12 py-14 sm:py-20 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-20">
        <nav aria-label="FAQ topics" className="lg:sticky lg:top-28 lg:self-start">
          <p className="eyebrow text-brand-deep">Topics</p>
          <ul className="mt-4 flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            {groups.map((g) => (
              <li key={g.id}>
                <a
                  href={`#${g.id}`}
                  className="block rounded-full px-4 py-2 text-[0.95rem] font-bold text-ink transition-colors hover:bg-stone lg:rounded-xl"
                >
                  {g.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="max-w-3xl space-y-14">
          {groups.map((g) => (
            <section
              key={g.id}
              id={g.id}
              aria-labelledby={`${g.id}-title`}
              className="scroll-mt-28"
            >
              <h2 id={`${g.id}-title`} className="text-headline">
                {g.title}
              </h2>
              <div className="mt-6 border-t-2 border-ink">
                {g.items.map((item) => (
                  <details key={item.q} className="group border-b-2 border-ink/10">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-bold text-ink marker:content-none hover:text-brand-deep [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <span
                        aria-hidden="true"
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-stone text-xl transition-transform group-open:rotate-45 group-open:bg-brand group-open:text-cream"
                      >
                        +
                      </span>
                    </summary>
                    <div className="prose-brand space-y-3 pb-6 text-lg">{item.a}</div>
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
