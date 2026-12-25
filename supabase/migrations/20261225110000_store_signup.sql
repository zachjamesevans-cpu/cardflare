-- The store signup pass (2026-12-25): one door for a shop owner at
-- /stores/start. A claim now belongs to the account that made it, so
-- approving it can make that account the store's owner straight away,
-- and a claim whose address is proven at the shop's own website domain
-- approves itself.
--
--   claimant_user_id  the signed-in account that made the claim. Null
--                     for a claim from before this, or from an older app
--                     build's anonymous form; approving one of those
--                     invites the claimant's address instead.
--   auto_approved     true when the domain match approved it, so the
--                     admin queue can say a person did not.
--
-- Backward compatible: two nullable/defaulted columns and an index. The
-- code reads around a database without them (42703) until this runs.
--
-- To roll back (nothing else depends on it):
--   begin;
--   drop index if exists public.store_claims_claimant_user_idx;
--   alter table public.store_claims drop column if exists auto_approved;
--   alter table public.store_claims drop column if exists claimant_user_id;
--   commit;

begin;

alter table public.store_claims
  add column if not exists claimant_user_id uuid
    references auth.users (id) on delete set null,
  add column if not exists auto_approved boolean not null default false;

comment on column public.store_claims.claimant_user_id is
  'The account that made the claim (/stores/start). Null for an anonymous claim.';
comment on column public.store_claims.auto_approved is
  'Approved by a proven address at the shop''s own website domain, not by an admin.';

/* The console asks "what has this account claimed?" on every visit. */
create index if not exists store_claims_claimant_user_idx
  on public.store_claims (claimant_user_id, created_at desc)
  where claimant_user_id is not null;

commit;
