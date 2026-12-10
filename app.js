// Grazing Tracker. Entries are saved on the phone first, then synced to a Google Sheet when there is signal.
'use strict';

const AU = { cows: ['Cows', 0.75], nursingCalves: ['Nursing calves', 0.25], weanedCalves: ['Weaned calves', 0.45], yearlings: ['Yearlings', 0.65],
  bulls: ['Bulls', 0.9], ewes: ['Ewes', 0.14], rams: ['Rams', 0.21], nursingLambs: ['Nursing lambs', 0.07], weanedLambs: ['Weaned lambs', 0.1] };
const MIN_HEIGHT = 4;   // inches: NRCS workbook "move at 4 inches"
const MIN_REST = 30;    // days
const OFF = 'off';      // herd is off the paddocks (barn, sacrifice area, hay area)
const TYPES = { move: 'Herd move', herd: 'Herd count', hay: 'Hay', check: 'Pasture check', animal: 'Animal check', point: 'Photo point', toe: 'Toe test', soil: 'Spring soil check', log: 'Daily log / ride',
  plant: 'Plant added', done: 'Reminder done' };
const NO_FORM = ['plant', 'done'];

const PADS = Object.fromEntries(FARM.pads.map(p => [p.id, p]));
const padName = id => id === OFF ? 'Off pasture' : (PADS[id] ? PADS[id].name : (id || ''));
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const nowTime = () => { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const dnum = s => Date.parse(s + 'T00:00:00Z') / 864e5;
const days = (a, b) => Math.round(dnum(b) - dnum(a));
const addDay = (s, n) => new Date((dnum(s) + n) * 864e5).toISOString().slice(0, 10);
const nice = s => new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const num = v => (v === '' || v === null || v === undefined || isNaN(+v)) ? null : +v;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------- storage (IndexedDB) ----------
let db, records = [];
const idb = req => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
async function openDb() {
  const r = indexedDB.open('grazing', 2);
  r.onupgradeneeded = () => {
    if (!r.result.objectStoreNames.contains('records')) r.result.createObjectStore('records', { keyPath: 'id' });
    if (!r.result.objectStoreNames.contains('kv')) r.result.createObjectStore('kv');
  };
  db = await idb(r);
  await loadPictures();
  records = await idb(db.transaction('records').objectStore('records').getAll());
}
async function put(rec) {
  await idb(db.transaction('records', 'readwrite').objectStore('records').put(rec));
  const i = records.findIndex(r => r.id === rec.id);
  if (i < 0) records.push(rec); else records[i] = rec;
}
const cfg = {
  get: k => localStorage.getItem('grazing.' + k) || '',
  set: (k, v) => localStorage.setItem('grazing.' + k, v)
};

// ---------- derived numbers ----------
const order = (a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')) || String(a.created).localeCompare(String(b.created));
const live = type => records.filter(r => !r.deleted && (!type || r.type === type)).sort(order);

// Each stay: which paddock, when the herd came and left, grass height going in and coming out.
function stays() {
  const m = live('move');
  return m.map((r, i) => ({ pad: r.to, on: r.date, off: m[i + 1] ? m[i + 1].date : null, inH: num(r.inHeight), outH: m[i + 1] ? num(m[i + 1].outHeight) : null, id: r.id }));
}
const current = () => { const s = stays().filter(x => x.on <= today()); return s[s.length - 1] || null; };

function padStatus(id, onDate = today()) {
  const mine = stays().filter(s => s.pad === id && s.on <= onDate);
  if (!mine.length) return { key: 'none', text: 'No grazing recorded', rest: null };
  const last = mine[mine.length - 1];
  if (!last.off || last.off > onDate) return { key: 'now', text: `Herd here ${plural(days(last.on, onDate), 'day')}`, rest: 0, last };
  const rest = days(last.off, onDate);
  return { key: rest < MIN_REST ? 'short' : 'rest', text: `Rested ${plural(rest, 'day')}`, rest, last };
}

function auOn(date) {
  const h = live('herd').filter(r => r.date <= date);
  if (!h.length) return null;
  const r = h[h.length - 1];
  return Object.entries(AU).reduce((t, [k, [, f]]) => t + (num(r[k]) || 0) * f, 0);
}

function planOn(date) {
  const list = FARM.plan[date.slice(0, 4)];
  if (!list) return null;
  const i = list.findIndex(v => v[1] <= date && date < v[2]);
  if (i < 0) return null;
  return { pad: list[i][0], off: list[i][2], next: list[i + 1] ? list[i + 1][0] : null };
}

function yearStats(y) {
  const first = `${y}-01-01`, end = `${y}-12-31`, t = today();
  const all = stays();
  const perPad = Object.fromEntries(FARM.pads.map(p => [p.id, { days: 0, aud: 0 }]));
  let grazeDays = 0, audMissing = false, shortRests = 0, minRest = null;
  const lastOff = {};
  for (const s of all) {
    if (PADS[s.pad]) {
      if (lastOff[s.pad] && s.on >= first && s.on <= end) {
        const rest = days(lastOff[s.pad], s.on);
        if (minRest === null || rest < minRest) minRest = rest;
        if (rest < MIN_REST) shortRests++;
      }
      if (s.off) lastOff[s.pad] = s.off;
      const stop = s.off || t;
      for (let d = s.on < first ? first : s.on; d < stop && d <= end; d = addDay(d, 1)) {
        grazeDays++; perPad[s.pad].days++;
        const au = auOn(d);
        if (au === null) audMissing = true; else perPad[s.pad].aud += au;
      }
    }
  }
  const inYear = type => live(type).filter(r => r.date.startsWith(y));
  const moves = inYear('move');
  const outs = moves.map(r => num(r.outHeight)).filter(v => v !== null);
  const hay = k => inYear('hay').filter(r => r.kind === k).reduce((a, r) => a + (num(r.pounds) || 0), 0) / 2000;
  const bare = inYear('check').map(r => num(r.bare)).filter(v => v !== null);
  const avg = a => a.length ? a.reduce((x, z) => x + z, 0) / a.length : null;
  return { grazeDays, perPad, audMissing, shortRests, minRest, moves: moves.length, avgOut: avg(outs),
    lowOut: outs.filter(v => v < MIN_HEIGHT).length, nOut: outs.length, hayFed: hay('fed'), hayBought: hay('bought'), hayCut: hay('cut'), bare: avg(bare) };
}

// ---------- screens ----------
let tab = 'home', addType = null, editing = null, selected = null, photoData = null, progYear = null, touched = false;

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.style.display = 'block';
  clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = 'none', 3500);
}

// ---------- back: the on-screen button and the phone's back swipe ----------
function leaveForm() {
  if ((touched || photoData) && !confirm('Leave without saving?')) return;
  tab = editing ? 'log' : 'add'; addType = null; editing = null; selected = null; render(); window.scrollTo(0, 0);
}
// One browser history entry for each level below the Map, so a back swipe goes up one level instead of closing the app.
const depth = () => (tab === 'home' ? 0 : 1) + (tab === 'add' && addType ? 1 : 0) + ($('#sheet').hidden ? 0 : 1);
let rewinding = false, historyTimer;
function matchHistory() {
  clearTimeout(historyTimer);
  historyTimer = setTimeout(() => {
    if (rewinding) return;
    const want = depth(), have = (history.state && history.state.d) || 0;
    for (let d = have + 1; d <= want; d++) history.pushState({ d }, '');
    if (want < have) { rewinding = true; history.go(want - have); }
  });
}
window.addEventListener('popstate', () => {
  if (rewinding) { rewinding = false; return matchHistory(); }
  if (!$('#sheet').hidden) closeSheet();
  else if (tab === 'add' && addType) leaveForm();
  else if (tab !== 'home') { tab = 'home'; render(); window.scrollTo(0, 0); }
  matchHistory();
});

function render() {
  closeSheet();
  if (!(tab === 'add' && addType === 'point')) stopLocation();
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  ({ home: viewHome, add: viewAdd, log: viewLog, progress: viewProgress, settings: viewSettings })[tab]();
  syncLabel();
  matchHistory();
}

function mapSvg() {
  const color = { now: 'var(--now)', short: 'var(--short)', rest: 'var(--rest)', none: 'var(--none)' };
  return `<div class="mapwrap"><svg viewBox="0 0 ${FARM.w} ${FARM.h}" role="img" aria-label="Paddock map"><image href="map.jpg" width="${FARM.w}" height="${FARM.h}"/>` +
    FARM.pads.map(p => `<path class="pad${selected === p.id ? ' sel' : ''}" data-pad="${p.id}" d="${p.d}" fill="${color[padStatus(p.id).key]}"><title>${esc(p.name)}</title></path>`).join('') +
    FARM.flds.map(d => `<path class="fld" d="${d}"/>`).join('') +
    FARM.pads.map(p => `<text class="plbl" x="${p.c[0]}" y="${p.c[1] + 4}">${esc(p.name)}</text>`).join('') + '</svg></div>';
}

function viewHome() {
  const cur = current(), plan = planOn(today());
  const scroll = $('.mapwrap') ? $('.mapwrap').scrollLeft : null;
  let head;
  if (!cur) head = `<div class="big">No moves logged yet</div><div class="mut">Tap a paddock on the map, or use the button below, to record where the herd is.</div>`;
  else {
    const au = auOn(today());
    head = `<div class="mut">Herd is in</div><div class="big">${esc(padName(cur.pad))}</div><div>Since ${nice(cur.on)} (${plural(days(cur.on, today()), 'day')})` +
      `${cur.inH !== null ? `, went in at ${cur.inH} in` : ''}</div>${au === null ? '' : `<div class="mut">${au.toFixed(1)} animal units</div>`}`;
  }
  if (plan) head += `<div class="mut">Plan for today: ${esc(padName(plan.pad))} until ${nice(plan.off)}${plan.next ? `, then ${esc(padName(plan.next))}` : ''}</div>`;
  let detail = '';
  if (selected) {
    const p = PADS[selected], s = padStatus(selected);
    detail = `<div class="card"><h2>Paddock ${esc(p.name)}</h2><div>${esc(p.field)}, ${p.ac} ac</div><div>${s.text}</div>` +
      (s.last && s.last.outH !== null ? `<div class="mut">Left at ${s.last.outH} in last time</div>` : '') +
      `<button class="btn main" data-act="moveto">Move herd here</button><button class="btn" data-act="checkpad">Record a pasture check</button><button class="btn" data-act="pointpad">Take a photo point</button></div>`;
  }
  const rows = FARM.pads.map(p => ({ p, s: padStatus(p.id) })).filter(x => x.s.key === 'rest' || x.s.key === 'short').sort((a, b) => b.s.rest - a.s.rest);
  $('#view').innerHTML = `${dueHtml()}<div class="card">${head}<button class="btn main" data-act="newmove">Log a herd move</button></div>
    <div class="card">${mapSvg()}<div class="legend"><span><i class="sw" style="background:var(--now)"></i>Herd here</span><span><i class="sw" style="background:var(--short)"></i>Resting under ${MIN_REST} days</span>
    <span><i class="sw" style="background:var(--rest)"></i>Rested ${MIN_REST}+ days</span><span><i class="sw" style="background:var(--none)"></i>No record</span></div><div class="mut">Swipe the map sideways. Tap a paddock for details. Aerial imagery: Google Earth.</div></div>
    ${detail}${rows.length ? `<div class="card"><h2>Longest rested</h2><table>${rows.slice(0, 6).map(x => `<tr><td>${esc(x.p.name)}</td><td class="n">${plural(x.s.rest, 'day')}</td></tr>`).join('')}</table></div>` : ''}`;
  const wrap = $('.mapwrap'), focus = cur && PADS[cur.pad];
  // keep the user's place; on first showing, centre on the herd
  wrap.scrollLeft = scroll !== null ? scroll : focus ? focus.c[0] * wrap.scrollWidth / FARM.w - wrap.clientWidth / 2 : 0;
}

const field = (name, label, attrs = '', hint = '') => `<label for="f_${name}">${label}${hint ? ` <small>${hint}</small>` : ''}</label><input id="f_${name}" name="${name}" ${attrs}>`;
const numField = (name, label, hint, step = 'any') => field(name, label, `type="number" inputmode="decimal" min="0" step="${step}"`, hint);
const select = (name, label, opts) => `<label for="f_${name}">${label}</label><select id="f_${name}" name="${name}">${opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>`;
const area = (name, label) => `<label for="f_${name}">${label}</label><textarea id="f_${name}" name="${name}"></textarea>`;
const photoField = `<label for="photo">Photo <small>(optional)</small></label><input id="photo" type="file" accept="image/*">`;
const padOptions = extra => [['', 'Choose a paddock'], ...FARM.pads.map(p => [p.id, `${p.name} (${p.ac} ac)`]), ...extra];

function formFields(type) {
  if (type === 'move') {
    const cur = current();
    return select('to', 'Moving to', padOptions([[OFF, 'Off pasture (barn or hay area)']])) +
      numField('outHeight', `Grass height left behind${cur && PADS[cur.pad] ? ' in ' + esc(padName(cur.pad)) : ''}`, '(inches)', '0.5') +
      numField('inHeight', 'Grass height in the new paddock', '(inches)', '0.5') + '<div id="warnings"></div>' + area('note', 'Note') + photoField;
  }
  if (type === 'herd') return '<div class="mut">Enter the whole herd as it is now. It stays in effect until the next count.</div>' +
    Object.entries(AU).map(([k, [n]]) => numField(k, n, '', '1')).join('') + area('note', 'What changed (births, sales, losses)');
  if (type === 'hay') return select('kind', 'What happened', [['fed', 'Fed hay'], ['bought', 'Bought hay'], ['cut', 'Cut hay (our field)']]) +
    '<div class="row"><div>' + numField('bales', 'Bales', '', '1') + '</div><div>' + numField('baleLb', 'Pounds per bale') + '</div></div>' +
    numField('pounds', 'Total pounds', '(filled in from bales)') + numField('cost', 'Cost', '(dollars, if bought)') + area('note', 'Note') + photoField;
  return select('activity', 'Main activity', ['Herd check', 'Herding', 'Health issue', 'Predator sighting or loss', 'Fence or water repair', 'Irrigation', 'Weather', 'Other'].map(a => [a, a])) +
    '<div class="row"><div>' + field('start', 'Start location', 'type="text"') + '</div><div>' + field('end', 'End location', 'type="text"') + '</div></div>' +
    select('method', 'How you got around', ['On foot', 'ATV / UTV', 'Horse / mule', 'Truck', 'Not applicable'].map(a => [a, a])) + area('note', 'Observations') + photoField;
}

function viewAdd() {
  if (!addType) {
    $('#view').innerHTML = `<div class="card"><h2>What are you recording?</h2>${Object.entries(TYPES).filter(([k]) => !NO_FORM.includes(k)).map(([k, n]) => `<button class="btn${k === 'move' ? ' main' : ''}" data-add="${k}">${n}</button>`).join('')}</div>`;
    return;
  }
  const isField = FIELD_TYPES.includes(addType);
  if (isField) startForm(addType);
  touched = false;
  const top = `<button type="button" class="back" data-act="back">‹ Back</button><h2>${editing ? 'Edit: ' : ''}${TYPES[addType]}</h2><div class="row"><div>${field('date', 'Date', 'type="date" required')}</div><div>${field('time', 'Time', 'type="time"')}</div></div>`;
  const buttons = '<button class="btn main" type="submit">Save</button><button class="btn" type="button" data-act="cancel">Cancel</button>';
  $('#view').innerHTML = isField ? `<form id="form"><div class="card">${top}</div>${FORMS[addType]()}${buttons}</form>`
    : `<form class="card" id="form">${top}${formFields(addType)}${buttons}</form>`;
  const f = $('#form');
  const values = editing || { date: today(), time: nowTime(), ...(addType === 'move' || FIELD_TYPES.includes(addType) ? { to: selected || '', pad: selected || '' } : {}),
    ...(addType === 'hay' ? { baleLb: cfg.get('baleLb') } : {}) };
  if (addType === 'herd' && !editing) {   // start from the last count so only changes need typing
    const last = live('herd').pop();
    if (last) Object.keys(AU).forEach(k => values[k] = last[k]);
  }
  for (const el of f.elements) if (el.name && values[el.name] !== undefined && values[el.name] !== null) el.value = values[el.name];
  photoData = null;
  f.addEventListener('input', e => {
    if (addType === 'hay' && (e.target.name === 'bales' || e.target.name === 'baleLb')) {
      const b = num(f.bales.value), w = num(f.baleLb.value);
      if (b !== null && w !== null) f.pounds.value = Math.round(b * w);
    }
    if (addType === 'move') moveWarnings();
  });
  if (isField) afterForm(addType);
  watchPhotoInput();
  f.addEventListener('submit', save);
  if (addType === 'move') moveWarnings();
}

function moveWarnings() {
  const f = $('#form'), w = [];
  const out = num(f.outHeight.value), to = f.to.value, date = f.date.value || today();
  if (out !== null && out < MIN_HEIGHT) w.push(`Grass left behind is under ${MIN_HEIGHT} inches.`);
  if (!editing && PADS[to]) {
    const s = padStatus(to, date);
    if (s.key === 'now') w.push('The herd is already recorded in that paddock.');
    else if (s.key === 'short') w.push(`${padName(to)} has rested only ${plural(s.rest, 'day')}.`);
  }
  const inH = num(f.inHeight.value);
  if (inH !== null && inH <= MIN_HEIGHT) w.push(`The new paddock is already at ${MIN_HEIGHT} inches or less.`);
  $('#warnings').innerHTML = w.map(x => `<div class="warn">${esc(x)}</div>`).join('');
}

function shrink(file, max = 1200) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.7));
    };
    im.onerror = no; im.src = url;
  });
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

async function save(e) {
  e.preventDefault();
  const f = e.target, rec = editing ? { ...editing } : { id: uid(), type: addType, created: new Date().toISOString(), by: cfg.get('name') };
  for (const el of f.elements) if (el.name) rec[el.name] = el.value.trim();
  if (rec.type === 'move' && !rec.to) return toast('Choose where the herd is moving to.');
  if (FIELD_TYPES.includes(rec.type)) { const missing = await finishRecord(rec); if (missing) return toast(missing); }
  if (rec.type === 'hay' && num(rec.pounds) === null) return toast('Enter total pounds, or bales and pounds per bale.');
  if (rec.type === 'herd' && Object.keys(AU).every(k => rec[k] === '')) return toast('Enter at least one head count.');
  if (photoData) { rec.photo = photoData; rec.photoUrl = ''; }
  rec.updatedAt = new Date().toISOString(); rec.dirty = true;
  if (rec.type === 'hay' && rec.baleLb) cfg.set('baleLb', rec.baleLb);
  await put(rec);
  toast('Saved on this phone.');
  const back = editing ? 'log' : 'home';
  addType = null; editing = null; selected = null; tab = back; render(); sync(true);
}

function summary(r) {
  const n = v => v !== undefined && v !== '' && v !== null;
  if (r.type === 'move') return `To ${padName(r.to)}${n(r.outHeight) ? `, left ${r.outHeight} in` : ''}${n(r.inHeight) ? `, new ${r.inHeight} in` : ''}`;
  if (r.type === 'herd') return Object.entries(AU).filter(([k]) => num(r[k])).map(([k, [name]]) => `${r[k]} ${name.toLowerCase()}`).join(', ') || 'No animals';
  if (r.type === 'hay') return `${{ fed: 'Fed', bought: 'Bought', cut: 'Cut' }[r.kind]} ${Math.round(num(r.pounds) || 0).toLocaleString()} lb${n(r.cost) ? `, $${r.cost}` : ''}`;
  if (FIELD_TYPES.includes(r.type) || NO_FORM.includes(r.type)) return fieldSummary(r);
  return `${r.activity}${r.start || r.end ? ` (${r.start || '?'} to ${r.end || '?'})` : ''}`;
}

function viewLog() {
  const list = live().reverse();
  $('#view').innerHTML = `<div class="card"><h2>History</h2>${list.length ? '' : '<div class="mut">Nothing recorded yet.</div>'}${list.slice(0, 200).map(r =>
    `<div class="entry"><div><b>${TYPES[r.type] || esc(r.type)}</b> <span class="mut">${nice(r.date)}${r.by ? ' by ' + esc(r.by) : ''}${r.dirty ? ' (not synced)' : ''}</span><div>${esc(summary(r))}</div>
     ${r.note ? `<div class="mut">${esc(r.note)}</div>` : ''}${r.photo || r.thumb ? `<img src="${esc(r.photo || r.thumb)}" alt="Photo">` : ''}${/^https:\/\//.test(r.photoUrl || '') ? `<a href="${esc(r.photoUrl)}" target="_blank" rel="noopener">Full photo</a>` : ''}</div>
     <button type="button" ${NO_FORM.includes(r.type) ? `data-del="${esc(r.id)}">Delete` : `data-edit="${esc(r.id)}">Edit`}</button></div>`).join('')}${list.length > 200 ? '<div class="mut">Showing the newest 200. The export has everything.</div>' : ''}</div>`;
}

function viewProgress() {
  const years = [...new Set([...live().map(r => r.date.slice(0, 4)), today().slice(0, 4)])].sort();
  if (!years.includes(progYear)) progYear = today().slice(0, 4);
  const st = Object.fromEntries(years.map(y => [y, yearStats(y)]));
  const f = (v, d = 0) => v === null || v === undefined ? '–' : v.toFixed(d);
  const row = (label, fn, plan) => `<tr><td>${label}</td>${years.map(y => `<td class="n">${fn(st[y])}${plan && FARM.planSummary[y] ? `<div class="mut">plan ${FARM.planSummary[y][plan]}</div>` : ''}</td>`).join('')}</tr>`;
  const s = st[progYear];
  const grazed = FARM.pads.map(p => ({ p, ...s.perPad[p.id] }));
  const max = Math.max(1, ...grazed.map(g => g.aud / g.p.ac));
  $('#view').innerHTML = `<div class="card"><h2>Year by year</h2><div class="scroll"><table><tr><th>Measure</th>${years.map(y => `<th class="n">${y}</th>`).join('')}</tr>
    ${row('Days grazed on paddocks', x => x.grazeDays)}${row('Herd moves', x => x.moves, 'moves')}${row('Hay fed (tons)', x => f(x.hayFed, 1), 'hayTons')}
    ${row('Hay bought (tons)', x => f(x.hayBought, 1))}${row('Hay cut (tons)', x => f(x.hayCut, 1))}${row(`Rests under ${MIN_REST} days`, x => x.shortRests)}
    ${row('Shortest rest (days)', x => f(x.minRest), 'minRest')}${row('Average height left (in)', x => f(x.avgOut, 1))}${row(`Moves left under ${MIN_HEIGHT} in`, x => x.nOut ? `${x.lowOut} of ${x.nOut}` : '–')}
    ${row('Average bare ground (%)', x => f(x.bare))}</table></div><div class="mut">The current year is to date. Rest is counted only between stays recorded here.</div></div>
    <div class="card"><h2>By paddock</h2><label for="py">Year</label><select id="py">${years.map(y => `<option${y === progYear ? ' selected' : ''}>${y}</option>`).join('')}</select>
    <table><tr><th>Paddock</th><th class="n">Days</th><th class="n">Animal unit days per acre</th><th style="width:30%"></th></tr>
    ${grazed.map(g => `<tr><td>${esc(g.p.name)}</td><td class="n">${g.days}</td><td class="n">${(g.aud / g.p.ac).toFixed(0)}</td><td><div class="bar" style="width:${(g.aud / g.p.ac / max * 100).toFixed(0)}%;${g.aud ? '' : 'display:none'}"></div></td></tr>`).join('')}</table>
    ${s.audMissing ? '<div class="warn">Some grazing days have no herd count on or before that date, so animal unit days are too low. Add a herd count dated at the start.</div>' : ''}</div>`;
  $('#py').addEventListener('change', e => { progYear = e.target.value; viewProgress(); });
}

function viewSettings() {
  const waiting = records.filter(r => r.dirty).length;
  $('#view').innerHTML = `<form class="card" id="set"><h2>This phone</h2><div id="offline" class="warn">Checking whether the app can open with no signal…</div>${field('name', 'Your name', 'type="text" autocomplete="name"', '(shown on your entries)')}
    ${field('url', 'Sync address', 'type="url" inputmode="url" placeholder="https://script.google.com/..."', '(from the Google Sheet setup)')}
    ${field('key', 'Farm passcode', 'type="password" autocomplete="off"')}<button class="btn main" type="submit">Save settings</button>
    <button class="btn" type="button" data-act="syncnow">Sync now</button><div class="mut">${plural(waiting, 'entry').replace('entrys', 'entries')} waiting to sync.${cfg.get('lastSync') ? ' Last synced ' + esc(cfg.get('lastSync')) + '.' : ''}</div></form>
    <div class="card"><h2>Download records</h2><button class="btn" data-act="csv">All entries (spreadsheet)</button><button class="btn" data-act="nrcs">NRCS weekly log (spreadsheet)</button>
    <button class="btn" data-act="backup">Backup file</button><label for="restore">Restore from a backup file</label><input id="restore" type="file" accept=".json,application/json"></div>`;
  settingsExtra();
  const f = $('#set');
  (window.caches ? caches.match('app.js') : Promise.resolve(null)).then(hit => {
    const el = $('#offline');
    if (el) el.textContent = hit ? 'Ready to open with no signal.' : 'Not ready to open with no signal yet. Stay connected, close the app, open it again and check here.';
  });
  ['name', 'url', 'key'].forEach(k => f.elements[k].value = cfg.get(k));
  f.addEventListener('submit', e => {
    e.preventDefault();
    const url = f.elements.url.value.trim();
    if (url && !/^https:\/\//.test(url)) return toast('The sync address must start with https://');
    if (url !== cfg.get('url')) { cfg.set('seq', '0'); records.forEach(r => r.dirty = true); records.forEach(r => put(r)); }
    ['name', 'key'].forEach(k => cfg.set(k, f.elements[k].value.trim())); cfg.set('url', url);
    toast('Settings saved.'); sync();
  });
  $('#restore').addEventListener('change', async e => {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      let n = 0;
      for (const r of data) {
        if (!r.id || !TYPES[r.type] || !/^\d{4}-\d\d-\d\d$/.test(r.date)) continue;
        const mine = records.find(x => x.id === r.id);
        if (!mine || mine.updatedAt < r.updatedAt) { await put({ ...r, dirty: true }); n++; }
      }
      toast(`Restored ${n} entries.`); render();
    } catch (err) { toast('That is not a backup file from this app.'); }
  });
}

// ---------- export ----------
function download(name, text, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = rows => '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n');
function allCsv() {
  const cols = ['date', 'time', 'type', 'by', 'to', 'pad', 'outHeight', 'inHeight', 'height', 'bare', 'kind', 'bales', 'baleLb', 'pounds', 'cost', 'klass', 'tag', 'weight', 'bcs', 'activity', 'start', 'end', 'method', ...Object.keys(AU), 'kind_', 'speciesText', 'stage', 'problems', 'oldpats', 'rumen', 'dungAvg', 'dung', 'flags', 'flagwho', 'eyes', 'meds', 'facing', 'lat', 'lon', 'toes', 'worms', 'soak', 'feel', 'name', 'note', 'notesText', 'photoUrl'];
  const flat = v => Array.isArray(v) ? v.map(x => typeof x === 'object' ? Object.values(x).filter(Boolean).join(' ') : x).join('; ') : v && typeof v === 'object' ? Object.entries(v).filter(([, n]) => n).map(([k, n]) => `${k}: ${n}`).join('; ') : v;
  return csv([cols, ...live().map(r => cols.map(c => c === 'to' || c === 'pad' ? (r[c] ? padName(r[c]) : '') : c === 'kind_' ? (r.type === 'animal' ? r.kind : '') : c === 'kind' && r.type === 'animal' ? '' : flat(r[c])))]);
}
function nrcsCsv() {
  const rows = [['Date', 'Start Location', 'End Location', 'Method', 'Prime Activity', 'Observations']];
  let from = '';
  for (const r of live()) {
    if (r.type === 'log') rows.push([r.date, r.start, r.end, r.method, r.activity, r.note]);
    if (r.type === 'move') { rows.push([r.date, from, padName(r.to), '', 'Herd move', summary(r) + (r.note ? '. ' + r.note : '')]); from = padName(r.to); }
  }
  return csv(rows);
}

// ---------- sync ----------
let syncing = false, syncError = '', triedPack = false;
function syncLabel() {
  const waiting = records.filter(r => r.dirty).length;
  $('#syncbtn').textContent = syncing ? 'Syncing…' : !cfg.get('url') ? 'Saved on this phone only' : !navigator.onLine ? `Offline, ${waiting} waiting` : syncError ? 'Sync problem' : waiting ? `${waiting} to sync` : 'Synced';
}
async function sync(quiet) {
  const url = cfg.get('url');
  if (!url || syncing || !navigator.onLine) { if (!quiet && !url) toast('Add the sync address in Settings first.'); else if (!quiet && !navigator.onLine) toast('No signal. Entries are safe on this phone.'); syncLabel(); return; }
  syncing = true; syncError = ''; syncLabel();
  let changed = false;
  try {
    let more = true;
    while (more) {
      const batch = records.filter(r => r.dirty).slice(0, 5);
      const sent = Object.fromEntries(batch.map(r => [r.id, r.updatedAt]));
      const changes = batch.map(({ dirty, ...r }) => { if (r.photoUrl) delete r.photo; return r; });
      // Sent as plain text so the browser does not need a preflight request, which Apps Script cannot answer.
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: cfg.get('key'), since: +cfg.get('seq') || 0, changes }) });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'The server refused the request.');
      for (const r of records.filter(x => sent[x.id] === x.updatedAt)) await put({ ...r, dirty: false });
      for (const inc of data.records) {
        const mine = records.find(x => x.id === inc.id);
        if (mine && (mine.updatedAt > inc.updatedAt || (mine.dirty && mine.updatedAt === inc.updatedAt))) continue;
        const keepPhoto = mine && mine.photo && mine.updatedAt === inc.updatedAt ? { photo: mine.photo } : {};
        if (!mine || mine.updatedAt !== inc.updatedAt || mine.photoUrl !== inc.photoUrl) changed = true;
        await put({ ...inc, ...keepPhoto, dirty: false });
      }
      cfg.set('seq', String(data.seq));
      more = data.more || records.some(r => r.dirty);
    }
    cfg.set('lastSync', new Date().toLocaleString());
    if (!pack && !triedPack) { triedPack = true; fetchPack(true); }
    if (!quiet) toast('Synced.');
  } catch (err) {
    syncError = err.message;
    if (!quiet) toast('Sync did not work: ' + (err.message === 'Failed to fetch' ? 'could not reach the sheet.' : err.message));
  }
  syncing = false;
  if (tab !== 'add' && (changed || tab === 'settings')) render(); else syncLabel();   // never redraw a half-filled form
}

// ---------- events ----------
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-tab],[data-act],[data-add],[data-edit],[data-del],[data-pad],#syncbtn');
  if (!t) return;
  if (t.id === 'syncbtn') return sync();
  if (t.dataset.tab) { tab = t.dataset.tab; addType = null; editing = null; if (tab !== 'home') selected = null; render(); window.scrollTo(0, 0); return; }
  if (t.dataset.pad) { selected = t.dataset.pad; return render(); }
  if (t.dataset.add) { tab = 'add'; addType = t.dataset.add; editing = null; selected = null; render(); window.scrollTo(0, 0); return; }
  if (t.dataset.del) {
    const r = records.find(x => x.id === t.dataset.del);
    if (r && confirm('Delete this entry for everyone?')) { await put({ ...r, deleted: true, dirty: true, updatedAt: new Date().toISOString() }); render(); sync(true); }
    return;
  }
  if (t.dataset.edit) { editing = records.find(r => r.id === t.dataset.edit); addType = editing.type; tab = 'add'; render(); window.scrollTo(0, 0);
    $('#form').insertAdjacentHTML('beforeend', '<button class="btn danger" type="button" data-act="delete">Delete this entry</button>'); return; }
  const act = t.dataset.act;
  if (act === 'back') return leaveForm();
  if (act === 'newmove' || act === 'moveto' || act === 'checkpad' || act === 'pointpad') { if (act === 'newmove') selected = null; tab = 'add'; addType = act === 'checkpad' ? 'check' : act === 'pointpad' ? 'point' : 'move'; editing = null; render(); window.scrollTo(0, 0); }
  if (act === 'cancel') { tab = editing ? 'log' : 'home'; addType = null; editing = null; selected = null; render(); }
  if (act === 'delete' && confirm('Delete this entry for everyone?')) {
    const { photo, ...rest } = editing;
    await put({ ...rest, deleted: true, dirty: true, updatedAt: new Date().toISOString() });
    addType = null; editing = null; tab = 'log'; render(); sync(true);
  }
  if (act === 'syncnow') sync();
  if (act === 'csv') download(`grazing-entries-${today()}.csv`, allCsv(), 'text/csv');
  if (act === 'nrcs') download(`nrcs-weekly-log-${today()}.csv`, nrcsCsv(), 'text/csv');
  if (act === 'backup') download(`grazing-backup-${today()}.json`, JSON.stringify(records), 'application/json');
});
// remember whether anything was typed or tapped on the open form, so Back can ask first
const noteTouch = e => { if (e.target.closest('#form') && (e.type === 'input' || e.target.closest('[data-chip],[data-count],[data-species],[data-toe],[data-worm],[data-addmed]'))) touched = true; };
document.addEventListener('input', noteTouch);
document.addEventListener('click', noteTouch);
window.addEventListener('online', () => sync(true));
window.addEventListener('offline', syncLabel);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(true); });

openDb().then(() => {
  render(); sync(true);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}).catch(err => $('#view').innerHTML = `<div class="card">This browser cannot store entries (${esc(err && err.message)}). Private browsing mode blocks storage.</div>`);
