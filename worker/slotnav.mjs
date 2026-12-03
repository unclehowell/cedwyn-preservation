// slotnav.mjs 1.0.0 - stamps the same "NN of 59" bar as tools/nav.py 1.3.0 into a page that a path Worker
// proxies from its own Pages project (those pages never pass through the estate build, so nav.py never sees them).
// Reads the live registry /areas.json, so the bar always matches the build's chain. Drop-in for bfe-accounts-path
// and buckler-shop-path. - Claude seat, Cedwyn flywheel 30 Nov 2026
// Copied unchanged from unclehowell/cedwyn-accounts worker/slotnav.mjs (9b5a0bc) for bfe-preservation, 3 Dec 2026.
const OF = { cy: 'o', es: 'de' };
const ALL = { en: 'All webapps', cy: 'Pob ap gwe', es: 'Todas las aplicaciones' };
const PREV = { en: 'Previous webapp', cy: 'Ap gwe blaenorol', es: 'Aplicación anterior' };
const NEXT = { en: 'Next webapp', cy: 'Ap gwe nesaf', es: 'Aplicación siguiente' };
const CSS = ".cw-slotnav{display:flex;flex-wrap:wrap;align-items:center;gap:2px 6px;margin:0;padding:4px 8px;background:#000;color:#fff;font:14px/1.3 Barlow,'Helvetica Neue',Arial,sans-serif;box-sizing:border-box;max-width:100%;overflow:hidden}.cw-slotnav a{color:#fff;text-decoration:none}.cw-slotnav .cw-sn-arr{flex:0 0 40px;font-size:30px;line-height:40px;text-align:center}.cw-slotnav .cw-sn-name{flex:1 1 0;min-width:0;text-align:center;overflow-wrap:anywhere;text-transform:uppercase;letter-spacing:.06em}.cw-slotnav small{display:block;color:#0F9DF0;letter-spacing:.12em;font-size:11px}.cw-slotnav details{flex:1 0 100%;min-width:0}.cw-slotnav summary{cursor:pointer;font-size:12px;color:#ccc;padding:2px 0}.cw-slotnav ol{margin:4px 0 6px 2.2em;padding:0;font-size:13px}.cw-slotnav li{margin:3px 0}.cw-slotnav [aria-current]{font-weight:700;color:#0F9DF0}html.ghf-v2-pre .cw-slotnav,html.ghf-v2-on .cw-slotnav{display:none!important}";
const e = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

export function chainOf(doc) {
  const nav = doc.nav || doc.areas || [];
  for (const a of nav) { a.src ??= a.path; a.href ??= a.path; }
  return nav.filter((a) => a.built !== false && a.slot).sort((x, y) => +x.slot - +y.slot);
}

export function bar(chain, id, l = 'en') {
  const i = chain.findIndex((a) => a.id === id);
  if (i < 0) return '';
  const n = chain.length, a = chain[i], pv = chain[(i - 1 + n) % n], nx = chain[(i + 1) % n];
  const nm = (c) => (l !== 'en' && c[l]) || c.title || c.id;
  const li = chain.map((c, j) => `<li value="${j + 1}"><a href="${e(c.href)}"${c === a ? ' aria-current="page"' : ''}>${e(nm(c))}</a></li>`).join('');
  return `<nav class="cw-slotnav" data-cw-nav="1.3.0" data-cw-slot="${+a.slot}" aria-label="${e(ALL[l])}"><style>${CSS}</style>`
    + `<a class="cw-sn-arr" href="${e(pv.href)}" rel="prev" aria-label="${e(PREV[l])}: ${e(nm(pv))}" title="${e(PREV[l])}: ${e(nm(pv))}">&#8249;</a>`
    + `<span class="cw-sn-name"><b>${e(nm(a))}</b><small>${i + 1} ${OF[l] || 'of'} ${n}</small></span>`
    + `<a class="cw-sn-arr" href="${e(nx.href)}" rel="next" aria-label="${e(NEXT[l])}: ${e(nm(nx))}" title="${e(NEXT[l])}: ${e(nm(nx))}">&#8250;</a>`
    + `<details><summary>${e(ALL[l])} (${n})</summary><ol>${li}</ol></details></nav><!--/cw-slotnav-->`;
}

// Worker use: return withSlotNav(response, 'accounts', request)  (only touches text/html landing pages)
export async function withSlotNav(response, id, request) {
  const type = response.headers.get('content-type') || '';
  if (!type.includes('text/html') || response.status !== 200) return response;
  let barHtml = '';
  try {
    const r = await fetch(new URL('/areas.json', request.url), { cf: { cacheTtl: 300, cacheEverything: true } });
    if (r.ok) barHtml = bar(chainOf(await r.json()), id);
  } catch (_) { /* registry unreachable: serve the page unchanged, never fail the page */ }
  if (!barHtml) return response;
  let done = false;
  return new HTMLRewriter().on('body', { element(el) { if (!done) { el.prepend(barHtml, { html: true }); done = true; } } }).transform(response);
}
