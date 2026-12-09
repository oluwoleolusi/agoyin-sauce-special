-- =============================================================================
-- New stock movement reasons (own file: Postgres will not use an enum value in
-- the transaction that adds it).
--   transfer             stock moved between two places (e.g. allocating the
--                        old, unassigned Lagos balance to Mainland or Island)
--   location_correction  an order's or offline sale's stock was recorded at the
--                        wrong place: put back there, taken from the right one
-- Version note: migration versions continue after 20261213130000, which is
-- already applied; versions are ordering keys, not calendar dates.
-- =============================================================================

alter type public.inventory_movement_reason add value if not exists 'transfer';
alter type public.inventory_movement_reason add value if not exists 'location_correction';
