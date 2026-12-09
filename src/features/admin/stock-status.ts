import { callRpc } from '../../lib/supabase'

/** A row of admin_stock_status(): one stock-tracked product at one location. */
export interface StockStatus {
  product_id: string
  sku: string
  product_name: string
  location_id: string
  location_name: string
  region: string
  /** The "Lagos (unassigned)" place: legacy stock and orders waiting for a place. */
  holds_unassigned: boolean
  on_hand: number
  reserved: number
  /** For the unassigned place: what the whole region can still sell. Negative when short. */
  available: number
  /** How many are owed to orders and sales beyond what is on the shelf. */
  shortfall: number
  low_stock_level: number | null
  restock_to_level: number | null
  stock_state:
    'short' | 'unassigned' | 'out_of_stock' | 'low' | 'healthy' | 'no_threshold' | 'not_stocked'
  recommended_restock: number | null
}

export const STOCK_STATE_LABELS: Record<StockStatus['stock_state'], string> = {
  short: 'Short: more is owed than is on hand',
  unassigned: 'To allocate to Mainland or Island',
  out_of_stock: 'Out of stock',
  low: 'Low',
  healthy: 'Healthy',
  no_threshold: 'No threshold set',
  not_stocked: 'Not stocked here',
}

export const loadStockStatus = () => callRpc<StockStatus[]>('admin_stock_status')

/** Needs attention: short, waiting to be allocated, out of stock or low. */
export const needsRestock = (s: StockStatus) =>
  s.stock_state === 'short' ||
  s.stock_state === 'unassigned' ||
  s.stock_state === 'out_of_stock' ||
  s.stock_state === 'low'
