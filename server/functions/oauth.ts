// Lets Claude ask for access: the public descriptions, registration, the code and the tokens.
//   GET  /.well-known/oauth-protected-resource(/mcp)   /.well-known/oauth-authorization-server
//   POST /api/oauth/register      GET /api/oauth/authorize → the app's own page, where the person decides
//   POST /api/oauth/approve       from that page, with the person's session
//   POST /api/oauth/token         POST /api/oauth/revoke
//   GET  /api/oauth/apps          who may read; DELETE { id } ends it
import { handler, hit, json, requireUser, siteUrl } from '../lib/env.ts';
import { checkAsk, endGrant, goodRedirect, grantsOf, makeCode, mayWrite, registerClient, revoke, SCOPES, sameResource, useCode, useRefresh } from '../lib/grants.ts';

export const mcpUrl = (req: Request) => `${siteUrl(req)}/mcp`;
const KEYS = ['client_id', 'redirect_uri', 'response_type', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'] as const;
const fail = (error: string, text: string, status = 400) => json({ error, error_description: text }, status);
const str = (v: unknown, n = 2000) => (typeof v === 'string' ? v.slice(0, n) : undefined);
const see = (to: string) => new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
const withQuery = (uri: string, q: Record<string, string | undefined>) => { const u = new URL(uri); for (const [k, v] of Object.entries(q)) if (v !== undefined) u.searchParams.set(k, v); return u.href; };
async function form(req: Request): Promise<Record<string, string>> {
  const t = (await req.text()).slice(0, 20_000);
  if (req.headers.get('content-type')?.includes('json')) { try { return Object.fromEntries(Object.entries(JSON.parse(t)).map(([k, v]) => [k, String(v)])); } catch { return {}; } }
  return Object.fromEntries(new URLSearchParams(t));
}
/** What the person sees. An app names itself, so a name alone proves nothing: the address it returns to does. */
const nameOf = (redirect: string, said: string) => (redirect.startsWith('https://') ? 'Claude' : said || 'An app on this computer');

export default handler(async (req) => {
  const { pathname: path, searchParams } = new URL(req.url), site = siteUrl(req);
  if (path.startsWith('/.well-known/oauth-protected-resource')) return json({ resource: mcpUrl(req), authorization_servers: [site], scopes_supported: SCOPES, bearer_methods_supported: ['header'], resource_name: 'Pinboard' });
  if (path === '/.well-known/oauth-authorization-server') return json({
    issuer: site, authorization_endpoint: `${site}/api/oauth/authorize`, token_endpoint: `${site}/api/oauth/token`, registration_endpoint: `${site}/api/oauth/register`, revocation_endpoint: `${site}/api/oauth/revoke`,
    response_types_supported: ['code'], response_modes_supported: ['query'], grant_types_supported: ['authorization_code', 'refresh_token'], token_endpoint_auth_methods_supported: ['none'], revocation_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'], scopes_supported: SCOPES, authorization_response_iss_parameter_supported: true,
  });
  const what = path.split('/').pop();

  if (what === 'authorize' && req.method === 'GET') {
    const q = Object.fromEntries(KEYS.map((k) => [k, str(searchParams.get(k))])), c = await checkAsk(q, mcpUrl(req));
    if (!c.ok && c.back) return see(withQuery(q.redirect_uri!, { error: c.error, error_description: c.text, state: q.state, iss: site }));
    const p = new URLSearchParams(c.ok ? Object.entries(q).filter((x): x is [string, string] => !!x[1]) : { problem: c.text });
    return see(`${site}/app/#/connect?${p}`);
  }
  if (what === 'apps') {
    const user = await requireUser(req);
    if (user instanceof Response) return user;
    if (req.method === 'DELETE') { const b = await req.json().catch(() => ({})) as { id?: string }; await endGrant(user.id, String(b.id ?? '')); }
    return json({ url: mcpUrl(req), apps: await grantsOf(user.id) });
  }
  if (req.method !== 'POST') return fail('invalid_request', 'POST only', 405);

  if (what === 'register') {
    const b = await req.json().catch(() => null) as { redirect_uris?: unknown; client_name?: unknown } | null;
    const uris = Array.isArray(b?.redirect_uris) ? b.redirect_uris.slice(0, 6) : [];
    if (!uris.length || !uris.every(goodRedirect)) return fail('invalid_redirect_uri', 'Only Claude, or an app on your own computer, can connect.');
    const name = (str(b!.client_name, 60) ?? '').replace(/[^\p{L}\p{N} ._()-]/gu, '').trim();
    return json({ client_id: await registerClient(name, uris), client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPES.join(' ') }, 201);
  }
  if (what === 'approve') {
    const user = await requireUser(req);
    if (user instanceof Response) return user;
    const b = await req.json().catch(() => ({})) as Record<string, unknown>, q = Object.fromEntries(KEYS.map((k) => [k, str((b.ask as Record<string, unknown> | undefined)?.[k])]));
    const c = await checkAsk(q, mcpUrl(req));
    if (!c.ok) return json({ error: c.text }, 400);
    const name = nameOf(c.ask.redirect_uri, c.client.n), back = { state: c.ask.state, iss: site };
    if (b.answer === 'no') return json({ to: withQuery(c.ask.redirect_uri, { error: 'access_denied', ...back }) });
    if (b.answer !== 'yes') return json({ name, here: !c.ask.redirect_uri.startsWith('https://'), email: user.email, write: mayWrite(c.ask.scope) });
    if (!(await hit(`connect:${user.id}`, 30, 3600))) return json({ error: 'Too many tries. Wait a while and try again.' }, 429);
    return json({ to: withQuery(c.ask.redirect_uri, { code: await makeCode(user, c.ask, name, b.money === true, b.write === true), ...back }) });
  }
  if (what === 'token') {
    const p = await form(req);
    if (p.resource && !sameResource(p.resource, mcpUrl(req))) return fail('invalid_target', 'This server only gives access to itself.');
    if (p.grant_type === 'authorization_code') {
      const t = await useCode({ code: p.code ?? '', client_id: p.client_id ?? '', redirect_uri: p.redirect_uri ?? '', code_verifier: p.code_verifier ?? '' });
      return t ? json(t) : fail('invalid_grant', 'That code has ended or was already used.');
    }
    if (p.grant_type === 'refresh_token') { const t = await useRefresh(p.refresh_token ?? '', p.client_id ?? ''); return t ? json(t) : fail('invalid_grant', 'This access has ended. Connect again.'); }
    return fail('unsupported_grant_type', 'Use authorization_code or refresh_token.');
  }
  if (what === 'revoke') { await revoke((await form(req)).token ?? ''); return json({}); }
  return fail('invalid_request', 'Not found', 404);
});

export const paths = ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server', '/api/oauth/register', '/api/oauth/authorize', '/api/oauth/approve', '/api/oauth/token', '/api/oauth/revoke', '/api/oauth/apps'];
