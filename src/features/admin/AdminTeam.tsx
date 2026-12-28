import { useState } from 'react'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Notice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { useAsync } from '../../hooks/useAsync'
import { formatLagosDateTime } from '../../lib/dates'
import { callRpc } from '../../lib/supabase'
import type { StaffRole } from '../auth/auth-context'
import { AdminField, AdminSection, AdminTitle, DataTable, TextInput, Toggle } from './admin-ui'
import { ROLE_LABELS } from './admin-nav'
import { describeEvent, type AuditEvent } from './audit-format'

/** What each role opens. The database enforces the same rules. */
const ROLE_ACCESS: { role: StaffRole; access: string }[] = [
  {
    role: 'super_admin',
    access:
      'Everything, including recording and editing product costs and expenses, approving affiliate withdrawals and recording payouts, Settings, Team & Permissions and email subscribers. Every other role is included.',
  },
  {
    role: 'order_operator',
    access:
      'Orders, Wholesale (applications, quotes, accounts), Offline Sales (record, payments, returns, refunds), Delivery & POD, and choosing where an order is supplied from.',
  },
  {
    role: 'catalogue_manager',
    access: 'Products, prices, options and Inventory: stock adjustments, moving stock, thresholds.',
  },
  {
    role: 'finance_operator',
    access:
      'View only: Financial reports, product costs, expenses and receipts, Offline Sales and payments, and the Audit log. Cannot add, edit or archive any of them. Can also see Affiliates and Commissions, but not approve withdrawals or record payouts.',
  },
]
const ROLES = ROLE_ACCESS.map((r) => r.role)

interface Member {
  user_id: string
  email: string
  full_name: string | null
  roles: StaffRole[]
  since: string
  last_sign_in_at: string | null
  suspended: boolean
  suspended_at: string | null
  suspend_reason: string | null
  is_you: boolean
}

interface Invitation {
  id: string
  email: string
  roles: StaffRole[]
  created_at: string
  expires_at: string
  expired: boolean
  invited_by_email: string | null
}

interface Staff {
  members: Member[]
  invitations: Invitation[]
  active_super_admins: number
}

type Dialog =
  | { kind: 'roles'; member: Member }
  | { kind: 'suspend'; member: Member }
  | { kind: 'reinstate'; member: Member }
  | { kind: 'revoke'; invitation: Invitation }
  | null

function RolePicker({
  value,
  onChange,
}: {
  value: StaffRole[]
  onChange: (next: StaffRole[]) => void
}) {
  return (
    <div className="space-y-2">
      {ROLE_ACCESS.map((r) => (
        <div key={r.role}>
          <Toggle
            label={ROLE_LABELS[r.role]}
            checked={value.includes(r.role)}
            onChange={(on) => {
              onChange(on ? [...value, r.role] : value.filter((x) => x !== r.role))
            }}
          />
          <p className="ml-7 text-xs text-ink-muted">{r.access}</p>
        </div>
      ))}
    </div>
  )
}

const rolesText = (roles: StaffRole[]) =>
  ROLES.filter((r) => roles.includes(r))
    .map((r) => ROLE_LABELS[r])
    .join(', ')

/** Super admins only: who is on the team, what they can do, and every change made. */
export function AdminTeam() {
  const staff = useAsync(() => callRpc<Staff>('admin_list_staff'), [])
  const history = useAsync(
    () =>
      callRpc<AuditEvent[] | null>('admin_audit_feed', {
        p_entity_types: ['staff', 'staff_suspensions', 'user_roles'],
        p_limit: 30,
      }).then((r) => r ?? []),
    [],
  )
  const [email, setEmail] = useState('')
  const [inviteRoles, setInviteRoles] = useState<StaffRole[]>(['order_operator'])
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [roles, setRoles] = useState<StaffRole[]>([])
  const [reason, setReason] = useState('')
  const [dialogError, setDialogError] = useState<string | null>(null)

  function reload(text: string) {
    setMessage({ ok: true, text })
    setDialog(null)
    staff.reload()
    history.reload()
  }

  async function invite() {
    setMessage(null)
    try {
      await callRpc('admin_invite_staff', { p_email: email.trim(), p_roles: inviteRoles })
      setEmail('')
      reload(
        `Invitation sent to ${email.trim()}. They get their access when they sign in with that email.`,
      )
    } catch (e: unknown) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Not sent.' })
    }
  }

  function start(d: Exclude<Dialog, null>) {
    setReason('')
    setDialogError(null)
    setMessage(null)
    if (d.kind === 'roles') setRoles(d.member.roles)
    setDialog(d)
  }

  async function confirm() {
    if (!dialog) return
    if (dialog.kind !== 'revoke' && reason.trim().length < 3) {
      setDialogError('Add a short reason (at least 3 characters).')
      return
    }
    try {
      if (dialog.kind === 'revoke') {
        await callRpc('admin_revoke_staff_invitation', { p_invitation_id: dialog.invitation.id })
        reload('Invitation withdrawn.')
      } else if (dialog.kind === 'roles') {
        await callRpc('admin_set_staff_roles', {
          p_user_id: dialog.member.user_id,
          p_roles: roles,
          p_reason: reason.trim(),
        })
        reload(
          roles.length === 0
            ? `${dialog.member.email} no longer has admin access.`
            : `Roles saved for ${dialog.member.email}.`,
        )
      } else {
        await callRpc(dialog.kind === 'suspend' ? 'admin_suspend_staff' : 'admin_reinstate_staff', {
          p_user_id: dialog.member.user_id,
          p_reason: reason.trim(),
        })
        reload(
          dialog.kind === 'suspend'
            ? `${dialog.member.email} is suspended and can no longer use the admin area.`
            : `${dialog.member.email} is reinstated.`,
        )
      }
    } catch (e: unknown) {
      setDialogError(e instanceof Error ? e.message : 'Something went wrong')
    }
  }

  return (
    <div className="space-y-8">
      <AdminTitle description="Who can use the admin area and what each person can do. Only super admins see this page; the database enforces every rule here.">
        Team &amp; Permissions
      </AdminTitle>
      {message && <Notice tone={message.ok ? 'success' : 'error'}>{message.text}</Notice>}
      {staff.status === 'loading' && <Spinner label="Loading the team" />}
      {staff.status === 'error' && <Notice tone="error">{staff.error}</Notice>}
      {staff.data && (
        <>
          <AdminSection title="Team members">
            <DataTable
              label="Team members"
              rows={staff.data.members}
              rowKey={(m) => m.user_id}
              columns={[
                {
                  header: 'Person',
                  primary: true,
                  cell: (m) => (
                    <>
                      {m.full_name ?? m.email}
                      {m.is_you && ' (you)'}
                      <span className="block text-xs font-normal text-ink-muted">{m.email}</span>
                    </>
                  ),
                },
                { header: 'Roles', cell: (m) => rolesText(m.roles) || '—' },
                {
                  header: 'Status',
                  cell: (m) =>
                    m.suspended ? (
                      <>
                        <strong className="text-brand-deep">Suspended</strong>
                        <span className="block text-xs text-ink-muted">
                          {m.suspended_at && formatLagosDateTime(m.suspended_at)} · “
                          {m.suspend_reason}”
                        </span>
                      </>
                    ) : (
                      'Active'
                    ),
                },
                {
                  header: 'Last signed in',
                  cell: (m) => (m.last_sign_in_at ? formatLagosDateTime(m.last_sign_in_at) : '—'),
                },
                {
                  header: 'Change',
                  align: 'right',
                  cell: (m) => (
                    <div className="flex flex-wrap justify-end gap-x-3">
                      <button
                        type="button"
                        className="font-semibold underline underline-offset-4"
                        onClick={() => {
                          start({ kind: 'roles', member: m })
                        }}
                      >
                        Roles<span className="sr-only"> for {m.email}</span>
                      </button>
                      {!m.is_you && (
                        <button
                          type="button"
                          className="font-semibold underline underline-offset-4"
                          onClick={() => {
                            start({ kind: m.suspended ? 'reinstate' : 'suspend', member: m })
                          }}
                        >
                          {m.suspended ? 'Reinstate' : 'Suspend'}
                          <span className="sr-only"> {m.email}</span>
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
            <p className="text-xs text-ink-muted">
              {staff.data.active_super_admins} active super admin
              {staff.data.active_super_admins === 1 ? '' : 's'}. The last one cannot be removed,
              demoted or suspended, and nobody can suspend themselves.
            </p>
          </AdminSection>

          <AdminSection
            title="Invite someone"
            description="They receive an email. Access is granted when they sign in with that address using the normal email sign-in link; there is no password to share. Invitations last 7 days."
          >
            <form
              className="grid gap-4 rounded-2xl bg-surface p-5 ring-1 ring-ink/10 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault()
                void invite()
              }}
            >
              <AdminField label="Email address">
                <TextInput
                  type="email"
                  value={email}
                  autoComplete="off"
                  onChange={(e) => {
                    setEmail(e.target.value)
                    setMessage(null)
                  }}
                />
              </AdminField>
              <fieldset>
                <legend className="mb-1 block text-xs font-semibold text-ink-muted uppercase">
                  Roles
                </legend>
                <RolePicker value={inviteRoles} onChange={setInviteRoles} />
              </fieldset>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={!email.trim() || inviteRoles.length === 0}>
                  Send invitation
                </Button>
              </div>
            </form>
            {staff.data.invitations.length > 0 && (
              <DataTable
                label="Open invitations"
                rows={staff.data.invitations}
                rowKey={(i) => i.id}
                columns={[
                  { header: 'Email', primary: true, cell: (i) => i.email },
                  { header: 'Roles', cell: (i) => rolesText(i.roles) },
                  {
                    header: 'Expires',
                    cell: (i) => (i.expired ? 'Expired' : formatLagosDateTime(i.expires_at)),
                  },
                  {
                    header: 'Invited by',
                    cell: (i) => i.invited_by_email ?? '—',
                  },
                  {
                    header: '',
                    align: 'right',
                    cell: (i) => (
                      <button
                        type="button"
                        className="font-semibold underline underline-offset-4"
                        onClick={() => {
                          start({ kind: 'revoke', invitation: i })
                        }}
                      >
                        Withdraw<span className="sr-only"> invitation for {i.email}</span>
                      </button>
                    ),
                  },
                ]}
              />
            )}
          </AdminSection>
        </>
      )}

      <AdminSection title="What each role can do">
        <dl className="grid gap-3 sm:grid-cols-2">
          {ROLE_ACCESS.map((r) => (
            <div key={r.role} className="rounded-xl bg-surface p-3 text-sm ring-1 ring-ink/10">
              <dt className="font-bold text-ink">{ROLE_LABELS[r.role]}</dt>
              <dd className="text-ink-soft">{r.access}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-ink-muted">
          A person can hold several roles. There are no per-person exceptions: access comes only
          from roles.
        </p>
      </AdminSection>

      <AdminSection title="Recent team changes">
        {history.status === 'error' && <Notice tone="error">{history.error}</Notice>}
        {history.data?.length === 0 && <p className="text-sm text-ink-muted">No changes yet.</p>}
        {history.data && history.data.length > 0 && (
          <ol className="space-y-2 text-sm">
            {history.data.map((e) => (
              <li key={e.id}>
                <span className="font-semibold text-ink">{describeEvent(e)}</span>
                <span className="block text-xs text-ink-muted">
                  {formatLagosDateTime(e.created_at)} · {e.actor_email ?? 'System'}
                  {e.entity_type === 'staff' && e.entity_id ? ` · ${e.entity_id}` : ''}
                  {e.reason ? ` · “${e.reason}”` : ''}
                </span>
              </li>
            ))}
          </ol>
        )}
      </AdminSection>

      <ConfirmDialog
        open={dialog !== null}
        destructive={dialog?.kind === 'suspend' || dialog?.kind === 'revoke'}
        title={
          dialog?.kind === 'roles'
            ? `Roles for ${dialog.member.email}`
            : dialog?.kind === 'suspend'
              ? `Suspend ${dialog.member.email}?`
              : dialog?.kind === 'reinstate'
                ? `Reinstate ${dialog.member.email}?`
                : 'Withdraw this invitation?'
        }
        confirmLabel={
          dialog?.kind === 'roles'
            ? 'Save roles'
            : dialog?.kind === 'suspend'
              ? 'Suspend'
              : dialog?.kind === 'reinstate'
                ? 'Reinstate'
                : 'Withdraw'
        }
        onCancel={() => {
          setDialog(null)
        }}
        onConfirm={confirm}
      >
        {dialog?.kind === 'roles' && (
          <>
            <RolePicker value={roles} onChange={setRoles} />
            {roles.length === 0 && (
              <p className="text-sm">With no roles, this person loses all admin access.</p>
            )}
          </>
        )}
        {dialog?.kind === 'suspend' && (
          <p>
            They keep their roles on record but can no longer open or change anything in the admin
            area until reinstated.
          </p>
        )}
        {dialog?.kind === 'reinstate' && (
          <p>Their roles ({rolesText(dialog.member.roles)}) apply again.</p>
        )}
        {dialog?.kind === 'revoke' && (
          <p>The link in the email to {dialog.invitation.email} will no longer give access.</p>
        )}
        {dialog && dialog.kind !== 'revoke' && (
          <label className="block">
            <span className="mb-1 block font-semibold text-ink">Reason (required)</span>
            <TextInput
              value={reason}
              aria-invalid={dialogError ? true : undefined}
              onChange={(e) => {
                setReason(e.target.value)
                setDialogError(null)
              }}
            />
          </label>
        )}
        {dialogError && <p className="font-semibold text-brand-deep">{dialogError}</p>}
      </ConfirmDialog>
    </div>
  )
}
