import { Link } from 'react-router'
import { useAsync, type AsyncState } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { callRpc, requireSupabase, rowsOf } from '../../lib/supabase'
import { useAuth } from '../auth/auth-context'
import type { OrderStatus } from '../orders/status'
import { AdminSection, AdminTitle, DataTable } from './admin-ui'
import { STOCK_STATE_LABELS, loadStockStatus, needsRestock } from './stock-status'
import { describeEvent, type AuditEvent } from './audit-format'
import { FULFILMENT_LABELS } from './offline-sale-form'

async function countOrders(statuses: OrderStatus[] | null, attention = false): Promise<number> {
  let q = requireSupabase().from('orders').select('id', { count: 'exact', head: true })
  if (statuses) q = q.in('status', statuses)
  if (attention) q = q.not('needs_attention', 'is', null)
  const { count, error } = await q
  if (error) throw error
  return count ?? 0
}

function Tile({
  label,
  state,
  to,
  hint,
}: {
  label: string
  state: AsyncState<string>
  to: string
  hint?: string
}) {
  return (
    <Link
      to={to}
      className="group block rounded-xl bg-surface p-4 ring-1 ring-ink/10 transition-shadow hover:ring-ink/30"
    >
      <p className="text-sm font-semibold text-ink-muted">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold text-ink tabular-nums">
        {state.status === 'ready' ? state.data : state.status === 'loading' ? '…' : 'Unavailable'}
      </p>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </Link>
  )
}

function OrderTiles() {
  const pending = useAsync(() => countOrders(['pending_payment']).then(String), [])
  const prepare = useAsync(() => countOrders(['payment_confirmed', 'processing']).then(String), [])
  const transit = useAsync(() => countOrders(['ready_for_dispatch', 'dispatched']).then(String), [])
  const attention = useAsync(() => countOrders(null, true).then(String), [])
  return (
    <AdminSection title="Orders">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          label="Needs attention"
          state={attention}
          to="/admin/orders"
          hint="Flagged by the system"
        />
        <Tile label="Awaiting payment" state={pending} to="/admin/orders" />
        <Tile label="To prepare" state={prepare} to="/admin/orders" hint="Paid or in production" />
        <Tile label="Ready or out for delivery" state={transit} to="/admin/orders" />
      </div>
    </AdminSection>
  )
}

interface OpenOfflineOrder {
  id: string
  reference: string
  customer_name: string | null
  fulfilment_status: string
  payment_status: string
  total_kobo: number
  amount_paid_kobo: number
  sold_at: string
}

/** Offline orders not yet completed, and offline money still owed (voided sales excluded). */
function OfflineOrders() {
  const open = useAsync(
    () =>
      rowsOf<OpenOfflineOrder>(
        requireSupabase()
          .from('offline_sales')
          .select(
            'id, reference, customer_name, fulfilment_status, payment_status, total_kobo, amount_paid_kobo, sold_at',
          )
          .eq('status', 'completed')
          .or('fulfilment_status.neq.completed,payment_status.neq.paid')
          .order('sold_at')
          .limit(50),
      ),
    [],
  )
  if (open.status !== 'ready' || open.data.length === 0) return null
  return (
    <AdminSection
      title="Outstanding offline orders"
      description="Orders from WhatsApp, Instagram, walk-in and other channels that are not completed or not fully paid, oldest first."
      action={
        <Link
          to="/admin/offline-sales"
          className="text-sm font-semibold underline underline-offset-4"
        >
          All offline sales
        </Link>
      }
    >
      <DataTable
        label="Outstanding offline orders"
        rows={open.data}
        rowKey={(o) => o.id}
        columns={[
          {
            header: 'Order',
            primary: true,
            cell: (o) => (
              <Link
                to={`/admin/offline-sales/${o.id}`}
                className="font-semibold underline underline-offset-4"
              >
                {o.reference}
              </Link>
            ),
          },
          { header: 'Customer', cell: (o) => o.customer_name ?? '—' },
          { header: 'Sold', cell: (o) => formatLagosDateTime(o.sold_at) },
          { header: 'Status', cell: (o) => FULFILMENT_LABELS[o.fulfilment_status] ?? '—' },
          {
            header: 'Balance due',
            align: 'right',
            cell: (o) =>
              o.total_kobo > o.amount_paid_kobo
                ? formatNaira(o.total_kobo - o.amount_paid_kobo)
                : 'Paid',
          },
        ]}
      />
    </AdminSection>
  )
}

function CatalogueTiles() {
  const unavailable = useAsync(async () => {
    const { count, error } = await requireSupabase()
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true)
      .eq('is_available', false)
    if (error) throw error
    return String(count ?? 0)
  }, [])
  return (
    <AdminSection title="Catalogue">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          label="Products shown as unavailable"
          state={unavailable}
          to="/admin/products"
          hint="Listed in the shop but cannot be bought"
        />
      </div>
    </AdminSection>
  )
}

/** Only what needs restocking: out of stock first, then low. */
function StockAlerts({ canManage }: { canManage: boolean }) {
  const status = useAsync(loadStockStatus, [])
  const alerts = status.data?.filter(needsRestock) ?? []
  const unset = status.data?.filter((s) => s.stock_state === 'no_threshold').length ?? 0
  return (
    <AdminSection
      title="Stock alerts"
      description="Available stock (on hand minus held for orders) against each product’s threshold."
      action={
        canManage && (
          <Link
            to="/admin/inventory"
            className="text-sm font-semibold underline underline-offset-4"
          >
            Manage stock and thresholds
          </Link>
        )
      }
    >
      {status.status === 'loading' && <p className="text-sm text-ink-muted">Loading…</p>}
      {status.status === 'error' && (
        <p className="text-sm text-brand-deep">Stock alerts are unavailable right now.</p>
      )}
      {status.status === 'ready' && alerts.length === 0 && (
        <p className="rounded-xl bg-surface p-4 text-sm text-ink-muted ring-1 ring-ink/10">
          Nothing is low or out of stock.
          {unset > 0 &&
            ` ${String(unset)} product ${unset === 1 ? 'place has' : 'places have'} no threshold yet.`}
        </p>
      )}
      {alerts.length > 0 && (
        <DataTable
          label="Stock alerts"
          rows={alerts}
          rowKey={(s) => s.product_id + s.location_id}
          columns={[
            {
              header: 'Product',
              primary: true,
              cell: (s) => (
                <>
                  {s.product_name}
                  <span className="block text-xs font-normal text-ink-muted">
                    {s.location_name}
                  </span>
                </>
              ),
            },
            {
              header: 'Status',
              cell: (s) => (
                <span className="font-semibold text-brand-deep">
                  {STOCK_STATE_LABELS[s.stock_state]}
                </span>
              ),
            },
            { header: 'Available', align: 'right', cell: (s) => s.available },
            { header: 'Low at', align: 'right', cell: (s) => s.low_stock_level ?? '—' },
            {
              header: 'Suggested restock',
              align: 'right',
              cell: (s) => s.recommended_restock ?? 'Set a threshold',
            },
          ]}
        />
      )}
    </AdminSection>
  )
}

interface AffiliateSummary {
  status: string
  balances: Record<'pending' | 'locked' | 'available', number>
}

function GrowthTiles({ superAdmin }: { superAdmin: boolean }) {
  const affiliates = useAsync(() => callRpc<AffiliateSummary[]>('admin_list_affiliates'), [])
  const pick = (f: (a: AffiliateSummary[]) => string): AsyncState<string> =>
    affiliates.status === 'ready'
      ? { status: 'ready', data: f(affiliates.data), error: null }
      : affiliates.status === 'error'
        ? { status: 'error', data: null, error: affiliates.error }
        : { status: 'loading', data: null, error: null }
  const sum = (k: 'pending' | 'locked' | 'available') => (a: AffiliateSummary[]) =>
    formatNaira(a.reduce((t, x) => t + x.balances[k], 0))
  const subscribers = useAsync(async () => {
    if (!superAdmin) return '—'
    const { count, error } = await requireSupabase()
      .from('marketing_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'subscribed')
    if (error) throw error
    return String(count ?? 0)
  }, [superAdmin])
  return (
    <AdminSection title="Affiliates and marketing">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          label="Applications to review"
          state={pick((a) => String(a.filter((x) => x.status === 'pending').length))}
          to="/admin/affiliates"
        />
        <Tile
          label="Commission locked"
          state={pick(sum('locked'))}
          to="/admin/commissions"
          hint="Paid orders not yet completed"
        />
        <Tile
          label="Commission cleared"
          state={pick(sum('available'))}
          to="/admin/commissions"
          hint="Earned; payouts are not open yet"
        />
        {superAdmin && (
          <Tile label="Email subscribers" state={subscribers} to="/admin/subscribers" />
        )}
      </div>
    </AdminSection>
  )
}

function RecentActivity() {
  const feed = useAsync(() => callRpc<AuditEvent[]>('admin_audit_feed', { p_limit: 6 }), [])
  return (
    <AdminSection
      title="Recent activity"
      action={
        <Link to="/admin/audit" className="text-sm font-semibold underline underline-offset-4">
          Full audit log
        </Link>
      }
    >
      {feed.status === 'loading' && <p className="text-sm text-ink-muted">Loading…</p>}
      {feed.status === 'error' && (
        <p className="text-sm text-brand-deep">Activity is unavailable right now.</p>
      )}
      {feed.data?.length === 0 && (
        <p className="text-sm text-ink-muted">No recorded activity yet.</p>
      )}
      {feed.data && feed.data.length > 0 && (
        <ul className="divide-y divide-ink/10 rounded-xl bg-surface text-sm ring-1 ring-ink/10">
          {feed.data.map((e) => (
            <li key={e.id} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 px-4 py-2.5">
              <span className="font-semibold text-ink">{describeEvent(e)}</span>
              <span className="text-ink-muted">
                {e.actor_email ?? 'System'} · {formatLagosDateTime(e.created_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </AdminSection>
  )
}

/** Overview: live counts for the modules the signed-in role can use. */
export function AdminDashboard() {
  const auth = useAuth()
  const email = auth.session?.user.email
  return (
    <div className="space-y-8">
      <AdminTitle
        description={
          email ? `Signed in as ${email}. Figures are live from the database.` : undefined
        }
      >
        Dashboard
      </AdminTitle>
      {auth.hasRole('order_operator') && <OrderTiles />}
      {auth.hasRole('order_operator') && <OfflineOrders />}
      {(auth.hasRole('catalogue_manager') || auth.hasRole('order_operator')) && (
        <StockAlerts canManage={auth.hasRole('catalogue_manager')} />
      )}
      {auth.hasRole('catalogue_manager') && <CatalogueTiles />}
      {auth.hasRole('finance_operator') && <GrowthTiles superAdmin={auth.hasRole('super_admin')} />}
      {auth.hasRole('finance_operator') && <RecentActivity />}
    </div>
  )
}
