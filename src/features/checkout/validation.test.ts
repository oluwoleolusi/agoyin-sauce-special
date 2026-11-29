import { describe, expect, it } from 'vitest'
import type { CheckoutForm } from './checkout-api'
import { fieldForServerError, validateCheckoutForm } from './validation'

const valid: CheckoutForm = {
  name: 'Ada Customer',
  email: 'ada@example.test',
  phone: '0803 123 4567',
  state: 'Lagos',
  area: 'Yaba',
  addressLine1: '12 Example Street',
  addressLine2: '',
  deliveryMethod: '',
  waybillTerminal: '',
  notes: '',
  paymentMethod: 'paystack',
  marketingOptIn: false,
}

describe('checkout form validation', () => {
  it('accepts a complete form', () => {
    expect(validateCheckoutForm(valid)).toEqual({})
  })

  it('reports each missing or invalid field', () => {
    expect(
      validateCheckoutForm({
        ...valid,
        name: 'A',
        email: 'x',
        phone: '123',
        state: '',
        area: '',
        addressLine1: '',
      }),
    ).toSatisfy((errors: object) =>
      ['name', 'email', 'phone', 'state', 'area', 'addressLine1'].every((k) => k in errors),
    )
  })

  it('requires a terminal only for waybill delivery', () => {
    expect(validateCheckoutForm(valid, 'doorstep')).toEqual({})
    expect(validateCheckoutForm(valid, 'waybill')).toHaveProperty('waybillTerminal')
    expect(validateCheckoutForm({ ...valid, waybillTerminal: 'Jibowu Park' }, 'waybill')).toEqual(
      {},
    )
  })

  it('maps server field errors to form fields', () => {
    expect(fieldForServerError('contact.phone')).toBe('phone')
    expect(fieldForServerError('delivery')).toBeNull()
  })
})
