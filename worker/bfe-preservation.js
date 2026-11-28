// bfe-preservation 1.1.0 — static app shell plus app-owned cached read-model API.
// Central catalogue is authoritative; public/_db/view.json is this webapp's refreshable cache.
const VERSION = '1.1.0';
const RAW = 'https://raw.githubusercontent.com/unclehowell/cedwyn-preservation/main/public';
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
    return loadFile(path, u, req, ctx);
  }
};
