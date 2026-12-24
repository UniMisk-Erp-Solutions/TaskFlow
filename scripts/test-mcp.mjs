// Tests for supabase/functions/api/mcp.ts (MCP protocol, tools, OAuth helpers). No network, no database: the app's API is faked.
// Run: node scripts/test-mcp.mjs   (Node 22.18+ / 24 runs the .ts file directly)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  handleRpc, isAllowedRedirectUri, pkceMatches, resolvePerson, validateRegistration, authServerMetadata,
  protectedResourceMetadata, wwwAuthenticate, randomToken, sha256Hex, TOOLS,
} from '../supabase/functions/api/mcp.ts';

const ME = '11111111-1111-4111-8111-111111111111';
const ANITA = '22222222-2222-4222-8222-222222222222';
const ANIL = '33333333-3333-4333-8333-333333333333';
const TASK = '44444444-4444-4444-8444-444444444444';
const PROJ = '55555555-5555-4555-8555-555555555555';

const members = [
  { id: ME, email: 'me@acme.test', full_name: 'Hasti Admin', role: 'admin' },
  { id: ANITA, email: 'anita@acme.test', full_name: 'Anita Rao', role: 'employee' },
  { id: ANIL, email: 'anil@acme.test', full_name: 'Anil Shah', role: 'employee' },
];
const tasks = [
  { id: TASK, title: 'Ship billing page', status: 'in_progress', priority: 'high', due_date: '2020-01-01', assignee_ids: [ANITA], project_id: PROJ, project_name: 'Web' },
  { id: '66666666-6666-4666-8666-666666666666', title: 'Write docs', status: 'completed', due_date: '2020-01-01', assignee_ids: [ME] },
  { id: '77777777-7777-4777-8777-777777777777', title: 'Plan Q1', status: 'pending', due_date: '2999-01-01', assignee_ids: [ANIL] },
];

function fakeCtx(role = 'admin') {
  const calls = [];
  const call = async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === 'GET' && path === '/auth/profiles') return { ok: true, status: 200, data: members };
    if (method === 'GET' && path === '/tasks') return { ok: true, status: 200, data: tasks };
    if (method === 'GET' && path === '/projects') return { ok: true, status: 200, data: [{ id: PROJ, name: 'Web' }] };
    if (method === 'POST' && path === '/tasks') return { ok: true, status: 201, data: { id: TASK, ...body, status: 'pending', assignee_ids: body.assignee_ids } };
    if (method === 'DELETE') return { ok: false, status: 403, data: { error: 'Admin access required' } };
    return { ok: true, status: 200, data: {} };
  };
  return { ctx: { user: { id: ME, role, org_id: 'org' }, call, appUrl: 'https://app.test' }, calls };
}
const rpc = (method, params, id = 1) => ({ jsonrpc: '2.0', id, method, params });
const toolCall = (name, args) => rpc('tools/call', { name, arguments: args });

test('initialize negotiates a supported protocol version', async () => {
  const { ctx } = fakeCtx();
  const r = await handleRpc(rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }), ctx);
  assert.equal(r.result.protocolVersion, '2025-06-18');
  assert.ok(r.result.capabilities.tools);
  assert.equal(r.result.serverInfo.name, 'taskflow');
  const r2 = await handleRpc(rpc('initialize', { protocolVersion: '1999-01-01' }), ctx);
  assert.equal(r2.result.protocolVersion, '2025-11-25');
});

test('notifications get no reply; unknown methods and bad messages get JSON-RPC errors', async () => {
  const { ctx } = fakeCtx();
  assert.equal(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx), null);
  assert.equal((await handleRpc(rpc('nope/nope'), ctx)).error.code, -32601);
  assert.equal((await handleRpc({ id: 1, method: 'ping' }, ctx)).error.code, -32600);
  assert.equal((await handleRpc(toolCall('no_such_tool', {}), ctx)).error.code, -32602);
  assert.deepEqual((await handleRpc(rpc('ping'), ctx)).result, {});
});

test('tools/list exposes every tool with a schema and annotations', async () => {
  const { ctx } = fakeCtx();
  const r = await handleRpc(rpc('tools/list'), ctx);
  assert.equal(r.result.tools.length, TOOLS.length);
  for (const t of r.result.tools) {
    assert.match(t.name, /^[a-z_]+$/);
    assert.equal(t.inputSchema.type, 'object');
    assert.equal(typeof t.annotations.readOnlyHint, 'boolean');
    assert.equal(t.run, undefined, 'the implementation must not leak into the listing');
  }
  assert.equal(r.result.tools.find((t) => t.name === 'delete_task').annotations.destructiveHint, true);
});

test('list_tasks filters by status, person and overdue', async () => {
  const { ctx } = fakeCtx();
  const open = (await handleRpc(toolCall('list_tasks', { status: 'open' }), ctx)).result.structuredContent;
  assert.equal(open.total, 2);
  const overdue = (await handleRpc(toolCall('list_tasks', { status: 'overdue' }), ctx)).result.structuredContent;
  assert.deepEqual(overdue.tasks.map((t) => t.title), ['Ship billing page']);
  assert.deepEqual(overdue.tasks[0].assignees, ['Anita Rao']);
  const anil = (await handleRpc(toolCall('list_tasks', { assignee: 'anil@acme.test' }), ctx)).result.structuredContent;
  assert.deepEqual(anil.tasks.map((t) => t.title), ['Plan Q1']);
  const web = (await handleRpc(toolCall('list_tasks', { project: 'web' }), ctx)).result.structuredContent;
  assert.equal(web.total, 1);
});

test('create_task resolves people and projects and sends the app the right body', async () => {
  const { ctx, calls } = fakeCtx();
  const r = await handleRpc(toolCall('create_task', { title: '  Fix login ', assignees: ['Anita', 'me'], due_date: '2026-12-31', priority: 'high', project: 'Web' }), ctx);
  assert.equal(r.result.isError, false);
  const post = calls.find((c) => c.method === 'POST' && c.path === '/tasks');
  assert.deepEqual(post.body.assignee_ids, [ANITA, ME]);
  assert.equal(post.body.title, 'Fix login');
  assert.equal(post.body.project_id, PROJ);
  assert.deepEqual(r.result.structuredContent.created.assignees, ['Anita Rao', 'Hasti Admin']);
});

test('ambiguous or unknown names and bad dates come back as tool errors, not guesses', async () => {
  const { ctx, calls } = fakeCtx();
  const amb = await handleRpc(toolCall('create_task', { title: 'X', assignees: ['An'] }), ctx);
  assert.equal(amb.result.isError, true);
  assert.match(amb.result.content[0].text, /more than one person/);
  const none = await handleRpc(toolCall('create_task', { title: 'X', assignees: ['Zed'] }), ctx);
  assert.match(none.result.content[0].text, /No one called "Zed"/);
  const date = await handleRpc(toolCall('create_task', { title: 'X', due_date: '31/12/2026' }), ctx);
  assert.match(date.result.content[0].text, /2026-12-31/);
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0, 'nothing may be created when input is wrong');
});

test("the app's permission errors reach the model", async () => {
  const { ctx } = fakeCtx('employee');
  const r = await handleRpc(toolCall('delete_task', { task_id: TASK }), ctx);
  assert.equal(r.result.isError, true);
  assert.equal(r.result.content[0].text, 'Admin access required');
});

test('an employee completing a task submits it for review instead', async () => {
  const { ctx, calls } = fakeCtx('employee');
  const r = await handleRpc(toolCall('set_task_status', { task_id: TASK, status: 'completed', note: 'done' }), ctx);
  assert.equal(r.result.structuredContent.status, 'submitted');
  assert.deepEqual(calls.at(-1), { method: 'POST', path: `/tasks/${TASK}/submit`, body: { note: 'done' } });
  const admin = fakeCtx('admin');
  await handleRpc(toolCall('set_task_status', { task_id: TASK, status: 'completed' }), admin.ctx);
  assert.equal(admin.calls.at(-1).path, `/tasks/${TASK}/status`);
});

test('IDs are validated before any request is made', async () => {
  const { ctx, calls } = fakeCtx();
  const r = await handleRpc(toolCall('get_task', { task_id: '../admin/users' }), ctx);
  assert.equal(r.result.isError, true);
  assert.equal(calls.length, 0);
});

test('resolvePerson prefers exact matches', () => {
  assert.equal(resolvePerson('Anita Rao', members, ME).id, ANITA);
  assert.equal(resolvePerson('ANIL@ACME.TEST', members, ME).id, ANIL);
  assert.equal(resolvePerson('myself', members, ME).id, ME);
});

test('redirect URIs: https anywhere, http only on loopback, never fragments or other schemes', () => {
  assert.ok(isAllowedRedirectUri('https://claude.ai/api/mcp/auth_callback'));
  assert.ok(isAllowedRedirectUri('https://chatgpt.com/connector_platform_oauth_redirect'));
  assert.ok(isAllowedRedirectUri('http://localhost:33418/callback'));
  assert.ok(isAllowedRedirectUri('http://127.0.0.1:5000/cb'));
  assert.ok(!isAllowedRedirectUri('http://evil.test/cb'));
  assert.ok(!isAllowedRedirectUri('https://x.test/cb#frag'));
  assert.ok(!isAllowedRedirectUri('javascript:alert(1)'));
  assert.ok(!isAllowedRedirectUri(42));
});

test('client registration accepts public clients and rejects the rest', () => {
  const ok = validateRegistration({ client_name: 'Claude <b>', redirect_uris: ['https://claude.ai/cb'], token_endpoint_auth_method: 'none' });
  assert.deepEqual(ok, { client_name: 'Claude b', redirect_uris: ['https://claude.ai/cb'] });
  assert.ok('error' in validateRegistration({}));
  assert.ok('error' in validateRegistration({ redirect_uris: ['http://evil.test/cb'] }));
  assert.ok('error' in validateRegistration({ redirect_uris: ['https://a.test/cb'], token_endpoint_auth_method: 'client_secret_basic' }));
  assert.ok('error' in validateRegistration({ redirect_uris: ['https://a.test/cb'], grant_types: ['client_credentials'] }));
});

test('PKCE S256 matches the RFC 7636 example and rejects a wrong verifier', async () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  assert.ok(await pkceMatches(verifier, challenge));
  assert.ok(!(await pkceMatches(verifier.replace('d', 'e'), challenge)));
  assert.ok(!(await pkceMatches('short', challenge)));
});

test('metadata points every endpoint at the same base, and tokens look right', async () => {
  const base = 'https://api.test/functions/v1/api';
  const as = authServerMetadata(base);
  assert.equal(as.issuer, base);
  assert.equal(as.token_endpoint, `${base}/oauth/token`);
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
  assert.equal(protectedResourceMetadata(base).resource, `${base}/mcp`);
  assert.match(wwwAuthenticate(base), /resource_metadata="https:\/\/api\.test\/functions\/v1\/api\/\.well-known\/oauth-protected-resource"/);
  const t = randomToken('tfm');
  assert.match(t, /^tfm_[A-Za-z0-9_-]{43}$/);
  assert.notEqual(randomToken('tfm'), t);
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
