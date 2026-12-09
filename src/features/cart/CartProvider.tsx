import { useEffect, useMemo, useReducer, type ReactNode } from 'react'
import { CART_STORAGE_KEY, cartReducer, loadStoredCart, storeCart } from './cart-state'
import { CartContext, type CartContextValue } from './cart-context'
import { reportCart } from './cart-tracking'

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, dispatch] = useReducer(cartReducer, undefined, loadStoredCart)

  useEffect(() => {
    storeCart(lines)
  }, [lines])

  // Cart activity for abandoned-cart reporting (debounced; best effort).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void reportCart(lines)
    }, 2000)
    return () => {
      window.clearTimeout(timer)
    }
  }, [lines])

  // Keep multiple tabs in sync.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === CART_STORAGE_KEY) dispatch({ type: 'replace', lines: loadStoredCart() })
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const value = useMemo<CartContextValue>(
    () => ({
      lines,
      add: (productId, quantity, options) => {
        dispatch({ type: 'add', productId, quantity, options })
      },
      setQuantity: (key, quantity) => {
        dispatch({ type: 'set', key, quantity })
      },
      remove: (key) => {
        dispatch({ type: 'remove', key })
      },
      clear: () => {
        dispatch({ type: 'clear' })
      },
    }),
    [lines],
  )

  return <CartContext value={value}>{children}</CartContext>
}
