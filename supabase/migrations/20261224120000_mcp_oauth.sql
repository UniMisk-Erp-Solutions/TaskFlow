-- TaskFlow MCP server: OAuth 2.1 so AI apps (ChatGPT, Claude, Cursor and others) can act in a workspace as the signed-in user.
-- Only the edge function (service role) reads or writes these tables. RLS is on with no policies, so the public API sees nothing.
-- Codes and tokens are stored as SHA-256 hashes, never in plain text.

-- Apps that registered themselves (OAuth dynamic client registration, RFC 7591). Public clients: no secret, PKCE is required.
create table if not exists public.mcp_oauth_clients (
  client_id text primary key,
  client_name text not null default 'AI app',
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

-- One sign-in attempt. Created by /oauth/authorize, approved by the user on the consent page (which sets user_id and code_hash),
-- then exchanged once for tokens at /oauth/token. Lives 10 minutes.
create table if not exists public.mcp_oauth_grants (
  id uuid primary key default gen_random_uuid(),
  client_id text not null references public.mcp_oauth_clients (client_id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  state text,
  user_id uuid references auth.users (id) on delete cascade,
  code_hash text unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists mcp_oauth_grants_expires_idx on public.mcp_oauth_grants (expires_at);

-- One connection between a user and an app. The access token lasts an hour; the refresh token rotates on every use.
create table if not exists public.mcp_oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  client_id text not null references public.mcp_oauth_clients (client_id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  access_hash text not null unique,
  refresh_hash text not null unique,
  access_expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists mcp_oauth_tokens_user_idx on public.mcp_oauth_tokens (user_id);

alter table public.mcp_oauth_clients enable row level security;
alter table public.mcp_oauth_grants enable row level security;
alter table public.mcp_oauth_tokens enable row level security;
revoke all on public.mcp_oauth_clients, public.mcp_oauth_grants, public.mcp_oauth_tokens from anon, authenticated;
