import { normaliseNgPhone } from '../../lib/phone'
import type { CheckoutForm, ClientErrors } from './checkout-api'

/** Instant feedback only; the server repeats every check. */
export function validateCheckoutForm(
  form: CheckoutForm,
  deliveryMethod: 'doorstep' | 'waybill' | null = null,
): ClientErrors {
  const errors: ClientErrors = {}
  if (form.name.trim().length < 2) errors.name = 'Enter your full name.'
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim()))
    errors.email = 'Enter a valid email address.'
  if (!normaliseNgPhone(form.phone))
    errors.phone = 'Enter a valid Nigerian phone number, e.g. 0803 123 4567.'
  if (!form.state) errors.state = 'Choose your state.'
  if (form.area.trim().length < 2) errors.area = 'Enter your area or town.'
  if (form.addressLine1.trim().length < 3) errors.addressLine1 = 'Enter your address.'
  if (deliveryMethod === 'waybill' && form.waybillTerminal.trim().length < 2)
    errors.waybillTerminal = 'Enter the terminal or park where you will collect your order.'
  return errors
}

/** Maps server field paths to form fields. */
export function fieldForServerError(field: string | undefined): keyof ClientErrors | null {
  switch (field) {
    case 'contact.name':
      return 'name'
    case 'contact.email':
      return 'email'
    case 'contact.phone':
      return 'phone'
    case 'delivery.address_line1':
      return 'addressLine1'
    case 'delivery.waybill_terminal':
      return 'waybillTerminal'
    default:
      return null
  }
}
