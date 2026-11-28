-- Piece C: Plans and access.
-- Billing is manual for now: the Platform Owner sets these. Automatic checkout can be
-- added later by writing the same columns (billing_customer_id is ready for Stripe).
-- Rules live in lib/plan.ts: a Season Pass club locks the day after access_ends_on;
-- its data is kept 90 days after that.

alter table organizations
  add column plan text not null default 'unlimited' check (plan in ('season_pass', 'unlimited')),
  add column plan_status text not null default 'active' check (plan_status in ('active', 'locked')),
  add column access_ends_on date,
  add column billing_customer_id text,
  add column plan_updated_at timestamptz not null default now(),
  add constraint season_pass_needs_end check (plan <> 'season_pass' or access_ends_on is not null);

-- Existing clubs (SLMC, and any test clubs) start on Unlimited.
