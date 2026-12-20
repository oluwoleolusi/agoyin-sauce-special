import { Link } from 'react-router'
import { useAsync, type AsyncState } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { callRpc, requireSupabase } from '../../lib/supabase'
import { useAuth } from '../auth/auth-context'
import { AdminSection, AdminTitle, DataTable } from './admin-ui'
import { STOCK_STATE_LABELS, loadStockStatus, needsRestock } from './stock-status'
import { describeEvent, type AuditEvent } from './audit-format'
import { recoveryRate, type LostDemandSummary } from './lost-demand'
import { offlineOrderState, type OfflineGroup, type OfflineOrderFigures } from './offline-sale-form'

interface OrderCounts {
  by_status: Record<string, number | undefined>
  needs_attention: number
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

/** Online and offline orders together (admin_order_counts). */
function OrderTiles() {
  const counts = useAsync(() => callRpc<OrderCounts>('admin_order_counts'), [])
  const tile = (pick: (c: OrderCounts) => number): AsyncState<string> =>
    counts.status === 'ready'
      ? { status: 'ready', data: String(pick(counts.data)), error: null }
      : counts
  const n = (c: OrderCounts, ...keys: string[]) =>
    keys.reduce((sum, k) => sum + (c.by_status[k] ?? 0), 0)
  return (
    <AdminSection title="Orders" description="Online and offline orders together.">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          label="Needs attention"
          state={tile((c) => c.needs_attention)}
          to="/admin/orders"
          hint="Flagged by the system"
        />
        <Tile
          label="Awaiting payment"
          state={tile((c) => n(c, 'awaiting_payment'))}
          to="/admin/orders"
        />
        <Tile
          label="To fulfil"
          state={tile((c) => n(c, 'received', 'processing'))}
          to="/admin/orders"
          hint="Received or being processed"
        />
        <Tile
          label="Ready or out for delivery"
          state={tile((c) => n(c, 'ready_for_dispatch', 'dispatched'))}
          to="/admin/orders"
        />
        <WholesaleApplicationsTile />
      </div>
    </AdminSection>
  )
}

interface OpenOfflineOrder extends OfflineOrderFigures {
  id: string
  reference: string
  customer_name: string | null
  sold_at: string
}

const OFFLINE_GROUPS: [OfflineGroup, string][] = [
  ['awaiting_payment', 'Awaiting payment'],
  ['part_paid', 'Part-paid'],
  ['awaiting_processing', 'Awaiting processing'],
  ['in_preparation', 'In preparation'],
  ['dispatched', 'Dispatched'],
  ['delivered_payment_due', 'Delivered, payment outstanding'],
  ['delivered', 'Delivered, to complete'],
  ['returns', 'Refund due'],
]

/** Offline orders with something outstanding, counted by what needs to happen next. */
function OfflineOrders() {
  const open = useAsync(
    () =>
      callRpc<OpenOfflineOrder[] | null>('admin_offline_sales', {
        p_open_only: true,
        p_limit: 200,
      }).then((r) => (r ?? []).map((o) => ({ ...o, state: offlineOrderState(o) }))),
    [],
  )
  if (open.status === 'error') {
    return (
      <AdminSection title="Outstanding offline orders">
        <p className="text-sm text-brand-deep">Offline orders are unavailable right now.</p>
      </AdminSection>
    )
  }
  if (open.status !== 'ready' || open.data.length === 0) return null
  const counts = OFFLINE_GROUPS.map(
    ([g, label]) => [label, open.data.filter((o) => o.state.group === g).length] as const,
  ).filter(([, n]) => n > 0)
  const waiting = open.data.filter((o) => (o.waiting_stock ?? 0) > 0).length
  const ready = (n: number): AsyncState<string> => ({
    status: 'ready',
    data: String(n),
    error: null,
  })
  return (
    <AdminSection
      title="Outstanding offline orders"
      description="Orders from WhatsApp, Instagram, walk-in and other channels that are not completed, not fully paid, waiting for stock or owed a refund."
      action={
        <Link
          to="/admin/offline-sales?open=1"
          className="text-sm font-semibold underline underline-offset-4"
        >
          All outstanding offline orders
        </Link>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {counts.map(([label, n]) => (
          <Tile key={label} label={label} state={ready(n)} to="/admin/offline-sales?open=1" />
        ))}
        {waiting > 0 && (
          <Tile
            label="Waiting for stock"
            state={ready(waiting)}
            to="/admin/inventory"
            hint="Sold beyond what was on the shelf"
          />
        )}
      </div>
      <DataTable
        label="Outstanding offline orders"
        rows={open.data.slice(0, 15)}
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
          {
            header: 'Status',
            cell: (o) => (
              <>
                {o.state.label}
                {o.state.flags.length > 0 && (
                  <span className="block text-xs text-ink-muted">{o.state.flags.join(' · ')}</span>
                )}
              </>
            ),
          },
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

/** Wholesale applications waiting for a decision; counted live from the applications table. */
function WholesaleApplicationsTile() {
  const pending = useAsync(async () => {
    const { count, error } = await requireSupabase()
      .from('business_applications')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
    if (error) throw error
    return String(count ?? 0)
  }, [])
  return (
    <Tile
      label="Wholesale applications to review"
      state={pending}
      to="/admin/wholesale"
      hint="Pending business accounts"
    />
  )
}

/**
 * Two kinds of lost demand, kept apart: carts left without ordering, and
 * checkouts refused for stock. Cart values are estimates, not lost revenue.
 */
function LostDemand() {
  const summary = useAsync(
    () => callRpc<LostDemandSummary>('admin_lost_demand_summary', { p_days: 30 }),
    [],
  )
  const pick = (f: (s: LostDemandSummary) => string): AsyncState<string> =>
    summary.status === 'ready'
      ? { status: 'ready', data: f(summary.data), error: null }
      : summary.status === 'error'
        ? { status: 'error', data: null, error: summary.error }
        : { status: 'loading', data: null, error: null }
  const s = summary.data
  return (
    <AdminSection
      title="Lost demand (last 30 days)"
      description="Abandoned carts and out-of-stock purchase attempts are different stages of lost demand and are counted separately."
    >
      <h3 className="text-sm font-bold text-ink">Abandoned carts</h3>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          label="Abandoned, not ordered"
          state={pick((x) => String(x.carts.abandoned))}
          to="/admin/abandoned-carts"
          hint={s ? `Idle over ${String(s.threshold_minutes)} minutes` : undefined}
        />
        <Tile
          label="Estimated cart value"
          state={pick((x) => formatNaira(x.carts.value_kobo))}
          to="/admin/abandoned-carts"
          hint="Not guaranteed lost revenue"
        />
        <Tile
          label="Later ordered"
          state={pick((x) => {
            const rate = recoveryRate(x.carts)
            return rate === null ? '—' : `${String(x.carts.converted)} (${String(rate)}%)`
          })}
          to="/admin/abandoned-carts"
          hint="Linked to an order from the same cart"
        />
        <Tile
          label="Can be contacted"
          state={pick((x) => String(x.carts.registered + x.carts.guest_contact))}
          to="/admin/abandoned-carts"
          hint={s ? `${String(s.carts.anonymous)} anonymous` : undefined}
        />
      </div>
      <h3 className="text-sm font-bold text-ink">Out-of-stock purchase attempts</h3>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          label="Refused for stock"
          state={pick((x) => String(x.attempts.attempts))}
          to="/admin/purchase-attempts"
          hint={s ? `${String(s.attempts.unreviewed)} new` : undefined}
        />
        <Tile
          label="Most wanted"
          state={pick((x) => x.attempts.top_products[0]?.name ?? '—')}
          to="/admin/purchase-attempts"
          hint={
            s?.attempts.top_products[0]
              ? `${String(s.attempts.top_products[0].quantity)} requested`
              : undefined
          }
        />
        <Tile
          label="Most left in carts"
          state={pick((x) => x.carts.top_products[0]?.name ?? '—')}
          to="/admin/abandoned-carts"
          hint={
            s?.carts.top_products[0]
              ? `In ${String(s.carts.top_products[0].carts)} carts`
              : undefined
          }
        />
      </div>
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
      {auth.hasRole('order_operator') && <LostDemand />}
      {(auth.hasRole('catalogue_manager') || auth.hasRole('order_operator')) && (
        <StockAlerts canManage={auth.hasRole('catalogue_manager')} />
      )}
      {auth.hasRole('catalogue_manager') && <CatalogueTiles />}
      {auth.hasRole('finance_operator') && <GrowthTiles superAdmin={auth.hasRole('super_admin')} />}
      {auth.hasRole('finance_operator') && <RecentActivity />}
    </div>
  )
}
