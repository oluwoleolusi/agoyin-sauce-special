import { useMemo, useState } from 'react'
import { ButtonLink } from '../../components/Button'
import { PageHeader } from '../../components/PageHeader'
import { Spinner } from '../../components/Spinner'
import { CheckoutPage } from '../../pages/CheckoutPage'
import { useAuth } from '../auth/auth-context'
import { CartContext, type CartContextValue } from '../cart/cart-context'
import { clearWholesaleOrder, loadWholesaleOrder } from './wholesale-order'

/**
 * The ordinary checkout with wholesale pricing, for the order prepared on the
 * business account page. The lines are fixed here (change them on that page);
 * the server re-prices them and checks the business approval.
 */
export function WholesaleCheckout() {
  const auth = useAuth()
  const [order, setOrder] = useState(loadWholesaleOrder)
  const cart = useMemo<CartContextValue>(
    () => ({
      lines: order.lines,
      add: () => undefined,
      setQuantity: () => undefined,
      remove: () => undefined,
      clear: () => {
        clearWholesaleOrder()
        setOrder({ lines: [] })
      },
    }),
    [order.lines],
  )

  if (auth.loading) return <Spinner label="Loading" />
  if (!auth.session) {
    return (
      <>
        <PageHeader title="Wholesale checkout" tone="stone" size="sm" />
        <div className="container-page py-16">
          <p className="text-ink-muted">Sign in with your business account to continue.</p>
          <ButtonLink to="/account" className="mt-6">
            Sign in
          </ButtonLink>
        </div>
      </>
    )
  }
  return (
    <CartContext value={cart}>
      <CheckoutPage wholesale={{ quoteId: order.quoteId }} />
    </CartContext>
  )
}
