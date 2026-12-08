-- =============================================================================
-- Permissions audit (hardening, no behaviour change for staff).
--
-- These staff functions were created without revoking the default PUBLIC
-- execute grant, so anonymous visitors could call them. Each one already
-- refuses anyone without the right staff role (has_role), so nothing was
-- exposed; this makes the database refuse anonymous calls outright, as it
-- does for every other admin function. Signed-in staff are unaffected.
-- =============================================================================

revoke execute on function public.admin_create_affiliate(text, text) from public, anon;
revoke execute on function public.admin_record_pod_collection(uuid, public.pod_collection_status, text) from public, anon;
revoke execute on function public.admin_remove_rate_band(uuid, text) from public, anon;
revoke execute on function public.admin_set_pod_restriction(text, uuid, boolean, text) from public, anon;
revoke execute on function public.admin_set_rate_band(uuid, integer, bigint, text) from public, anon;
revoke execute on function public.admin_update_order_status(uuid, public.order_status, text) from public, anon;

grant execute on function public.admin_create_affiliate(text, text) to authenticated;
grant execute on function public.admin_record_pod_collection(uuid, public.pod_collection_status, text) to authenticated;
grant execute on function public.admin_remove_rate_band(uuid, text) to authenticated;
grant execute on function public.admin_set_pod_restriction(text, uuid, boolean, text) to authenticated;
grant execute on function public.admin_set_rate_band(uuid, integer, bigint, text) to authenticated;
grant execute on function public.admin_update_order_status(uuid, public.order_status, text) to authenticated;
