(function () {
  'use strict';
  var API = '/preservation/api/register';
  var db = null;
  var visible = [];
  var els = {
    rows: document.getElementById('entry-rows'),
    summary: document.getElementById('summary'),
    resultCount: document.getElementById('result-count'),
    search: document.getElementById('search'),
    type: document.getElementById('type-filter'),
    status: document.getElementById('status-filter'),
    reply: document.getElementById('reply-filter'),
    dateFrom: document.getElementById('date-from'),
    dateTo: document.getElementById('date-to'),
    sort: document.getElementById('sort-filter'),
    dialog: document.getElementById('entry-dialog'),
    dialogTitle: document.getElementById('dialog-title'),
    dialogContent: document.getElementById('dialog-content'),
    cacheStatus: document.getElementById('cache-status'),
    slotNav: document.getElementById('slot-nav')
  };
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  function dateLabel(value) {
    if (!value || value === 'not yet') return 'Not sent / date not evidenced';
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
    if (!m) return String(value);
    var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return Number(m[3]) + ' ' + months[Number(m[2])-1] + ' ' + m[1];
  }
  function safeUrl(value) {
    try {
      var u = new URL(value, location.origin);
      return (u.protocol === 'https:' || u.origin === location.origin) ? u.href : null;
    } catch (_) { return null; }
  }
  function pill(text, kind) {
    return '<span class="status-pill ' + esc(kind || '') + '">' + esc(text || 'Unknown') + '</span>';
  }
  function statusKind(entry) {
    var s = String(entry.status || '').toLowerCase();
    if (s.indexOf('draft') >= 0) return 'draft';
    if (s.indexOf('held') >= 0) return 'held';
    if (s === 'sent' || s === 'acknowledged') return 'sent';
    return 'unknown';
  }
  function replyKind(outcome) {
    var s = String(outcome || '').toLowerCase();
    if (s.indexOf('refus') >= 0 || s.indexOf('reject') >= 0 || s.indexOf('not held') >= 0) return 'refused';
    if (s.indexOf('fee') >= 0) return 'fee';
    if (s.indexOf('answered') >= 0 || s.indexOf('acknowledged') >= 0) return 'answered';
    return 'none';
  }
  function requestDate(entry) {
    return (entry.first_request && entry.first_request.date) || entry.notice_date || 'not yet';
  }
  function replyOutcome(entry) {
    return (entry.reply && entry.reply.outcome) || 'no reply yet';
  }
  function navMarkup(nav) {
    if (!nav) return '<span class="slot-position">Webapp position unavailable</span>';
    var html = '';
    if (nav.previous && nav.previous.path) html += '<a href="' + esc(nav.previous.path) + '" aria-label="Previous webapp' + (nav.previous.title ? ': ' + esc(nav.previous.title) : '') + '">‹</a>';
    html += '<span class="slot-position">' + esc(nav.label || (nav.slot + ' of ' + (nav.total || 59))) + ' · Preservation Register</span>';
    if (nav.next && nav.next.path) html += '<a href="' + esc(nav.next.path) + '" aria-label="Next webapp' + (nav.next.title ? ': ' + esc(nav.next.title) : '') + '">›</a>';
    return html;
  }
  function updateSlotNavigation(navDoc) {
    var items = navDoc && Array.isArray(navDoc.nav) ? navDoc.nav.slice() : [];
    if (!items.length) return;
    items.sort(function (a, b) { return Number(a.slot || 999) - Number(b.slot || 999); });
    var current = items.filter(function (x) { return x.path === '/preservation/' || x.id === 'preservation'; })[0];
    if (!current) return;
    var total = items.length >= 59 ? items.length : 59;
    var slot = Number(current.slot || 56);
    var previousSlot = slot > 1 ? slot - 1 : total;
    var nextSlot = slot < total ? slot + 1 : 1;
    function linkAt(n) {
      var item = items.filter(function (x) { return Number(x.slot) === n; })[0];
      if (!item) return null;
      return {title: item.title || item.id || '', path: item.path || item.href || null};
    }
    var nav = {slot:slot,total:total,label:slot + ' of ' + total,previous:linkAt(previousSlot),next:linkAt(nextSlot)};
    els.slotNav.innerHTML = navMarkup(nav);
  }
  var CATEGORIES = [
    ['accepted','Accepted — named hold'],['note-only','Note-only / general assurance'],
    ['refused','Refused / will not confirm'],['not-held-destroyed','Not held / destroyed'],
    ['answered','Answered, no hold stated'],['fee-quoted','Fee quoted, not paid'],
    ['no-reply','No reply'],['draft-only','Draft only']
  ];
  function preservationCategory(entry) {
    if (entry.hold_confirmed === true) return 'accepted';
    if (entry.preservation_category) return entry.preservation_category;
    if (String(entry.status || '').indexOf('draft') >= 0) return 'draft-only';
    var outcome = replyOutcome(entry);
    if (outcome === 'no reply yet') return 'no-reply';
    if (outcome === 'fee quoted, not paid') return 'fee-quoted';
    if (outcome === 'answered, no refusal on file') return 'answered';
    var kinds = ((entry.reply && entry.reply.rejections) || []).map(function (x) { return x.kind; });
    if (kinds.some(function (k) { return k === 'declined to preserve' || k === 'refused' || k === 'FOI/EIR does not apply'; })) return 'refused';
    return 'not-held-destroyed';
  }
  function categoryLabel(id) {
    var hit = CATEGORIES.filter(function (x) { return x[0] === id; })[0];
    return hit ? hit[1] : id;
  }
  function renderSummary() {
    var entries = db.entries || [];
    var counts = {};
    CATEGORIES.forEach(function (x) { counts[x[0]] = 0; });
    entries.forEach(function (e) { counts[preservationCategory(e)]++; });
    var sent = entries.filter(function (e) { return e.status === 'sent'; }).length;
    var asOf = (db.audit && db.audit.as_of) || (db.source && db.source.register_updated) || '';
    var head = '<div class="summary-card summary-total"><span class="summary-value">' + entries.length + '</span><span class="summary-label">Custodians · ' + sent + ' sent</span>' +
      (asOf ? '<span class="summary-asof">As of ' + esc(dateLabel(asOf)) + '</span>' : '') + '</div>';
    els.summary.innerHTML = head + CATEGORIES.map(function (x) {
      return '<div class="summary-card cat-' + x[0] + '"><span class="summary-value">' + counts[x[0]] + '</span><span class="summary-label">' + esc(x[1]) + '</span></div>';
    }).join('');
  }
  function searchable(entry) {
    var replyText = JSON.stringify(entry.reply || {});
    return [entry.institution, entry.reference, entry.channel, entry.status, entry.first_request && entry.first_request.category, entry.first_request && entry.first_request.note, replyOutcome(entry), replyText].join(' ').toLowerCase();
  }
  function matches(entry) {
    var q = els.search.value.trim().toLowerCase();
    if (q && searchable(entry).indexOf(q) < 0) return false;
    if (els.type.value && entry.type !== els.type.value) return false;
    var sk = statusKind(entry);
    if (els.status.value === 'sent' && sk !== 'sent') return false;
    if (els.status.value === 'drafted' && sk !== 'draft') return false;
    if (els.status.value === 'held' && sk !== 'held') return false;
    if (els.status.value === 'unknown' && sk !== 'unknown') return false;
    if (els.reply.value && replyOutcome(entry) !== els.reply.value) return false;
    var rd = requestDate(entry);
    if (els.dateFrom.value && (rd === 'not yet' || rd < els.dateFrom.value)) return false;
    if (els.dateTo.value && (rd === 'not yet' || rd > els.dateTo.value)) return false;
    return true;
  }
  function rowMarkup(entry, index) {
    var d = requestDate(entry), draft = d === 'not yet' || !d;
    var dateHtml = draft ? '<span class="small-note">Not yet sent</span>' :
      '<button class="date-button" data-open="' + index + '" type="button" aria-label="Open first request email for ' + esc(entry.institution) + '">' + esc(dateLabel(d)) + '</button>';
    var note = entry.first_request && entry.first_request.note ? '<span class="date-note">' + esc(entry.first_request.category || 'Request') + '</span>' : '';
    return '<tr>' +
      '<td data-label="Custodian"><span class="custodian-name">' + esc(entry.institution) + '</span><span class="custodian-type">' + (entry.type === 'public' ? 'Public body' : 'Private body') + (entry.foi_bound ? ' · FOI/EIR' : '') + '</span></td>' +
      '<td data-label="First request">' + dateHtml + note + '</td>' +
      '<td data-label="Request status">' + pill(entry.status, statusKind(entry)) + '</td>' +
      '<td data-label="Reply outcome">' + pill(categoryLabel(preservationCategory(entry)), preservationCategory(entry)) + '</td>' +
      '<td data-label="Channel">' + esc(entry.channel || 'Not recorded') + '</td>' +
      '<td data-label="Details"><button class="open-button" type="button" data-open="' + index + '">View details</button></td>' +
      '</tr>';
  }
  function renderRows() {
    var entries = (db.entries || []).filter(matches);
    var sort = els.sort.value;
    entries.sort(function (a, b) {
      if (sort === 'name') return String(a.institution).localeCompare(String(b.institution));
      var av = requestDate(a), bv = requestDate(b);
      if (av === 'not yet') av = '9999-99-99';
      if (bv === 'not yet') bv = '9999-99-99';
      return sort === 'date-desc' ? bv.localeCompare(av) : av.localeCompare(bv);
    });
    visible = entries;
    els.resultCount.textContent = entries.length + ' of ' + (db.entries || []).length + ' custodians';
    els.rows.innerHTML = entries.length ? entries.map(function (e, i) { return rowMarkup(e, i); }).join('') :
      '<tr><td colspan="6" class="empty-cell">No custodians match these filters.</td></tr>';
  }
  function emailCard(email, fallbackId, heading) {
    if (!email) {
      if (!fallbackId) return '<p class="small-note">No central catalogue email is linked yet.</p>';
      return '<div class="email-card"><strong>' + esc(heading || 'Email record') + '</strong><p class="pending-note">Central catalogue record ' + esc(fallbackId) + ' is not present in the current cache snapshot.</p><a href="https://bucklerfamily.estate/catalogue/?id=' + encodeURIComponent(fallbackId) + '" target="_blank" rel="noopener">Open catalogue reference</a></div>';
    }
    var html = '<div class="email-card" data-email-id="' + esc(email.id) + '"><h4>' + esc(heading || email.title || email.id) + '</h4>';
    html += '<div class="email-meta"><b>Catalogue record</b><span>' + esc(email.id) + ' · ' + esc(email.date || '') + '</span>';
    html += '<b>Direction</b><span>' + esc(email.direction || 'unknown') + '</span>';
    html += '<b>Recipient / holder</b><span>' + esc((email.institutions || []).join('; ') || 'Not listed') + '</span>';
    html += '<b>Subject</b><span>' + esc(email.subject || 'No subject') + '</span>';
    html += '<b>Transcript</b><span>' + esc(email.transcript_status || 'Not transcribed') + '</span></div>';
    if (email.transcript_public && email.transcript) html += '<pre class="email-body">' + esc(email.transcript) + '</pre>';
    else html += '<p class="pending-note" data-email-body>Checking the central catalogue for its current public-safe transcript…</p>';
    if (email.catalogue_url) html += '<p><a href="' + esc(email.catalogue_url) + '" target="_blank" rel="noopener">Open email record in the central catalogue</a></p>';
    return html + '</div>';
  }
  function replyTimeline(entry) {
    var items = entry.reply_timeline || [];
    if (!items.length) {
      var r = entry.reply || {};
      items = (r.rejections || []).concat(r.fees || []);
    }
    if (!items.length) return '<p class="small-note">No reply or fee record is listed.</p>';
    return items.map(function (item) {
      var link = item.catalogue_url || safeUrl(item.reply);
      return '<article class="reply-card"><header><strong>' + esc(item.kind || item.status || (item.quote ? 'Fee quoted' : 'Reply')) + '</strong><time class="reply-date">' + esc(dateLabel(item.date)) + '</time></header>' +
        '<p>' + esc(item.reason || item.quote || item.status || '') + '</p>' +
        (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener">Open reply evidence</a>' : '') +
        (item.email ? emailCard(item.email, item.email_record_id, 'Reply email ' + item.email_record_id) : '') +
        '</article>';
    }).join('');
  }
  function loadLinkedEmails() {
    var cards = Array.prototype.slice.call(els.dialogContent.querySelectorAll('[data-email-id]'));
    cards.forEach(function (card) {
      var id = card.getAttribute('data-email-id'), target = card.querySelector('[data-email-body]');
      if (!id || !target) return;
      fetch('/preservation/api/email/' + encodeURIComponent(id), {headers:{'accept':'application/json'}, cache:'no-store'})
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (data) {
          if (!card.isConnected || !target.isConnected) return;
          if (data.transcript_public && data.transcript) {
            var pre = document.createElement('pre'); pre.className = 'email-body'; pre.textContent = data.transcript;
            target.replaceWith(pre);
            var status = card.querySelector('.email-meta');
            if (status) {
              var spans = status.querySelectorAll('span');
              if (spans.length > 4) spans[4].textContent = data.transcript_status || 'Public-safe transcript';
            }
          } else {
            target.textContent = data.message || data.transcript_status || 'Only public metadata is available. Restricted originals and attachments are not shown.';
          }
        }).catch(function () {
          if (target.isConnected) target.textContent = 'The public-safe email transcript could not be refreshed. Open the catalogue record to check its current publication status.';
        });
    });
  }
  function openEntry(index) {
    var entry = visible[index];
    if (!entry) return;
    els.dialogTitle.textContent = entry.institution;
    var first = entry.first_request || {};
    var reqEmail = first.email || entry.notice_email || null;
    var reqId = first.email_record_id || entry.notice_email_record_id || null;
    var refs = entry.reference || 'No sent email reference recorded';
    var fields = [
      ['Custodian type', entry.type === 'public' ? 'Public body' : 'Private body'],
      ['FOI / EIR', entry.foi_bound ? 'Yes' : 'No / not applicable'],
      ['First request', dateLabel(requestDate(entry))],
      ['Channel', entry.channel || 'Not recorded'],
      ['Current status', entry.status || 'Unknown'],
      ['Preservation category', categoryLabel(preservationCategory(entry))],
      ['Latest reply outcome', replyOutcome(entry)],
      ['Sent email reference', refs],
      ['First-request catalogue ID', reqId || 'Not linked']
    ];
    var html = '<dl class="detail-grid">' + fields.map(function (x) { return '<div class="detail-field"><dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl>';
    if (first.note) html += '<section class="detail-section"><h3>First-request qualification</h3><p>' + esc(first.note) + '</p></section>';
    html += '<section class="detail-section"><h3>First preservation request email</h3>' + emailCard(reqEmail, reqId, first.category || 'First request') + '</section>';
    if (entry.notice_email_record_id && entry.notice_email_record_id !== reqId) {
      html += '<section class="detail-section"><h3>Notice reference currently recorded</h3>' + emailCard(entry.notice_email, entry.notice_email_record_id, 'Register notice email') + '</section>';
    }
    html += '<section class="detail-section"><h3>Reply and response chronology</h3>' + replyTimeline(entry) + '</section>';
    if (entry.preservation_note) html += '<section class="detail-section"><h3>Preservation position</h3><p>' + esc(entry.preservation_note) + '</p></section>';
    if (entry.note) html += '<section class="detail-section"><h3>Register note</h3><p>' + esc(entry.note) + '</p></section>';
    html += '<section class="detail-section"><p class="small-note">A preservation request is not confirmation that the institution applied or accepted a hold. Drafts and replies are not counted as sent notices. Cached messages are public-safe copies; restricted originals and attachments are not exposed here.</p></section>';
    els.dialogContent.innerHTML = html;
    loadLinkedEmails();
    if (els.dialog.showModal) els.dialog.showModal(); else els.dialog.setAttribute('open', '');
  }
  function setCacheStatus(data, stale) {
    var stamp = data.generated_at || 'date unknown';
    els.cacheStatus.textContent = (stale ? 'Using cached snapshot · ' : 'Cache refreshed · ') + stamp;
    els.cacheStatus.dataset.state = stale ? 'stale' : 'fresh';
  }
  function bindEvents() {
    [els.search, els.type, els.status, els.reply, els.dateFrom, els.dateTo, els.sort].forEach(function (el) {
      el.addEventListener('input', renderRows);
      el.addEventListener('change', renderRows);
    });
    document.getElementById('clear-filters').addEventListener('click', function () {
      els.search.value = ''; els.type.value = ''; els.status.value = ''; els.reply.value = ''; els.dateFrom.value = ''; els.dateTo.value = ''; els.sort.value = 'date-asc'; renderRows();
    });
    document.getElementById('dialog-close').addEventListener('click', function () { els.dialog.close(); });
    els.rows.addEventListener('click', function (event) {
      var button = event.target.closest('[data-open]');
      if (button) openEntry(Number(button.getAttribute('data-open')));
    });
  }
  function applyData(data, stale) {
    db = data;
    renderSummary();
    renderRows();
    els.slotNav.innerHTML = navMarkup(db.nav);
    fetch('/areas.json', {headers:{'accept':'application/json'}, cache:'no-store'}).then(function (r) {
      if (!r.ok) throw new Error('Navigation registry ' + r.status);
      return r.json();
    }).then(updateSlotNavigation).catch(function () {});
    setCacheStatus(db, stale);
    document.getElementById('register-updated').textContent = (db.source && db.source.register_updated) || 'See register metadata';
    document.getElementById('source-updated').textContent = (db.source && db.source.index_updated) || 'Not yet imported';
  }
  function load() {
    fetch(API, {headers:{'accept':'application/json'}, cache:'no-store'}).then(function (r) {
      if (!r.ok) throw new Error('API ' + r.status);
      return r.json();
    }).then(function (data) { applyData(data, false); }).catch(function () {
      fetch('_db/view.json', {cache:'no-store'}).then(function (r) {
        if (!r.ok) throw new Error('Cache ' + r.status);
        return r.json();
      }).then(function (data) { applyData(data, true); }).catch(function () {
        els.cacheStatus.textContent = 'Register database unavailable';
        els.cacheStatus.dataset.state = 'error';
        els.rows.innerHTML = '<tr><td colspan="6" class="empty-cell">The cached register could not be loaded. Please try again later.</td></tr>';
        els.resultCount.textContent = 'Unavailable';
      });
    });
  }
  bindEvents();
  load();
})();