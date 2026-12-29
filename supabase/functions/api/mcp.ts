// TaskFlow MCP server: lets AI apps (ChatGPT, Claude, Cursor, any MCP client) read and change a workspace as the signed-in user.
//
// Transport: MCP "Streamable HTTP", stateless. Each POST carries one JSON-RPC message and gets a plain JSON reply; there is no
// session and no server-sent stream, which suits an edge function. Auth: OAuth 2.1 bearer tokens (see the /oauth routes in
// index.ts). Every tool runs through the same HTTP handlers the web app uses, as that user, so roles and permissions are
// exactly the app's: an AI app can never do more than the person could do by hand.
//
// This file has no Deno APIs and no database access, so scripts/test-mcp.mjs can test it with plain Node.

export const MCP_SERVER_NAME = "taskflow";
export const MCP_SERVER_VERSION = "1.0.0";
export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const MCP_SCOPE = "taskflow";

export const ACCESS_TOKEN_TTL_S = 3600; // 1 hour
export const REFRESH_TOKEN_TTL_S = 30 * 24 * 3600; // 30 days, rotated on every use
export const GRANT_TTL_S = 600; // 10 minutes from "Allow" screen to token exchange

// ── Small crypto helpers (Web Crypto: works in Deno and Node 20+) ──

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function base64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Random, URL-safe token with a readable prefix (so a leaked token is recognisable in logs and scanners). */
export function randomToken(prefix: string, bytes = 32): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return `${prefix}_${base64Url(b)}`;
}

/** PKCE S256 check (RFC 7636): base64url(sha256(verifier)) must equal the challenge sent to /authorize. */
export async function pkceMatches(verifier: string, challenge: string): Promise<boolean> {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier || "")) return false;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return base64Url(digest) === challenge;
}

// ── OAuth: client registration and redirect URIs ──

/** https anywhere, or http only on this machine (desktop apps such as Claude Code and Cursor listen on localhost). */
export function isAllowedRedirectUri(raw: unknown): boolean {
  if (typeof raw !== "string" || raw.length > 2000) return false;
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.hash) return false;
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  return false;
}

/** RFC 7591 dynamic client registration body → what we store, or a client-facing error. */
export function validateRegistration(body: any): { client_name: string; redirect_uris: string[] } | { error: string } {
  const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 10) return { error: "redirect_uris must list 1 to 10 URLs." };
  if (!uris.every(isAllowedRedirectUri)) return { error: "Each redirect URI must be https, or http on localhost." };
  const grants = body?.grant_types;
  if (grants !== undefined && (!Array.isArray(grants) || grants.some((g: unknown) => g !== "authorization_code" && g !== "refresh_token"))) {
    return { error: "Only the authorization_code and refresh_token grant types are supported." };
  }
  const method = body?.token_endpoint_auth_method;
  if (method !== undefined && method !== "none") return { error: "Only public clients (token_endpoint_auth_method none, with PKCE) are supported." };
  const name = String(body?.client_name ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 80) || "AI app";
  return { client_name: name, redirect_uris: [...new Set(uris as string[])] };
}

/** OAuth metadata. `base` is the public URL of this API (no trailing slash); everything lives under it. */
export function protectedResourceMetadata(base: string) {
  return {
    resource: `${base}/mcp`,
    authorization_servers: [base],
    scopes_supported: [MCP_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "TaskFlow",
    resource_documentation: "https://taskflow.unimisk.com/docs",
  };
}

export function authServerMetadata(base: string) {
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [MCP_SCOPE],
  };
}

export function wwwAuthenticate(base: string, error?: string): string {
  return `Bearer realm="TaskFlow", resource_metadata="${base}/.well-known/oauth-protected-resource"` +
    (error ? `, error="${error}"` : "");
}

// ── Tools ──

export type McpUser = { id: string; email?: string | null; role: string; org_id: string | null; full_name?: string | null };
export type BackendResult = { ok: boolean; status: number; data: any };
/** Calls one of the app's own API routes as the signed-in user (index.ts wires this to the real handlers). */
export type Backend = (method: string, path: string, body?: unknown) => Promise<BackendResult>;
export type ToolContext = { user: McpUser; call: Backend; appUrl: string };

class ToolError extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
function optDate(v: unknown, field: string): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || !DATE.test(v) || Number.isNaN(Date.parse(v))) throw new ToolError(`${field} must be a date like 2026-12-31.`);
  return v;
}
function optTime(v: unknown, field: string): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || !TIME.test(v)) throw new ToolError(`${field} must be a 24-hour time like 14:30.`);
  return v;
}
function optPriority(v: unknown): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (!["low", "medium", "high"].includes(String(v))) throw new ToolError("priority must be low, medium or high.");
  return String(v);
}
function needId(v: unknown, field: string): string {
  const s = str(v);
  if (!UUID.test(s)) throw new ToolError(`${field} must be an ID returned by a list tool.`);
  return s;
}
function limitOf(v: unknown, def = 25): number {
  const n = Number(v ?? def);
  return Number.isFinite(n) ? Math.min(100, Math.max(1, Math.floor(n))) : def;
}

async function must(ctx: ToolContext, method: string, path: string, body?: unknown): Promise<any> {
  const r = await ctx.call(method, path, body);
  if (r.ok) return r.data;
  const msg = (r.data && (r.data.error || r.data.message)) || `Request failed (${r.status}).`;
  throw new ToolError(String(msg));
}

type Member = { id: string; email: string | null; full_name: string | null; role: string };
async function loadMembers(ctx: ToolContext): Promise<Member[]> {
  const rows = await must(ctx, "GET", "/auth/profiles");
  return Array.isArray(rows) ? rows : [];
}
const memberName = (m: Member | undefined) => (m ? m.full_name || m.email || "Unknown" : "Unknown");

/** "me", an ID, an email or a name → one member. Refuses to guess between two people. */
export function resolvePerson(input: string, members: Member[], selfId: string): Member {
  const q = input.trim().toLowerCase();
  if (!q) throw new ToolError("A person's name or email is empty.");
  if (["me", "myself", "self", "i"].includes(q)) {
    const me = members.find((m) => m.id === selfId);
    if (me) return me;
  }
  const exact = members.filter((m) => m.id.toLowerCase() === q || (m.email || "").toLowerCase() === q || (m.full_name || "").toLowerCase() === q);
  if (exact.length === 1) return exact[0];
  const partial = exact.length ? exact : members.filter((m) =>
    (m.full_name || "").toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) ||
    (m.full_name || "").toLowerCase().startsWith(q) || (m.email || "").toLowerCase().startsWith(q));
  if (partial.length === 1) return partial[0];
  if (!partial.length) throw new ToolError(`No one called "${input}" is in this workspace. Use list_members to see who is.`);
  const options = partial.slice(0, 6).map((m) => `${memberName(m)} <${m.email ?? "no email"}>`).join(", ");
  throw new ToolError(`"${input}" matches more than one person: ${options}. Use their email instead.`);
}

async function resolvePeople(ctx: ToolContext, v: unknown): Promise<string[] | undefined> {
  if (v === undefined || v === null) return undefined;
  const list = Array.isArray(v) ? v : [v];
  if (!list.length) return [];
  const members = await loadMembers(ctx);
  return [...new Set(list.map((p) => resolvePerson(String(p), members, ctx.user.id).id))];
}

async function resolveProject(ctx: ToolContext, v: unknown): Promise<string | null | undefined> {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const q = String(v).trim().toLowerCase();
  const projects: any[] = (await must(ctx, "GET", "/projects")) || [];
  const hit = projects.filter((p) => String(p.id).toLowerCase() === q || String(p.name || "").toLowerCase() === q);
  const found = hit.length ? hit : projects.filter((p) => String(p.name || "").toLowerCase().includes(q));
  if (found.length === 1) return found[0].id;
  if (!found.length) throw new ToolError(`No project called "${v}". Use list_projects to see them.`);
  throw new ToolError(`"${v}" matches more than one project: ${found.slice(0, 6).map((p) => p.name).join(", ")}.`);
}

function taskView(t: any, names: Map<string, string>) {
  return {
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority ?? null,
    due_date: t.due_date ?? null,
    due_time: t.due_time ?? null,
    project: t.project_name ?? null,
    assignees: (t.assignee_ids || []).map((id: string) => names.get(id) || id),
    parent_task_id: t.parent_task_id ?? null,
  };
}

function meetingView(m: any, names: Map<string, string>) {
  return {
    id: m.id,
    title: m.title,
    status: m.status ?? null,
    date: m.meeting_date ?? null,
    time: m.meeting_time ?? null,
    project: m.project_name ?? null,
    attendees: (m.assignee_ids || []).map((id: string) => names.get(id) || id),
  };
}

async function nameMap(ctx: ToolContext): Promise<Map<string, string>> {
  const members = await loadMembers(ctx).catch(() => [] as Member[]);
  return new Map(members.map((m) => [m.id, memberName(m)]));
}

type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, boolean | string>;
  run: (args: any, ctx: ToolContext) => Promise<unknown>;
};

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const peopleSchema = {
  type: "array",
  items: { type: "string" },
  description: 'People by name, email or "me". Replaces the current list when updating.',
};
const TASK_STATUSES = ["pending", "in_progress", "blocked", "submitted", "changes_requested", "rejected", "completed"];

export const TOOLS: Tool[] = [
  {
    name: "whoami",
    title: "Who am I",
    description: "The signed-in TaskFlow user, their role (admin, manager or employee) and today's date. Call this first if you need to know what the user may do.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { ...READ, title: "Who am I" },
    run: async (_a, ctx) => {
      const members = await loadMembers(ctx).catch(() => [] as Member[]);
      const me = members.find((m) => m.id === ctx.user.id);
      return {
        id: ctx.user.id,
        name: me?.full_name ?? ctx.user.full_name ?? null,
        email: me?.email ?? ctx.user.email ?? null,
        role: ctx.user.role,
        has_workspace: !!ctx.user.org_id,
        today: new Date().toISOString().slice(0, 10),
        app_url: ctx.appUrl,
      };
    },
  },
  {
    name: "list_tasks",
    title: "List tasks",
    description: "Tasks the user can see, newest first. Admins see the whole workspace, managers see their teams' tasks, employees see their own. Filter by status, person, project, due-date range or text.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: [...TASK_STATUSES, "open", "overdue"], description: '"open" = not completed; "overdue" = open and past its due date.' },
        assignee: { type: "string", description: 'Only tasks for this person (name, email or "me").' },
        project: { type: "string", description: "Project name or ID." },
        due_from: { type: "string", description: "Earliest due date, YYYY-MM-DD." },
        due_to: { type: "string", description: "Latest due date, YYYY-MM-DD." },
        query: { type: "string", description: "Text to find in the title or description." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 25 },
      },
      additionalProperties: false,
    },
    annotations: { ...READ, title: "List tasks" },
    run: async (a, ctx) => {
      const all: any[] = (await must(ctx, "GET", "/tasks")) || [];
      const names = await nameMap(ctx);
      const today = new Date().toISOString().slice(0, 10);
      const from = optDate(a.due_from, "due_from");
      const to = optDate(a.due_to, "due_to");
      let personId: string | undefined;
      if (str(a.assignee)) {
        const members = await loadMembers(ctx);
        personId = resolvePerson(str(a.assignee), members, ctx.user.id).id;
      }
      let projectId: string | null | undefined;
      if (str(a.project)) projectId = await resolveProject(ctx, a.project);
      const q = str(a.query).toLowerCase();
      const rows = all.filter((t) => {
        if (a.status === "open" && t.status === "completed") return false;
        if (a.status === "overdue" && (t.status === "completed" || !t.due_date || t.due_date >= today)) return false;
        if (a.status && !["open", "overdue"].includes(a.status) && t.status !== a.status) return false;
        if (personId && !(t.assignee_ids || []).includes(personId)) return false;
        if (projectId && t.project_id !== projectId) return false;
        if (from && (!t.due_date || t.due_date < from)) return false;
        if (to && (!t.due_date || t.due_date > to)) return false;
        if (q && !`${t.title ?? ""} ${t.description ?? ""}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const limit = limitOf(a.limit);
      return { total: rows.length, showing: Math.min(limit, rows.length), tasks: rows.slice(0, limit).map((t) => taskView(t, names)) };
    },
  },
  {
    name: "get_task",
    title: "Get a task",
    description: "Everything about one task: description, assignees, dates, project and subtasks.",
    inputSchema: { type: "object", properties: { task_id: { type: "string" } }, required: ["task_id"], additionalProperties: false },
    annotations: { ...READ, title: "Get a task" },
    run: async (a, ctx) => {
      const t = await must(ctx, "GET", `/tasks/${needId(a.task_id, "task_id")}`);
      const names = await nameMap(ctx);
      return {
        ...taskView(t, names),
        description: t.description ?? null,
        created_at: t.created_at ?? null,
        created_by: t.created_by ? names.get(t.created_by) || t.created_by : null,
        subtasks: (t.subtasks || []).map((s: any) => taskView(s, names)),
      };
    },
  },
  {
    name: "create_task",
    title: "Create a task",
    description: "Create a task and optionally assign it. Assignees are told by the app (push, and WhatsApp when set up). Managers can only assign people in their teams.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", maxLength: 200 },
        description: { type: "string" },
        assignees: peopleSchema,
        due_date: { type: "string", description: "YYYY-MM-DD" },
        due_time: { type: "string", description: "24-hour HH:MM" },
        priority: { type: "string", enum: ["low", "medium", "high"] },
        project: { type: "string", description: "Project name or ID." },
        parent_task_id: { type: "string", description: "Make this a subtask of that task." },
      },
      required: ["title"],
      additionalProperties: false,
    },
    annotations: { ...WRITE, title: "Create a task" },
    run: async (a, ctx) => {
      const title = str(a.title);
      if (!title) throw new ToolError("title is required.");
      const body: Record<string, unknown> = {
        title: title.slice(0, 200),
        description: str(a.description) || null,
        priority: optPriority(a.priority) ?? "medium",
        due_date: optDate(a.due_date, "due_date") ?? null,
        due_time: optTime(a.due_time, "due_time") ?? null,
        assignee_ids: (await resolvePeople(ctx, a.assignees)) ?? [],
        project_id: (await resolveProject(ctx, a.project)) ?? null,
      };
      if (a.parent_task_id) body.parent_task_id = needId(a.parent_task_id, "parent_task_id");
      const t = await must(ctx, "POST", "/tasks", body);
      return { created: taskView(t, await nameMap(ctx)) };
    },
  },
  {
    name: "update_task",
    title: "Update a task",
    description: "Change a task's title, description, assignees, due date, priority or project. Only admins and managers can edit tasks. Leave out what should not change.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        title: { type: "string", maxLength: 200 },
        description: { type: "string" },
        assignees: peopleSchema,
        due_date: { type: ["string", "null"], description: "YYYY-MM-DD, or null to clear." },
        due_time: { type: ["string", "null"], description: "HH:MM, or null to clear." },
        priority: { type: "string", enum: ["low", "medium", "high"] },
        project: { type: ["string", "null"], description: "Project name or ID, or null to remove." },
      },
      required: ["task_id"],
      additionalProperties: false,
    },
    annotations: { ...WRITE, idempotentHint: true, title: "Update a task" },
    run: async (a, ctx) => {
      const id = needId(a.task_id, "task_id");
      const body: Record<string, unknown> = {};
      if (a.title !== undefined) { if (!str(a.title)) throw new ToolError("title cannot be empty."); body.title = str(a.title).slice(0, 200); }
      if (a.description !== undefined) body.description = a.description === null ? null : String(a.description);
      if (a.priority !== undefined) body.priority = optPriority(a.priority);
      if (a.due_date !== undefined) body.due_date = optDate(a.due_date, "due_date") ?? null;
      if (a.due_time !== undefined) body.due_time = optTime(a.due_time, "due_time") ?? null;
      if (a.assignees !== undefined) body.assignee_ids = await resolvePeople(ctx, a.assignees);
      if (a.project !== undefined) body.project_id = await resolveProject(ctx, a.project);
      if (!Object.keys(body).length) throw new ToolError("Nothing to change: pass at least one field.");
      const t = await must(ctx, "PATCH", `/tasks/${id}`, body);
      return { updated: taskView(t, await nameMap(ctx)) };
    },
  },
  {
    name: "set_task_status",
    title: "Set task status",
    description: "Move a task to pending, in_progress, blocked or completed. When an employee or manager marks their task completed, it is submitted for review (the app's approval flow) instead of being closed straight away.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        status: { type: "string", enum: ["pending", "in_progress", "blocked", "completed"] },
        note: { type: "string", description: "Optional note for the reviewer when submitting." },
      },
      required: ["task_id", "status"],
      additionalProperties: false,
    },
    annotations: { ...WRITE, idempotentHint: true, title: "Set task status" },
    run: async (a, ctx) => {
      const id = needId(a.task_id, "task_id");
      const status = String(a.status || "");
      if (!["pending", "in_progress", "blocked", "completed"].includes(status)) throw new ToolError("status must be pending, in_progress, blocked or completed.");
      if (status === "completed" && ctx.user.role !== "admin") {
        await must(ctx, "POST", `/tasks/${id}/submit`, { note: str(a.note) });
        return { task_id: id, status: "submitted", message: "Submitted for review. A reviewer will approve it or ask for changes." };
      }
      await must(ctx, "PATCH", `/tasks/${id}/status`, { status });
      return { task_id: id, status };
    },
  },
  {
    name: "review_task",
    title: "Review a submitted task",
    description: "Approve a task that was submitted for review, or send it back with requested changes. Admins and managers only. A manager's approval passes the task on to an admin.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        decision: { type: "string", enum: ["approve", "request_changes"] },
        note: { type: "string", description: "Required when requesting changes." },
      },
      required: ["task_id", "decision"],
      additionalProperties: false,
    },
    annotations: { ...WRITE, title: "Review a task" },
    run: async (a, ctx) => {
      const id = needId(a.task_id, "task_id");
      if (a.decision === "approve") {
        await must(ctx, "POST", `/tasks/${id}/approve`, { note: str(a.note) });
        return { task_id: id, decision: "approved" };
      }
      if (a.decision !== "request_changes") throw new ToolError("decision must be approve or request_changes.");
      if (!str(a.note)) throw new ToolError("Say what needs to change in note.");
      await must(ctx, "POST", `/tasks/${id}/request-changes`, { note: str(a.note) });
      return { task_id: id, decision: "changes_requested" };
    },
  },
  {
    name: "delete_task",
    title: "Delete a task",
    description: "Permanently delete a task. Confirm with the user first. The app decides whether this user may delete it.",
    inputSchema: { type: "object", properties: { task_id: { type: "string" } }, required: ["task_id"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false, title: "Delete a task" },
    run: async (a, ctx) => {
      const id = needId(a.task_id, "task_id");
      await must(ctx, "DELETE", `/tasks/${id}`);
      return { deleted: id };
    },
  },
  {
    name: "list_meetings",
    title: "List meetings",
    description: "Meetings the user can see, soonest first. Filter by date range or text.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "Earliest date, YYYY-MM-DD." },
        to: { type: "string", description: "Latest date, YYYY-MM-DD." },
        query: { type: "string", description: "Text to find in the title or description." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 25 },
      },
      additionalProperties: false,
    },
    annotations: { ...READ, title: "List meetings" },
    run: async (a, ctx) => {
      const all: any[] = (await must(ctx, "GET", "/meetings")) || [];
      const from = optDate(a.from, "from");
      const to = optDate(a.to, "to");
      const q = str(a.query).toLowerCase();
      const rows = all.filter((m) => {
        if (from && (!m.meeting_date || m.meeting_date < from)) return false;
        if (to && (!m.meeting_date || m.meeting_date > to)) return false;
        if (q && !`${m.title ?? ""} ${m.description ?? ""}`.toLowerCase().includes(q)) return false;
        return true;
      }).sort((x, y) => `${x.meeting_date ?? "9999"} ${x.meeting_time ?? ""}`.localeCompare(`${y.meeting_date ?? "9999"} ${y.meeting_time ?? ""}`));
      const names = await nameMap(ctx);
      const limit = limitOf(a.limit);
      return { total: rows.length, showing: Math.min(limit, rows.length), meetings: rows.slice(0, limit).map((m) => meetingView(m, names)) };
    },
  },
  {
    name: "create_meeting",
    title: "Schedule a meeting",
    description: "Schedule a meeting and invite people. Attendees are told by the app.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", maxLength: 200 },
        date: { type: "string", description: "YYYY-MM-DD" },
        time: { type: "string", description: "24-hour HH:MM" },
        attendees: peopleSchema,
        description: { type: "string" },
        project: { type: "string", description: "Project name or ID." },
      },
      required: ["title", "date"],
      additionalProperties: false,
    },
    annotations: { ...WRITE, title: "Schedule a meeting" },
    run: async (a, ctx) => {
      const title = str(a.title);
      if (!title) throw new ToolError("title is required.");
      const date = optDate(a.date, "date");
      if (!date) throw new ToolError("date is required.");
      const m = await must(ctx, "POST", "/meetings", {
        title: title.slice(0, 200),
        description: str(a.description) || null,
        meeting_date: date,
        meeting_time: optTime(a.time, "time") ?? null,
        assignee_ids: (await resolvePeople(ctx, a.attendees)) ?? [],
        project_id: (await resolveProject(ctx, a.project)) ?? null,
      });
      return { created: meetingView(m, await nameMap(ctx)) };
    },
  },
  {
    name: "update_meeting",
    title: "Update a meeting",
    description: "Change a meeting's title, date, time, attendees, description or project. Leave out what should not change.",
    inputSchema: {
      type: "object",
      properties: {
        meeting_id: { type: "string" },
        title: { type: "string", maxLength: 200 },
        date: { type: "string", description: "YYYY-MM-DD" },
        time: { type: ["string", "null"], description: "HH:MM, or null to clear." },
        attendees: peopleSchema,
        description: { type: "string" },
        project: { type: ["string", "null"] },
      },
      required: ["meeting_id"],
      additionalProperties: false,
    },
    annotations: { ...WRITE, idempotentHint: true, title: "Update a meeting" },
    run: async (a, ctx) => {
      const id = needId(a.meeting_id, "meeting_id");
      const body: Record<string, unknown> = {};
      if (a.title !== undefined) { if (!str(a.title)) throw new ToolError("title cannot be empty."); body.title = str(a.title).slice(0, 200); }
      if (a.date !== undefined) body.meeting_date = optDate(a.date, "date") ?? null;
      if (a.time !== undefined) body.meeting_time = optTime(a.time, "time") ?? null;
      if (a.description !== undefined) body.description = a.description === null ? null : String(a.description);
      if (a.attendees !== undefined) body.assignee_ids = await resolvePeople(ctx, a.attendees);
      if (a.project !== undefined) body.project_id = await resolveProject(ctx, a.project);
      if (!Object.keys(body).length) throw new ToolError("Nothing to change: pass at least one field.");
      const m = await must(ctx, "PATCH", `/meetings/${id}`, body);
      return { updated: meetingView(m, await nameMap(ctx)) };
    },
  },
  {
    name: "list_projects",
    title: "List projects",
    description: "Projects in the workspace that the user can see.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { ...READ, title: "List projects" },
    run: async (_a, ctx) => {
      const rows: any[] = (await must(ctx, "GET", "/projects")) || [];
      return { projects: rows.map((p) => ({ id: p.id, name: p.name, description: p.description ?? null, archived: !!p.archived_at })) };
    },
  },
  {
    name: "create_project",
    title: "Create a project",
    description: "Create a project to group tasks and meetings. The app decides whether this user may create projects.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", maxLength: 120 }, description: { type: "string" } },
      required: ["name"],
      additionalProperties: false,
    },
    annotations: { ...WRITE, title: "Create a project" },
    run: async (a, ctx) => {
      const name = str(a.name);
      if (!name) throw new ToolError("name is required.");
      const p = await must(ctx, "POST", "/projects", { name: name.slice(0, 120), description: str(a.description) || null });
      return { created: { id: p?.id, name: p?.name ?? name } };
    },
  },
  {
    name: "list_members",
    title: "List workspace members",
    description: "People in the workspace with their role, so tasks and meetings can be assigned by name.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { ...READ, title: "List members" },
    run: async (_a, ctx) => {
      const members = await loadMembers(ctx);
      return { members: members.map((m) => ({ id: m.id, name: m.full_name, email: m.email, role: m.role })) };
    },
  },
];

const TOOL_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

export function toolList() {
  return TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations }));
}

export async function callTool(name: string, args: unknown, ctx: ToolContext) {
  const tool = TOOL_BY_NAME.get(name);
  if (!tool) return null;
  try {
    const result = await tool.run(args && typeof args === "object" ? args : {}, ctx);
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
      structuredContent: result as Record<string, unknown>,
      isError: false,
    };
  } catch (e) {
    // Tool errors go back to the model (isError) so it can fix the call or tell the user; they are not protocol errors.
    const message = e instanceof ToolError ? e.message : "TaskFlow could not complete that. Please try again.";
    if (!(e instanceof ToolError)) console.error("[mcp] tool", name, (e as Error)?.message);
    return { content: [{ type: "text", text: message }], isError: true };
  }
}

// ── JSON-RPC ──

export const INSTRUCTIONS =
  "TaskFlow is a team task manager. Use these tools to read and change the user's workspace as them: tasks, meetings, projects " +
  "and members. People can be named by name, email or \"me\"; IDs come from the list tools. Dates are YYYY-MM-DD and times " +
  "are 24-hour HH:MM. The app enforces the user's role, so if a tool says the user is not allowed, tell them rather than retrying. " +
  "Confirm with the user before deleting anything.";

type RpcMessage = { jsonrpc?: string; id?: string | number | null; method?: string; params?: any };
const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const rpcResult = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });

/** One JSON-RPC message → its reply, or null for a notification (the HTTP layer answers 202). */
export async function handleRpc(msg: RpcMessage, ctx: ToolContext): Promise<Record<string, unknown> | null> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError((msg as RpcMessage)?.id, -32600, "Invalid JSON-RPC request.");
  }
  const isNotification = msg.id === undefined || msg.id === null;
  if (isNotification) return null; // notifications/initialized, notifications/cancelled, …: nothing to do statelessly
  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion || "");
      return rpcResult(msg.id, {
        protocolVersion: MCP_PROTOCOL_VERSIONS.includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: MCP_SERVER_NAME, title: "TaskFlow", version: MCP_SERVER_VERSION, websiteUrl: ctx.appUrl },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return rpcResult(msg.id, {});
    case "tools/list":
      return rpcResult(msg.id, { tools: toolList() });
    case "tools/call": {
      const name = String(msg.params?.name || "");
      const out = await callTool(name, msg.params?.arguments, ctx);
      if (!out) return rpcError(msg.id, -32602, `Unknown tool: ${name}`);
      return rpcResult(msg.id, out);
    }
    case "resources/list":
      return rpcResult(msg.id, { resources: [] });
    case "prompts/list":
      return rpcResult(msg.id, { prompts: [] });
    default:
      return rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}
