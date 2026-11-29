-- Piece: Private TV link.
-- Each club gets one secret link (/tv/<token>) that shows the TV screen with no login,
-- so any laptop or smart TV can show it. View only. An Admin can make a new link,
-- which stops the old one working. Only the server (secret key) and the club's own
-- Admins (existing org_admin_read policy) can read it.

alter table organizations add column tv_token text unique;
