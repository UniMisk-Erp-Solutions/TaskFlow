-- Profile photos. The API (service role) writes them; the bucket is public so an <img> can show one without a signed URL.
-- Each user has one object, avatars/<user id>/<timestamp>.jpg; the timestamp makes every new photo a new URL, so caches never show an old one.
alter table public.profiles add column if not exists avatar_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
