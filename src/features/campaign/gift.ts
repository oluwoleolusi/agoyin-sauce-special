import { normaliseNgPhone } from '../../lib/phone'

/** Gift details for an order with a Christmas Gift Set (one recipient and card per order). */
export interface GiftDetails {
  deliverTo: 'recipient' | 'sender' | ''
  recipientName: string
  recipientPhone: string
  senderName: string
  message: string
  messageHelp: boolean
  helpRelationship: string
  helpMessage: string
  helpOccasion: string
}

export const emptyGift: GiftDetails = {
  deliverTo: '',
  recipientName: '',
  recipientPhone: '',
  senderName: '',
  message: '',
  messageHelp: false,
  helpRelationship: '',
  helpMessage: '',
  helpOccasion: '',
}

export const MESSAGE_MAX = 600

export type GiftErrors = Partial<Record<keyof GiftDetails, string>>

/** The same rules the database applies (create_order); it checks them again. */
export function validateGift(g: GiftDetails): GiftErrors {
  const errors: GiftErrors = {}
  const len = (s: string) => s.trim().length
  if (!g.deliverTo) errors.deliverTo = 'Choose who the gift should be delivered to.'
  if (len(g.recipientName) < 2 || len(g.recipientName) > 120)
    errors.recipientName = 'Enter the recipient’s full name.'
  if (g.deliverTo === 'recipient' && !normaliseNgPhone(g.recipientPhone))
    errors.recipientPhone = 'Enter the recipient’s Nigerian phone number.'
  if (len(g.senderName) < 1 || len(g.senderName) > 120)
    errors.senderName = 'Enter the name the gift is from.'
  if (len(g.message) > MESSAGE_MAX)
    errors.message = `The card message can be up to ${String(MESSAGE_MAX)} characters.`
  else if (len(g.message) === 0 && !g.messageHelp)
    errors.message = 'Write your card message, or ask us to help you write it.'
  if (g.messageHelp) {
    if (len(g.helpRelationship) < 2 || len(g.helpRelationship) > 200)
      errors.helpRelationship = 'Tell us who the recipient is to you.'
    if (len(g.helpMessage) < 3 || len(g.helpMessage) > 1000)
      errors.helpMessage = 'Tell us what you would like the message to say.'
    if (len(g.helpOccasion) > 300) errors.helpOccasion = 'Please keep this shorter.'
  }
  return errors
}

/** Sent with the order; the customer's own words, trimmed, never rewritten. */
export function giftPayload(g: GiftDetails) {
  return {
    deliver_to: g.deliverTo,
    recipient_name: g.recipientName.trim(),
    recipient_phone: g.deliverTo === 'recipient' ? g.recipientPhone : '',
    sender_name: g.senderName.trim(),
    message: g.message.trim(),
    message_help: g.messageHelp,
    help_relationship: g.messageHelp ? g.helpRelationship.trim() : '',
    help_message: g.messageHelp ? g.helpMessage.trim() : '',
    help_occasion: g.messageHelp ? g.helpOccasion.trim() : '',
  }
}
