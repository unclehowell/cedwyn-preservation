// bfe-preservation 1.1.0 — static app shell plus app-owned cached read-model API.
// Central catalogue is authoritative; public/_db/view.json is this webapp's refreshable cache.
// 1.1.1 (Claude seat, Cedwyn flywheel 3 Dec 2026): the two lines marked SLOTNAV stamp the "56 of 59" carousel bar
// that the estate build stamps into every other slot page. Deploy as an ES module Worker with slotnav.mjs alongside.
import { withSlotNav } from './slotnav.mjs'; // SLOTNAV
const VERSION = '1.1.1';
const RAW = 'https://raw.githubusercontent.com/unclehowell/cedwyn-preservation/main/public';
const CENTRAL = 'https://raw.githubusercontent.com/unclehowell/bucklerfamily-estate/main/data/core/records/emails';

async function linkedEmail(recordId, part, url, request, ctx) {
  const cache = caches.default;
  const key = new Request(url.origin + '/__preservation-email-cache/' + encodeURIComponent(recordId), { method: 'GET' });
  // The cache is write-only here: every request must revalidate the central publication flags.
  if (!part) {
    return Response.json({ id: recordId, transcript_public: false, status: 'pending',
      message: 'The central catalogue record is not present in the current email archive snapshot.' },
      { status: 200, headers: baseHeaders('application/json; charset=utf-8', false) });
  }
  let source = null;
  try {
    const path = 'emails-' + String(part).padStart(2, '0') + '.json';
    source = await fetch(CENTRAL + '/' + path, { cf: { cacheTtl: 0, cacheEverything: false } });
  } catch (_) { source = null; }
  if (!source || !source.ok) {
    // Transcript publication status cannot be revalidated: fail closed, never serve stale body.
    try { await cache.delete(key); } catch (_) {}
    return Response.json({ id: recordId, status: 'unavailable', transcript_public: false, message: 'Central catalogue email source is temporarily unavailable; transcript withheld until publication status can be revalidated.' },
      { status: 503, headers: emailHeaders() });
  }
  let partData;
  try { partData = await source.json(); } catch (_) {
    try { await cache.delete(key); } catch (_) {}
    return Response.json({ id: recordId, status: 'invalid-source', transcript_public: false }, { status: 502, headers: emailHeaders() });
  }
  const record = (partData.records || []).find(x => x && x.id === recordId);
  if (!record || record.public !== true) {
    try { await cache.delete(key); } catch (_) {}
    return Response.json({ id: recordId, status: 'not-public', transcript_public: false },
      { status: 404, headers: emailHeaders() });
  }
  const email = record.email || {};
  const canShowTranscript = !!email.transcript_public && !email.headers_only && typeof record.transcript === 'string';
  const safe = {
    id: record.id, title: record.title, date: (record.date || {}).display || null,
    direction: email.direction || null, datetime: email.datetime || null,
    institutions: (email.institutions || []).map(x => x && x.name).filter(Boolean),
    subject: email.subject || null, transcript_status: record.transcript_status || null,
    transcript_public: canShowTranscript, transcript: canShowTranscript ? record.transcript : null,
    redactions: Number(email.redactions || 0), attachments_count: Number(email.attachments || 0),
    headers_only: !!email.headers_only,
    catalogue_url: 'https://bucklerfamily.estate/catalogue/?id=' + encodeURIComponent(record.id)
  };
  const out = Response.json(safe, { headers: emailHeaders() });
  try {
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, out.clone()));
    else cache.put(key, out.clone());
  } catch (_) {}
  return request.method === 'HEAD' ? new Response(null, { status: 200, headers: out.headers }) : out;
}

const TYPES = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  txt: 'text/plain; charset=utf-8'
};

function emailHeaders() {
  return new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
    'x-bfe-preservation': VERSION,
    'x-bfe-preservation-cache': 'revalidated'
  });
}

function baseHeaders(type, stale) {
  return new Headers({
    'content-type': type,
    'cache-control': stale ? 'public, max-age=30' : 'public, max-age=60, s-maxage=300',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
    'x-bfe-preservation': VERSION,
    'x-bfe-preservation-cache': stale ? 'stale-fallback' : 'central-app-cache'
  });
}

async function loadFile(path, url, request, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(url.origin + '/__preservation-cache/' + path, { method: 'GET' });
  let cached = null;
  try { cached = await cache.match(cacheKey); } catch (_) { cached = null; }
  let response = null;
  try {
    response = await fetch(RAW + '/' + path, { cf: { cacheTtl: 300, cacheEverything: true } });
  } catch (_) { response = null; }
  if (!response || !response.ok) {
    if (cached) {
      const h = new Headers(cached.headers);
      h.set('x-bfe-preservation-cache', 'stale-fallback');
      h.set('cache-control', 'public, max-age=30');
      return new Response(request.method === 'HEAD' ? null : cached.body, { status: cached.status, headers: h });
    }
    return new Response(path.indexOf('_db/') === 0 ? 'Register cache is temporarily unavailable' : 'Not found', {
      status: path.indexOf('_db/') === 0 ? 503 : 404,
      headers: baseHeaders('text/plain; charset=utf-8', false)
    });
  }
  const ext = (path.split('.').pop() || '').toLowerCase();
  const headers = baseHeaders(TYPES[ext] || 'application/octet-stream', false);
  const out = new Response(response.body, { status: 200, headers });
  try {
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(cacheKey, out.clone()));
    else cache.put(cacheKey, out.clone());
  } catch (_) { /* Cache API is an optimisation; origin still succeeds. */ }
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers });
  return out;
}

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    if (u.pathname === '/preservation') return Response.redirect(u.origin + '/preservation/' + u.search, 301);
    if (!u.pathname.startsWith('/preservation/')) return new Response('Not found', { status: 404 });

    if (u.pathname.startsWith('/preservation/api/')) {
      const origin = req.headers.get('origin');
      if (origin && origin !== u.origin) return new Response('Cross-origin access is not enabled', { status: 403 });
      if (u.pathname === '/preservation/api/email' || u.pathname.startsWith('/preservation/api/email/')) {
        const match = /^\/preservation\/api\/email\/(EV-[A-Z0-9-]+)$/.exec(u.pathname);
        if (!match) return new Response('Not found', { status: 404 });
        const id = match[1];
        const dbResponse = await loadFile('_db/view.json', u, new Request(u.toString(), { method: 'GET', headers: req.headers }), ctx);
        if (!dbResponse.ok) return dbResponse;
        let db;
        try { db = await dbResponse.json(); } catch (_) { return new Response('Register cache is invalid', { status: 503 }); }
        const metadata = (db.emails || []).find(x => x && x.id === id);
        if (!metadata) return Response.json({ id, status: 'not-linked', transcript_public: false },
          { status: 404, headers: baseHeaders('application/json; charset=utf-8', false) });
        return linkedEmail(id, metadata.source_part, u, req, ctx);
      }
      if (u.pathname === '/preservation/api/register' || u.pathname === '/preservation/api/health') {
        const result = await loadFile('_db/view.json', u, req, ctx);
        if (u.pathname.endsWith('/health') && result.status === 200 && req.method !== 'HEAD') {
          try {
            const data = await result.clone().json();
            return Response.json({
              ok: true, worker_version: VERSION, cache_generated: data.generated_at,
              source_index_updated: data.source && data.source.index_updated,
              register_count: data.counts && data.counts.institutions,
              cache_count: data.counts && data.counts.cached_emails
            }, { headers: baseHeaders('application/json; charset=utf-8', result.headers.get('x-bfe-preservation-cache') === 'stale-fallback') });
          } catch (_) {
            return new Response('Cache metadata invalid', { status: 503, headers: baseHeaders('text/plain; charset=utf-8', false) });
          }
        }
        return result;
      }
      return new Response('Not found', { status: 404 });
    }

    let path = u.pathname.slice('/preservation/'.length);
    try { path = decodeURIComponent(path); } catch (_) { return new Response('Bad path', { status: 400 }); }
    if (path.includes('..') || path.includes('\\') || path.startsWith('/')) return new Response('Bad path', { status: 400 });
    if (!path || path.endsWith('/')) path += 'index.html';
    const ext = (path.split('.').pop() || '').toLowerCase();
    if (!TYPES[ext]) return new Response('Not found', { status: 404, headers: baseHeaders('text/plain; charset=utf-8', false) });
    const page = await loadFile(path, u, req, ctx);
    return (req.method === 'GET' && path === 'index.html') ? withSlotNav(page, 'preservation', req) : page; // SLOTNAV
  }
};
