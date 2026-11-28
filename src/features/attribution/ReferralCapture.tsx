import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { callRpc, supabase } from '../../lib/supabase'
import { captureReferral, stripReferralParam, type CaptureRpc } from './attribution'

const rpc: CaptureRpc | null = supabase
  ? (code, visitorId, landingPath) =>
      callRpc<{ status: string; expires_at?: string }>('capture_referral', {
        p_code: code,
        p_visitor_id: visitorId,
        p_landing_path: landingPath,
      })
  : null

/** Watches for ?ref= on any page and records the referral. Renders nothing. */
export function ReferralCapture() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('ref')) return
    captureReferral(url, rpc)
      .catch(() => 'invalid' as const)
      .finally(() => {
        const cleaned = stripReferralParam(new URL(window.location.href))
        if (cleaned) void navigate(cleaned, { replace: true })
      })
  }, [location.search, navigate])

  return null
}
