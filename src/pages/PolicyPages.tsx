import { useState } from 'react'
import { Link, NavLink, useSearchParams } from 'react-router'
import { Button } from '../components/Button'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { business } from '../config/business'
import { callRpc, supabase } from '../lib/supabase'

/**
 * PRELIMINARY DRAFTS. The Privacy Policy and Terms below were drafted from the
 * business's actual operations and the owner's approved policies (see
 * docs/DECISIONS.md). They have NOT been reviewed by a Nigerian lawyer and
 * must not be presented as final or lawyer-approved. Update DRAFT_DATE and the
 * banner when the reviewed versions are published.
 */
export const POLICY_DRAFT_DATE = '29 November 2026'

function DraftBanner() {
  return (
    <Notice tone="warning" title="Preliminary draft">
      This document is a preliminary draft published while it is reviewed under Nigerian law,
      including the Nigeria Data Protection Act 2023. It has not yet been finalised by a lawyer and
      may change. Draft dated {POLICY_DRAFT_DATE}.
    </Notice>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t-2 border-ink pt-8">
      <h2 className="text-title">{title}</h2>
      {children}
    </section>
  )
}

function ContactLines() {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {business.supportPhone && <li>Phone and WhatsApp: {business.supportPhone}</li>}
      {business.supportEmail && (
        <li>
          Email:{' '}
          <a className="underline" href={`mailto:${business.supportEmail}`}>
            {business.supportEmail}
          </a>
        </li>
      )}
    </ul>
  )
}

const policyLinks = [
  { to: '/delivery', label: 'Delivery & payment' },
  { to: '/returns', label: 'Returns & refunds' },
  { to: '/privacy', label: 'Privacy Policy' },
  { to: '/terms', label: 'Terms & Conditions' },
  { to: '/faq', label: 'FAQ' },
]

/** Policy text beside a short list of the other customer policies. */
function PolicyBody({ children }: { children: React.ReactNode }) {
  return (
    <div className="container-page grid gap-12 py-14 sm:py-20 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-20">
      <nav aria-label="Policies" className="lg:sticky lg:top-28 lg:self-start">
        <p className="eyebrow text-brand-deep">Customer information</p>
        <ul className="mt-4 flex flex-wrap gap-2 lg:flex-col lg:gap-1">
          {policyLinks.map((l) => (
            <li key={l.to}>
              <NavLink
                to={l.to}
                className={({ isActive }) =>
                  `block rounded-full px-4 py-2 text-[0.95rem] font-bold transition-colors lg:rounded-xl ${isActive ? 'bg-ink text-cream' : 'text-ink hover:bg-stone'}`
                }
              >
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="prose-brand max-w-3xl space-y-10 text-lg [&_li]:leading-relaxed">
        {children}
      </div>
    </div>
  )
}

export function PrivacyPage() {
  return (
    <>
      <PageHeader eyebrow="Policies" title="Privacy Policy" tone="stone" size="md">
        How {business.name} collects, uses and protects your personal information.
      </PageHeader>
      <PolicyBody>
        <DraftBanner />

        <Section title="Who we are">
          <p>
            {business.name} sells Ewa Agoyin sauce, beans and oil online and delivers within
            Nigeria. We are responsible for the personal information described in this policy. You
            can contact us at any time:
          </p>
          <ContactLines />
        </Section>

        <Section title="Information we collect when you order">
          <ul className="list-disc space-y-1 pl-5">
            <li>Your name, email address and phone number.</li>
            <li>
              Your delivery address, state and area, delivery notes and, for waybill deliveries, the
              terminal or park where you will collect your order.
            </li>
            <li>What you ordered, including choices such as bean type, prices and totals.</li>
            <li>
              Payment status and payment references. Card and bank details are entered on Paystack’s
              secure checkout; we do not receive or store your card details.
            </li>
            <li>If you create an account: your email address and your order history.</li>
          </ul>
        </Section>

        <Section title="How we use it">
          <ul className="list-disc space-y-1 pl-5">
            <li>To process, deliver and support your order, and to contact you about it.</li>
            <li>
              Phone numbers are used to arrange delivery and, for Pay on Delivery orders, to confirm
              the order and collect payment at delivery.
            </li>
            <li>To keep accurate business, accounting and tax records.</li>
            <li>To prevent fraud and misuse of our services, including Pay on Delivery.</li>
          </ul>
        </Section>

        <Section title="Emails we send">
          <p>
            <strong className="text-ink">Transactional emails</strong> are sent because they are
            needed for your order or account: order confirmation, payment confirmation, dispatch,
            delivery, cancellation and refund notices, and account sign-in links. You cannot opt out
            of these while you have an active order or account.
          </p>
          <p>
            <strong className="text-ink">Marketing emails</strong> (news and offers) are only sent
            if you subscribe: with our newsletter form, by ticking the optional box at checkout, in
            your account, or by ticking the optional box when you create an account. These boxes are
            never ticked for you, and you do not need to agree to marketing to buy from us. We
            record when and where you subscribed. You can unsubscribe at any time using the link in
            any marketing email, in your account, or by contacting us. We do not send marketing
            messages by WhatsApp or SMS.
          </p>
        </Section>

        <Section title="Referral links">
          <p>
            Some customers reach us through a partner’s referral link. When you visit using one, the
            site stores two things in your browser’s local storage: a random visitor ID (which does
            not identify you by name) and the referral code from the link. If you then place an
            order, the referral code is recorded with the order so the partner can be credited. The
            referral code is kept for a limited period after your visit.
          </p>
          <p>
            We do not collect your IP address or device details for referral tracking. You can
            remove the stored values at any time by clearing your browser’s site data.
          </p>
        </Section>

        <Section title="Other information stored in your browser">
          <p>
            Your cart, your cookie and analytics preferences and, if you sign in, your sign-in
            session are stored in your browser so the site works. We do not use advertising or
            analytics tracking unless you agree to it first.
          </p>
        </Section>

        <Section title="Who we share it with">
          <p>We share only what each service needs to do its job:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Paystack, to take online payments.</li>
            <li>Supabase, which hosts our database and accounts.</li>
            <li>Netlify, which hosts the website.</li>
            <li>Resend, which sends our emails.</li>
            <li>
              Delivery riders and logistics companies, who receive your name, phone number and
              delivery address or chosen terminal.
            </li>
          </ul>
          <p>
            Some of these providers may process information outside Nigeria. We do not sell your
            personal information.
          </p>
        </Section>

        <Section title="How long we keep it">
          <p>
            We keep order records for as long as we need them to deliver and support your order and
            to meet our accounting, tax and legal obligations. Marketing preferences are kept until
            you change them.
          </p>
        </Section>

        <Section title="Your rights">
          <p>
            Under Nigerian data protection law you can ask to see the personal information we hold
            about you, correct it, ask us to delete it where we are not required to keep it, object
            to certain uses, and withdraw consent you have given (for example, to marketing). You
            can also complain to the Nigeria Data Protection Commission. To make a request, contact
            us using the details above.
          </p>
        </Section>
      </PolicyBody>
    </>
  )
}

/** Returns, refunds and incorrect-order rules (owner-approved policy). */
function ReturnsContent() {
  return (
    <>
      <Section title="Cancelling before dispatch">
        <p>
          You can cancel your order at any time before it is dispatched, and you will receive a full
          refund of anything you have paid. Contact us with your order number to cancel.
        </p>
      </Section>
      <Section title="Changing your mind after dispatch">
        <p>Once your order has been dispatched, you can either keep it or arrange to return it.</p>
        <p>
          If you return it, we will refund the products, minus the original delivery fee and the
          cost of the return delivery. These delivery costs are yours to bear, because the order was
          sent as you requested.
        </p>
      </Section>
      <Section title="Damaged products">
        <p>
          If a product arrives damaged, we will replace it. Please contact us and send a photo or
          video showing the damage, with your order number, so we can arrange the replacement.
        </p>
      </Section>
      <Section title="If we send the wrong item">
        <p>
          If we make a mistake and send the wrong item, we will collect it and deliver the correct
          item to you. You will not pay anything to put our mistake right.
        </p>
      </Section>
      <Section title="If we cannot fulfil your order">
        <p>
          If an item you ordered is not available, we will tell you when we expect to have it. You
          can choose to wait, and we will keep your order open, or you can ask for a refund.
        </p>
      </Section>
      <Section title="Pay on Delivery orders">
        <p>
          Pay on Delivery orders must be paid in full when they arrive. Once an order has been
          dispatched, quantities cannot be reduced and products cannot be exchanged at the door: for
          example, if you ordered two jars, the payment due is for two jars. If you need to change
          your order, please contact us before it is dispatched.
        </p>
      </Section>
      <Section title="How refunds are paid">
        <p>
          Online payments are refunded to the original payment method where possible. For Pay on
          Delivery orders, we will agree how to send your refund with you. We will confirm the
          amount and timing when we process it.
        </p>
      </Section>
    </>
  )
}

export function ReturnsPage() {
  return (
    <>
      <PageHeader eyebrow="Policies" title="Returns & refunds" tone="stone" size="md">
        What happens if you change your mind, something arrives damaged or we make a mistake.
      </PageHeader>
      <PolicyBody>
        <ReturnsContent />
        <Section title="Contact us">
          <ContactLines />
        </Section>
      </PolicyBody>
    </>
  )
}

export function TermsPage() {
  return (
    <>
      <PageHeader eyebrow="Policies" title="Terms & Conditions" tone="stone" size="md">
        The terms that apply when you order from {business.name}.
      </PageHeader>
      <PolicyBody>
        <DraftBanner />

        <Section title="Orders and prices">
          <ul className="list-disc space-y-1 pl-5">
            <li>Prices are in Nigerian naira and are shown on each product page.</li>
            <li>
              The amount you pay is calculated by our system at checkout from the current catalogue,
              your delivery destination and any discounts. We do not accept prices from any other
              source.
            </li>
            <li>
              Your order is placed when you complete checkout. We may contact you to confirm details
              before dispatch.
            </li>
            <li>
              Some products need a choice, such as the bean type (Oloyin (Honey) Beans or Drum
              Beans), which is recorded with your order.
            </li>
          </ul>
        </Section>

        <Section title="Kitchen Power sauce (made to order)">
          <ul className="list-disc space-y-1 pl-5">
            <li>Sold by the litre: minimum 4 litres, in whole litres.</li>
            <li>
              Made to order. Production takes 3–5 working days after payment is confirmed, and
              delivery starts once production is complete. Delivery time is additional.
            </li>
            <li>
              Online payment only. Pay on Delivery is not available for any order that includes
              Kitchen Power, even if other items in the order would qualify.
            </li>
          </ul>
        </Section>

        <Section title="Delivery">
          <ul className="list-disc space-y-1 pl-5">
            <li>Delivery is charged separately from product prices and shown before you pay.</li>
            <li>Lagos, Mowe and Redemption Camp: doorstep delivery, usually within 24–48 hours.</li>
            <li>
              Other states: sent by waybill to the terminal or park you choose, for you to collect,
              usually within 3–5 working days. Where we cannot price delivery online, we will give
              you a quote first.
            </li>
            <li>Delivery times are estimates, not guarantees, until we confirm dispatch.</li>
          </ul>
        </Section>

        <Section title="Payment">
          <ul className="list-disc space-y-1 pl-5">
            <li>Online payments are processed securely by Paystack.</li>
            <li>
              Pay on Delivery is offered where your delivery location qualifies (currently Lagos,
              Mowe and Redemption Camp), for guests and account holders alike. No account is needed.
            </li>
          </ul>
        </Section>

        <h2 className="border-t-2 border-ink pt-8 text-headline">
          Returns, refunds and incorrect orders
        </h2>
        <ReturnsContent />

        <Section title="Product information">
          <p>
            Ingredients, shelf life and storage instructions are shown on each product page. Please
            follow the storage instructions. If you have an allergy or dietary concern, check the
            ingredients and contact us before ordering if you have questions.
          </p>
        </Section>

        <Section title="Your information">
          <p>
            How we handle personal information is explained in our{' '}
            <Link to="/privacy" className="underline">
              Privacy Policy
            </Link>
            .
          </p>
        </Section>

        <Section title="Contact us">
          <ContactLines />
        </Section>
      </PolicyBody>
    </>
  )
}

/** One-click unsubscribe from marketing emails (?token=… from the email). */
export function UnsubscribePage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'invalid' | 'error'>('idle')

  return (
    <>
      <PageHeader
        eyebrow="Email preferences"
        title="Unsubscribe from marketing emails"
        tone="stone"
        size="md"
      />
      <section className="container-page max-w-2xl space-y-5 py-16 text-lg text-ink-soft">
        {state === 'done' ? (
          <Notice tone="success" title="You are unsubscribed">
            You will not receive marketing emails from us. You will still receive emails about any
            orders you place.
          </Notice>
        ) : (
          <>
            <p>
              Confirm below to stop receiving marketing emails. Emails about your orders are not
              affected.
            </p>
            {state === 'invalid' && (
              <Notice tone="error" title="This link is not valid">
                Please use the link from your most recent email, or contact us and we will
                unsubscribe you.
              </Notice>
            )}
            {state === 'error' && (
              <Notice tone="error" title="Something went wrong">
                Please try again, or contact us and we will unsubscribe you.
              </Notice>
            )}
            <Button
              disabled={!supabase || !token || state === 'working'}
              onClick={() => {
                setState('working')
                callRpc<boolean>('unsubscribe_marketing', { p_token: token })
                  .then((ok) => {
                    setState(ok ? 'done' : 'invalid')
                  })
                  .catch(() => {
                    setState('error')
                  })
              }}
            >
              Unsubscribe
            </Button>
          </>
        )}
      </section>
    </>
  )
}

/** Marks a provision the owner has not approved yet (OWNER_DECISIONS_REQUIRED.md). */
function Pending({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border-2 border-dashed border-ink/30 p-4 text-base">
      <strong className="text-ink">Still to be decided ({id}):</strong> {children}
    </p>
  )
}

/**
 * DRAFT affiliate programme terms. Only approved business rules are stated as
 * rules; every open owner decision is shown as "Still to be decided" and
 * applicants are not asked to accept this draft.
 */
export function AffiliateTermsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Affiliate programme"
        title="Affiliate programme terms"
        tone="stone"
        size="md"
      >
        How recommending {business.name} and earning commission works.
      </PageHeader>
      <PolicyBody>
        <Notice tone="warning" title="Draft for review: not yet in force">
          These terms are an incomplete draft. Several provisions are still being decided by{' '}
          {business.name} and the whole document has not been reviewed by a lawyer. You are not
          asked to accept them, and they will change before the programme opens fully.
        </Notice>

        <Section title="Joining">
          <ul className="list-disc space-y-1 pl-5">
            <li>You need a customer account to apply. Apply from your account page.</li>
            <li>
              Every application is reviewed by us. We may approve or decline it; if we decline, we
              tell you why in your account and you can apply again.
            </li>
            <li>Once approved, you receive a referral code and a referral link.</li>
          </ul>
          <Pending id="A7">
            what applicants must provide and the criteria used to approve them.
          </Pending>
        </Section>

        <Section title="How referrals are credited">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              When someone opens your link, our site records the referral on their browser and on
              our server. If they order later from the same browser, or while signed in to an
              account linked to the referral, the order is credited to you.
            </li>
            <li>
              The first valid referral counts. A later link from another affiliate does not replace
              it while the first one is still valid.
            </li>
            <li>
              Referrals can be lost if the customer clears their browser data, uses private
              browsing, blocks storage or switches device without signing in. We do not track
              customers across devices.
            </li>
            <li>Your own purchases never earn you commission.</li>
          </ul>
          <Pending id="A1, A2">
            how long a referral stays valid (30 days is proposed) and whether we can ever reassign a
            referral.
          </Pending>
        </Section>

        <Section title="Commission rates">
          <p>Commission is a fixed amount per unit sold, by your level:</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-base">
              <thead>
                <tr className="border-b-2 border-ink">
                  <th className="py-2 pr-4">Product</th>
                  <th className="py-2 pr-4">Level 1</th>
                  <th className="py-2 pr-4">Level 2</th>
                  <th className="py-2">Level 3</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/15">
                <tr>
                  <td className="py-2 pr-4">Ewa Agoyin Sauce 800g (per jar)</td>
                  <td>₦1,000</td>
                  <td>₦1,300</td>
                  <td>₦1,500</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4">Kitchen Power sauce (per litre)</td>
                  <td>₦750</td>
                  <td>₦1,250</td>
                  <td>₦1,750</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4">Spicy Agoyin Oil 1L (per bottle)</td>
                  <td>₦800</td>
                  <td>₦1,000</td>
                  <td>₦1,200</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4">Beans 3kg</td>
                  <td>₦0</td>
                  <td>₦0</td>
                  <td>₦0</td>
                </tr>
              </tbody>
            </table>
          </div>
          <ul className="list-disc space-y-1 pl-5">
            <li>Delivery fees never earn commission.</li>
            <li>
              The rate is fixed when the order is placed. Later rate or level changes do not change
              it.
            </li>
            <li>
              Everyone starts at Level 1. Level 2 is reached at ₦120,000 and Level 3 at ₦360,000 of
              cumulative confirmed qualifying sales.
            </li>
          </ul>
          <Pending id="A3">
            commission on bundles. Bundles earn no commission until this is decided.
          </Pending>
          <Pending id="A4">
            exactly which sales count towards a level (discounts, delivery, refunds). Levels do not
            change automatically until this is decided.
          </Pending>
          <Pending id="A6">commission on wholesale orders.</Pending>
        </Section>

        <Section title="When commission becomes yours">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Pending:</strong> the order is placed but payment is not confirmed. For Pay on
              Delivery, payment is confirmed when the cash is collected.
            </li>
            <li>
              <strong>Locked:</strong> payment is confirmed and the order is being prepared or
              delivered.
            </li>
            <li>
              <strong>Available:</strong> the whole order is completed and paid.
            </li>
            <li>
              <strong>Reversed:</strong> the order was cancelled or refunded. Reversed commission is
              not payable.
            </li>
          </ul>
          <p>Your account page shows each credited order and its commission status.</p>
        </Section>

        <Section title="Payouts">
          <p>Payouts are not open yet. Available commission stays in your balance.</p>
          <Pending id="A5, A10">
            the minimum payout, how often payouts are made, how you give us your payment details,
            any fees and how long approval takes.
          </Pending>
        </Section>

        <Section title="Suspension and closing an account">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              We may suspend an affiliate account; while it is suspended your link does not credit
              new orders. We may reinstate it, or close it permanently.
            </li>
          </ul>
          <Pending id="A8, A9">
            the reasons for suspension or closure (for example misleading promotion or spam), and
            what happens to commission you earned before a suspension or closure, and how a refund
            after a payout is recovered.
          </Pending>
        </Section>

        <Section title="Questions">
          <p>Contact us:</p>
          <ContactLines />
        </Section>
      </PolicyBody>
    </>
  )
}
