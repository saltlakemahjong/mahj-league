-- Piece B: Club Settings.
-- Contact email shown to players, and a storage folder for each club's logo and favicon.

alter table organizations add column contact_email text;

-- Public bucket: logos and favicons are shown on every screen, so anyone may view them.
-- Only the server (secret key) can upload; each club's files go in a folder named by its id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('club-assets', 'club-assets', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
