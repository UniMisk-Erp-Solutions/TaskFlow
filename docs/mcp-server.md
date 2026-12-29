# TaskFlow MCP server

TaskFlow is an MCP server, so people can use their workspace from ChatGPT, Claude, Cursor, Claude Code and any other app that supports remote MCP servers with OAuth: "what's overdue for Anita?", "assign the billing page to Preet for Friday", "approve the tasks waiting for me".

- **Server URL:** `<VITE_API_URL>/mcp`, for example `https://<api-host>/functions/v1/api/mcp`. Each user can copy it from **Profile → Use TaskFlow from AI apps**.
- **Sign-in:** OAuth 2.1 with PKCE and dynamic client registration. The user signs in to TaskFlow and clicks **Allow** on `/oauth/consent`.
- **Permissions:** every tool calls the app's own API handlers as that user (`aiDispatch`), so roles, team limits, the review flow and the billing lock behave exactly as they do in the web app.

## Tools

| Tool | What it does |
| --- | --- |
| `whoami` | The signed-in user, role and today's date |
| `list_tasks` | Tasks the user can see; filter by status (`open`, `overdue`, …), person, project, due range, text |
| `get_task` | One task with its subtasks |
| `create_task` | Create and assign a task (people by name, email or "me") |
| `update_task` | Edit title, description, assignees, due date, priority, project (admins and managers) |
| `set_task_status` | pending / in_progress / blocked / completed. For non-admins, "completed" submits the task for review |
| `review_task` | Approve, or request changes on, a submitted task (admins and managers) |
| `delete_task` | Delete a task (admins; marked destructive so apps ask first) |
| `list_meetings`, `create_meeting`, `update_meeting` | Meetings |
| `list_projects`, `create_project` | Projects |
| `list_members` | People in the workspace |

## Files

- `supabase/functions/api/mcp.ts`: protocol (JSON-RPC over stateless Streamable HTTP), tools and OAuth helpers. No Deno or database code.
- `supabase/functions/api/index.ts`: routes `/mcp`, `/oauth/*` and `/.well-known/*` (`handleMcpRoutes`) and stores clients, grants and tokens.
- `supabase/migrations/20261224120000_mcp_oauth.sql`: `mcp_oauth_clients`, `mcp_oauth_grants`, `mcp_oauth_tokens` (RLS on, service role only; codes and tokens stored as SHA-256 hashes).
- `frontend/src/OAuthConsent.jsx`: the Allow / Deny page. `frontend/src/components/AiConnectionsCard.jsx`: server URL and connected apps on the Profile page.
- `scripts/test-mcp.mjs`: tests, run with `node --test scripts/test-mcp.mjs`.

## Deploying

1. Apply the migration to the production database.
2. Deploy the `api` function. It must accept requests without a Supabase JWT, as the WhatsApp and GitHub webhooks already do. AI apps send TaskFlow's own `tfm_…` token instead.
3. Environment (all optional):
   - `MCP_PUBLIC_URL`: public base URL of the API, if it differs from `PUBLIC_API_ORIGIN` (or `SUPABASE_PUBLIC_URL`) + `/functions/v1/api`. It is the OAuth issuer and must be exactly what clients see.
   - `APP_URL`: the web app, used for the consent page. Defaults to the first `FRONTEND_URL`, then `https://taskflow.unimisk.com`.
4. Deploy the frontend (adds `/oauth/consent` and the Profile card).

### Check it

```bash
API=https://<api-host>/functions/v1/api
curl -s $API/.well-known/oauth-protected-resource      # JSON with resource = $API/mcp
curl -s $API/.well-known/oauth-authorization-server    # issuer = $API
curl -si -X POST $API/mcp -H 'content-type: application/json' -d '{}' | head -5   # 401 with WWW-Authenticate
npx @modelcontextprotocol/inspector                    # connect to $API/mcp, sign in, call whoami
```

### OAuth discovery under a path

The issuer has a path (`/functions/v1/api`). Clients that follow the current MCP spec find the metadata at `$API/.well-known/oauth-authorization-server` or `$API/.well-known/openid-configuration`, and both are served. Some clients only look at the host root (`https://<api-host>/.well-known/oauth-authorization-server/functions/v1/api`), which is outside the function. If a client cannot find the sign-in, either:
- route `https://<api-host>/.well-known/oauth-authorization-server/*` and `/.well-known/oauth-protected-resource/*` to the function in the proxy (Traefik or Cloudflare), or
- serve the API on its own domain (for example `mcp.taskflow.unimisk.com` → the function root) and set `MCP_PUBLIC_URL` to it. Everything then lives at the root, which every client supports.

## Connecting an app

- **Claude (claude.ai / desktop):** Settings → Connectors → Add custom connector → paste the URL → Connect.
- **ChatGPT:** Settings → Apps & Connectors → Advanced → Developer mode, then Create → paste the URL, authentication OAuth.
- **Cursor:** add `{ "mcpServers": { "taskflow": { "url": "<server URL>" } } }` to `.cursor/mcp.json`.
- **Claude Code:** `claude mcp add --transport http taskflow <server URL>`, then `/mcp` to sign in.

Users see and disconnect apps under **Profile → Use TaskFlow from AI apps**. Access tokens last 1 hour and refresh tokens 30 days, rotating on every use.

## Limits (v1)

- No attachments, chat, files, whiteboard, leave or timer tools yet.
- Signing in with Google from the consent page returns to `/app` instead of the consent page. Open the connection link from the AI app again afterwards, or sign in with email.
