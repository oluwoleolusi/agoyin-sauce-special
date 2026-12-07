import { callRpc } from '../../lib/supabase'

/** A row of admin_stock_status(): one stock-tracked product at one location. */
export interface StockStatus {
  product_id: string
  sku: string
  product_name: string
  location_id: string
  location_name: string
  on_hand: number
  reserved: number
  available: number
  low_stock_level: number | null
  restock_to_level: number | null
  stock_state: 'out_of_stock' | 'low' | 'healthy' | 'no_threshold' | 'not_stocked'
  recommended_restock: number | null
}

export const STOCK_STATE_LABELS: Record<StockStatus['stock_state'], string> = {
  out_of_stock: 'Out of stock',
  low: 'Low',
  healthy: 'Healthy',
  no_threshold: 'No threshold set',
  not_stocked: 'Not stocked here',
}

export const loadStockStatus = () => callRpc<StockStatus[]>('admin_stock_status')

export const needsRestock = (s: StockStatus) =>
  s.stock_state === 'out_of_stock' || s.stock_state === 'low'
