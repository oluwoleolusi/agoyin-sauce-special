import { Link } from 'react-router'
import { useAsync, type AsyncState } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import { callRpc, requireSupabase } from '../../lib/supabase'
import { useAuth } from '../auth/auth-context'
import type { OrderStatus } from '../orders/status'
import { AdminSection, AdminTitle } from './admin-ui'
import { describeEvent, type AuditEvent } from './audit-format'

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
      {auth.hasRole('catalogue_manager') && <CatalogueTiles />}
      {auth.hasRole('finance_operator') && <GrowthTiles superAdmin={auth.hasRole('super_admin')} />}
      {auth.hasRole('finance_operator') && <RecentActivity />}
    </div>
  )
}
