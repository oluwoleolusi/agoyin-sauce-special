import type { BadgeTone } from '../../components/StatusBadge'

export interface QuoteRow {
  id: string
  quote_number: string
  status: 'requested' | 'quoted' | 'accepted' | 'declined' | 'closed' | 'ordered'
  request_note: string
  delivery_state: string | null
  needed_by: string | null
  quoted_lines:
    | {
        product_id: string
        name: string
        unit_label: string
        quantity: number
        options: Record<string, string>
        unit_price_kobo: number
        line_total_kobo: number
      }[]
    | null
  quoted_total_kobo: number | null
  response_note: string | null
  valid_until: string | null
  close_reason: string | null
  created_at: string
}

const lagosToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' })

export const isExpired = (q: Pick<QuoteRow, 'status' | 'valid_until'>) =>
  (q.status === 'quoted' || q.status === 'accepted') &&
  q.valid_until !== null &&
  q.valid_until < lagosToday()

export function quoteStatus(q: QuoteRow): { label: string; tone: BadgeTone } {
  if (isExpired(q)) return { label: 'Expired', tone: 'neutral' }
  return {
    requested: { label: 'Waiting for our price', tone: 'warning' as BadgeTone },
    quoted: { label: 'Priced: your decision', tone: 'info' as BadgeTone },
    accepted: { label: 'Accepted: ready to order', tone: 'success' as BadgeTone },
    declined: { label: 'Declined', tone: 'neutral' as BadgeTone },
    closed: { label: 'Closed', tone: 'neutral' as BadgeTone },
    ordered: { label: 'Ordered', tone: 'success' as BadgeTone },
  }[q.status]
}
