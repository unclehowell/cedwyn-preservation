(function () {
  'use strict';
  const ENDPOINTS = ['/preservation/api/register', 'status.json'];
  const CACHE_KEY = 'preservation-status-v1';
  const FIELDS = ['institution','type','status','channel','foi_bound','notice_date','first_request','reply','category','note'];
  const CATEGORIES = [['accepted','Full holds — named','teal','Explicit agreement to preserve everything asked for: named officer, date, systems/scope.'],['partial','Partial holds','gold','Explicit agreement to preserve some records only, or for a limited time. Not a full hold: the rest is not confirmed preserved.'],['note-only','Note-only / general assurance','amber','Case-file note, no-intention statement or general designation; no system flag or named hold. Not accepted. Includes NLW 1974 HTV clips (note-only) and Glamorgan designation.'],['refused','Refused / will not confirm','coral','Declined to preserve, will not confirm a hold, or refusal on file.'],['not-held-destroyed','Not held / destroyed','coral','Not-held or exemption outcome, or records destroyed/exhausted.'],['answered','Answered, no hold stated','blue','Reply on file, no refusal, no hold stated.'],['fee-quoted','Fee quoted, not paid','gold','Fee quoted; no hold agreed. ITV: archive at NLW, no preservation agreement.'],['no-reply','No reply','amber','Notice sent, no reply yet.'],['draft-only','Draft only','blue','Preservation notice drafted, not sent.']];
  const COUNTS = ['institutions','sent','drafted','held','reply_items','no_reply'];
  const statuses = new Map([['sent','sent'],['acknowledged','sent'],['drafted','drafted'],['drafted (paused)','drafted'],['held','held'],['unknown','unknown'],['unknown / unverified','unknown']]);
  const outcomes = new Map([['no reply yet','none'],['rejected / refused','refused'],['answered, no refusal on file','answered'],['fee quoted, not paid','fee']]);
  const colours = {sent:'teal',drafted:'blue',held:'gold',unknown:'blue',none:'amber',refused:'coral',answered:'teal',fee:'gold'};
  const root = document.getElementById('prx'), charts = document.getElementById('prx-charts'), state = document.getElementById('prx-status');
  const dialog = document.getElementById('prx-dialog'), title = document.getElementById('prx-detail-title'), detail = document.getElementById('prx-detail');
  const dateOk = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
  const dateField = (x) => x === 'not yet' || x === null || dateOk(x);
  const keysAre = (o,k) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === k.length && k.every(x=>Object.hasOwn(o,x));
  const safeInstitution = (s) => typeof s === 'string' && s.length > 0 && s.length <= 180 && !/[<>@\r\n\t]|https?:|www\.|mailto:|\b(?:gmail|outlook)\.com\b/i.test(s);
  function statusModel(doc) {
    if (!keysAre(doc,['schema','counts','generated_at','entries']) || doc.schema !== 'preservation-status-v1' || !dateOk(doc.generated_at) ||
        !keysAre(doc.counts,COUNTS) || !COUNTS.every(k=>Number.isSafeInteger(doc.counts[k]) && doc.counts[k]>=0) ||
        !Array.isArray(doc.entries) || doc.entries.length > 10000 || doc.entries.length !== doc.counts.institutions) throw new Error('Unexpected status model');
    const entries = doc.entries.map(e=>{
      if (!keysAre(e,FIELDS) || !safeInstitution(e.institution) || !['public','private'].includes(e.type) ||
          !statuses.has(e.status) || !['email','gov.uk contact form','post','not recorded',null].includes(e.channel) ||
          typeof e.foi_bound !== 'boolean' || !dateField(e.notice_date) || !keysAre(e.first_request,['date']) ||
          !dateField(e.first_request.date) || !keysAre(e.reply,['outcome']) || !outcomes.has(e.reply.outcome) || !CATEGORIES.some(c=>c[0]===e.category) || !(e.note===null || (typeof e.note==='string' && e.note.length<=400))) throw new Error('Unexpected public status row');
      return {institution:e.institution, type:e.type, status:e.status, statusKind:statuses.get(e.status),
        channel:e.channel, foi:e.foi_bound, date:dateOk(e.first_request.date)?e.first_request.date:e.notice_date,
        outcome:e.reply.outcome, replyKind:outcomes.get(e.reply.outcome), category:e.category, note:e.note};
    }).sort((a,b)=>a.institution.localeCompare(b.institution,'en-GB'));
    const byStatus = (s)=>entries.filter(e=>e.statusKind===s), byReply = (s)=>entries.filter(e=>e.replyKind===s), byCategory = (s)=>entries.filter(e=>e.category===s);
    if (CATEGORIES.reduce((a,c)=>a+byCategory(c[0]).length,0) !== entries.length) throw new Error('Category counts differ');
    if (['sent','drafted','held'].some(k=>byStatus(k).length !== doc.counts[k]) || byReply('none').length !== doc.counts.no_reply) throw new Error('Status counts differ');
    return {counts:doc.counts, generated:doc.generated_at, entries, byStatus, byReply, byCategory};
  }
  const dateText = (v) => dateOk(v) ? new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(v)) : 'Not evidenced';
  const newEl = (tag, cls, value) => {const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=String(value);return el;};
  const svgEl = (tag, attrs) => {const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;};
  let opener=null;
  function open(trigger, item, model, usedFallback) {
    opener=trigger; title.textContent=item.title; detail.replaceChildren();
    const description = item.description || `${item.entries.length} of ${model.counts.institutions} custodians.`;
    detail.append(newEl('p','',description),newEl('p','prx-detail-note','A request or acknowledgement does not confirm a preservation hold.'));
    if (item.entries) {
      const list=newEl('ul','prx-detail-list');
      function fill(query) {
        const filtered=item.entries.filter(e=>e.institution.toLocaleLowerCase('en-GB').includes(query));
        list.replaceChildren(...filtered.map(e=>{
          const row=newEl('li',''), record=newEl('details','prx-record'), summary=newEl('summary','prx-detail-row');
          summary.append(newEl('b','',e.institution),newEl('span','',e.status));
          const grid=newEl('dl','prx-facts');
          for(const [key,value] of [['Custodian type',e.type==='public'?'Public body':'Private body'],['FOI / EIR',e.foi?'Yes':'No / not applicable'],['First request',dateText(e.date)],['Channel',e.channel||'Not recorded'],['Current status',e.status],['Latest reply outcome',e.outcome],['Preservation category',(CATEGORIES.find(c=>c[0]===e.category)||[])[1]||e.category],['Preservation position',e.note||'No named hold recorded.']]) {
            const cell=newEl('div','');cell.append(newEl('dt','',key),newEl('dd','',value));grid.append(cell);
          }
          record.append(summary,grid);row.append(record);return row;
        }));
        if(!filtered.length)list.append(newEl('li','prx-detail-row',query?'No matching custodians':'No custodians in this category'));
      }
      if(item.entries.length>8){
        const field=newEl('input','prx-query');field.type='search';field.placeholder='Find a custodian';field.setAttribute('aria-label','Find a custodian');
        field.addEventListener('input',()=>fill(field.value.trim().toLocaleLowerCase('en-GB')));detail.append(field);
      }
      fill('');detail.append(list);
    }
    detail.append(newEl('p','prx-detail-note',`${usedFallback?'Cached status snapshot':'Status snapshot'} · ${dateText(model.generated)}`));
    if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
    dialog.scrollTop=0;
    dialog.querySelector('.prx-close').focus({preventScroll:true});
  }
  function activate(el,item,model,cache) {
    el.type='button';el.setAttribute('aria-haspopup','dialog');el.setAttribute('aria-label',item.spoken);
    el.addEventListener('click',()=>open(el,item,model,cache));return el;
  }
  function ring(item,model,cache) {
    const button=activate(newEl('button','prx-tile'),item,model,cache);
    button.style.setProperty('--prx-accent',`var(--prx-${item.colour})`);
    const mark=newEl('span','prx-mark');mark.setAttribute('aria-hidden','true');
    const node=svgEl('svg',{viewBox:'0 0 56 56',focusable:'false'});
    const arc=Math.max(0,Math.min(100,item.total?100*item.n/item.total:0));
    node.append(svgEl('circle',{cx:28,cy:28,r:23,pathLength:100,class:'prx-ring-track'}));
    if(arc>0)node.append(svgEl('circle',{cx:28,cy:28,r:23,pathLength:100,'stroke-dasharray':`${arc} ${100-arc}`,class:'prx-ring-fill'}));
    const icon=svgEl('svg',{viewBox:'0 0 24 24',class:'prx-tile-glyph',focusable:'false'});
    icon.append(svgEl('path',{d:item.icon}));mark.append(node,icon);
    const number=newEl('span','prx-number',item.n), den=newEl('small','',`/${item.total}`);number.append(den);
    button.append(mark,number,newEl('span','prx-label',item.label));return button;
  }
  function bar(item,model,cache) {
    const button=activate(newEl('button','prx-bar'),item,model,cache);
    button.style.setProperty('--prx-accent',`var(--prx-${item.colour})`);
    const track=newEl('span','prx-bar-track'), fill=newEl('span','prx-bar-fill');
    fill.style.width=`${Math.max(0,Math.min(100,item.total?100*item.n/item.total:0))}%`;
    track.setAttribute('aria-hidden','true');track.append(fill);
    button.append(newEl('span','prx-bar-label',item.label),newEl('span','prx-bar-value',item.n),track);return button;
  }
  function panel(label,items,model,cache) {
    const section=newEl('section','prx-panel'), group=newEl('div','prx-bars');
    const heading=newEl('div','prx-panel-title',label);heading.setAttribute('role','heading');heading.setAttribute('aria-level','2');
    section.append(heading,group);
    group.append(...items.map(i=>bar(i,model,cache)));return section;
  }
  function render(model, cache) {
    const total=model.counts.institutions;
    const sent=model.byStatus('sent');const awaiting=sent.filter(e=>e.replyKind==='none');
    const metric=(label,entries,den,colour,extra={})=>({title:label,label,entries,n:entries.length,total:den,colour,spoken:`${label}: ${entries.length} of ${den}. View public status details`,...extra});
    const gauges=newEl('div','prx-gauges'), panels=newEl('div','prx-panels');
    gauges.append(ring(metric('Full holds',model.byCategory('accepted'),total,'teal',{icon:'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z',description:'Explicit agreement to preserve everything asked for, with named officer, date and systems/scope. Partial holds, note-only and general assurances do not count as full holds.'}),model,cache),
      ring(metric('Partial holds',model.byCategory('partial'),total,'gold',{icon:'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM12 3v18',description:'Explicit agreement to preserve some records only, or for a limited time. Everything outside that scope is not confirmed preserved.'}),model,cache),
      ring(metric('Notices sent',sent,total,'teal',{icon:'M3 12l5 5L21 5'}),model,cache));
    const responses=CATEGORIES.map(([id,label,colour,desc])=>metric(label,model.byCategory(id),total,colour,{description:desc}));
    const requests=[['Sent','sent'],['Draft only','drafted'],['Held','held']].map(([label,k])=>metric(label,model.byStatus(k),total,colours[k]));
    panels.append(panel('Preservation response — all categories',responses,model,cache),panel('Request status',requests,model,cache));
    const counts=newEl('div','prx-counts');
    function badge(label, n, desc, entries) {
      const button=activate(newEl('button','prx-count'),{label,title:label,spoken:`${n} ${label}. View public status details`,description:desc,entries},model,cache);
      button.append(newEl('b','',n),newEl('span','',label));return button;
    }
    counts.append(badge('Custodians listed',total,`${total} custodians in the status snapshot. This list is known to be incomplete: more possible record holders have been identified since, but identification alone means they have not been asked and have not agreed to preserve anything, so they are not counted here.`,model.entries),
      badge('As of '+dateText(model.generated),total,`${total} custodians. Categories sum to ${total}. Snapshot ${dateText(model.generated)}.`),badge('Reply records',model.counts.reply_items,`${model.counts.reply_items} reply records in the snapshot. This is an aggregate count, not a count of custodians. Individual reply records are not available on this public dashboard.`));
    charts.replaceChildren(gauges,panels,counts);charts.hidden=false;state.hidden=true;root.dataset.state=cache?'cached':'ready';
  }
  dialog.addEventListener('close',()=>{if(opener)opener.focus({preventScroll:true});detail.replaceChildren();});
  dialog.querySelector('form').addEventListener('submit',(event)=>{if(typeof dialog.close!=='function'){event.preventDefault();dialog.removeAttribute('open');opener?.focus();detail.replaceChildren();}});
  async function load() {
    // Last good copy on the visitor's device first, so the dashboard still
    // shows dated numbers if the main site or centre is unreachable.
    try {
      const saved=localStorage.getItem(CACHE_KEY);
      if(saved) render(statusModel(JSON.parse(saved)),true);
    } catch (_) {}
    for(const url of ENDPOINTS) {
      try {
        const response=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',headers:{Accept:'application/json'}});
        if(!response.ok || !(response.headers.get('content-type')||'').toLowerCase().startsWith('application/json')) throw new Error('Status unavailable');
        const doc=await response.json();
        render(statusModel(doc),false);
        try { localStorage.setItem(CACHE_KEY,JSON.stringify(doc)); } catch (_) {}
        return;
      } catch (_) {}
    }
    if(root.dataset.state!=='cached'){root.dataset.state='unavailable';state.hidden=false;state.textContent='Status unavailable';}
  }
  if(location.hostname.endsWith('github.io')){
    const banner=newEl('p','prx-status','Fallback copy — the main address is bucklerfamily.estate/preservation/');
    root.prepend(banner);
  }
  state.hidden=false;
  load();
}());
