# Server Changes Applied on 2026-12-24 (profile photos)

- Access: `ssh olympus` to the Coolify host; only the TaskFlow Supabase stack (served at `taskflow-backend.unimisk.com`, containers ending `l5srp6yqmhmj7kf1dqbtsaxf`) was used.
- Applied: `20261224130000_profile_avatars.sql` as `supabase_admin`, in one transaction. Verified afterwards: `profiles.avatar_url` (text) exists; bucket `avatars` exists, public, 2 MB limit, JPEG/PNG/WebP only.
- Edge Function: added only the profile photo code (`handleAuthAvatar` and the `POST`/`DELETE /auth/me/avatar` route) to the `index.ts` that was already deployed, after backing it up as `index.ts.bak-pre-avatars-20261224`. Rollback: copy that backup over `index.ts`.
- Deliberately not deployed: the billing lock (`./billing.ts`, `getOrgBilling`, the 402 `subscription_required` check) that is in the repo's `index.ts` but was not live. Copying the whole repo file would have switched it on.
- Checks: the deployed file's SHA-256 matched the patched file; the function answers the new route (401 when signed out); public objects in `avatars` are reachable at `https://taskflow-backend.unimisk.com/storage/v1/object/public/avatars/…`.
