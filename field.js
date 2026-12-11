// Field checks: pasture, animals, photo points, toe test, soil, reminders, and reference pictures.
// Loaded before app.js; uses its helpers ($, esc, live, put, shrink, and so on) only after it has started.
'use strict';

const FIELD_TYPES = ['check', 'animal', 'point', 'toe', 'soil'];
const DRAFT_KEYS = ['height', 'bare', 'stage', 'sp', 'problems', 'oldpats', 'notes', 'kind', 'bcs', 'rumen', 'dung', 'flags', 'eyes', 'meds', 'facing', 'lat', 'lon', 'toes', 'worms', 'soak', 'feel'];
let draft = {};          // tapped answers on the open form
let pack = null;         // private reference pictures, loaded from the farm sheet or a file
let own = {};            // your own replacement pictures, kept on this phone
let watchId = null, here = null, stream = null;

const SPECIES = {
  Grasses: [['tallfescue', 'Tall fescue', 'Wide, tough leaves with strong ridges on top and rough edges. Grows in thick clumps.'],
    ['finefescue', 'Fine fescue', 'Very thin, needle-like leaves. Often reddish at the base.'],
    ['bentgrass', 'Bentgrass', 'Short, soft leaves in a mat, with an airy reddish-brown seed head.'],
    ['ryegrass', 'Perennial ryegrass', 'Shiny leaf undersides, reddish base, and a flat zig-zag seed spike.'],
    ['bluegrass', 'Kentucky bluegrass', 'Leaf tip shaped like the bow of a boat, two pale lines beside the midrib, and spreads by underground runners.']],
  Legumes: [['whiteclover', 'White clover', 'Creeps along the ground. White flower heads, often a pale V on each leaflet.'],
    ['redclover', 'Red clover', 'Upright and hairy, with pink-purple heads.'],
    ['subclover', 'Subclover', 'Low and hairy, with small white flowers and burrs that bury themselves.'],
    ['vetch', 'Vetch', 'Many small leaflets, curly tendrils, and purple pea flowers.'],
    ['trefoil', 'Birdsfoot trefoil', 'Five leaflets, with two down at the base of the leaf stalk. Yellow pea flowers, and seed pods spread like a bird’s foot.']],
  'Weeds and others': [['tansy', 'Tansy ragwort', 'Ruffled, deeply cut leaves and flat clusters of yellow daisies. Toxic to cattle.', 1],
    ['buttercup', 'Buttercup', 'Glossy five-petal yellow flowers and three-part leaves. Irritating and toxic when fresh.', 1],
    ['blackberry', 'Himalayan blackberry', 'Arching thorny canes, usually five leaflets, pale underneath.'],
    ['dandelion', 'False dandelion', 'Flat hairy rosette with branching, leafless flower stems.'],
    ['daisy', 'English daisy', 'Small low rosette with white or pink-tipped daisies.'],
    ['selfheal', 'Selfheal', 'Low square stems with a dense head of purple flowers.'],
    ['wildcarrot', 'Wild carrot', 'Lacy leaves, hairy stem, flat white flower head. Warning: poison hemlock looks similar but has a smooth stem with purple blotches (last picture).'],
    ['rush', 'Rushes', 'Round, stiff, dark green stems in clumps, in wet spots.']]
};
const AMOUNT = ['', 'a little', 'some', 'a lot'];
const BCS = {
  Cattle: ['Very thin: backbone, hips, and ribs prominent; tailhead sunken', 'Thin: backbone and hips visible, ribs faint', 'Moderate (ideal): hips faint, ribs mostly covered, outline smooth', 'Fat: hips hidden, ribs well covered, tailhead slightly lumpy', 'Obese: fat deposits at hips, tailhead very lumpy'],
  Sheep: ['Very thin: spine sharp, no muscle under short ribs', 'Thin: spine easy to feel, loin slightly hollow', 'Moderate: moderate pressure to feel short ribs, loin rounding', 'Prime to fat: firm pressure to feel short ribs, back round', 'Obese: short ribs cannot be felt, dimple over spine']
};
const DUNG = {
  Cattle: [['Very liquid, like soup', 'Poor rumen function'], ['Runny, under 1 in thick', 'Lush, high-moisture forage'], ['1½–2 in, with rings and a small dimple', 'Ideal'], ['Thick, over 2 in', 'Short on protein or energy, or low-quality fiber'], ['Firm balls', 'Poor-quality forage']],
  Sheep: [['Flat, loose pat or watery', 'Act now: check worms, call the vet'], ['Soft mass, pellets mostly gone', 'Check worms; watch for dirty hind end'], ['Soft, clumped pellets', 'Watch; check feed and worms'], ['Pellets stuck together', 'Usually fine; often lush grass'], ['Firm, separate pellets', 'Normal']]
};
// growth stages: [name, how to tell in the field]
const STAGES = [['Vegetative', 'Leaves only, with no joints to feel'], ['Jointing', 'Pinch up the stem and feel a joint above the ground'], ['Boot', 'Swelling at the top of the stem, head just starting to show'],
  ['Heading or flowering', 'Head is out'], ['Seed set', 'Seeds formed and ripening'], ['Dormant', 'Mostly brown, little new growth']];
const RUMEN = ['Very empty: deep, boxy hollow, more than a hand wide', 'Triangle-shaped hollow, a hand wide behind the last rib', 'Shallow hollow, less than a hand wide', 'No hollow: skin arches out behind the last rib', 'Distended: last rib and spine bones hidden'];
const EYES = [['1', 'Red or dark pink', 'No dewormer'], ['2', 'Pink', 'No dewormer; recheck'], ['3', 'Pale pink', 'Judgment call; ask your vet'], ['4', 'Very pale', 'Deworm'], ['5', 'White', 'Deworm now']];
const FLAGS = ['Limping', 'Eye trouble', 'Rough coat', 'Many flies', 'Coughing', 'Off by itself'];
const SHEEP_CLASS = ['Ewes', 'Rams', 'Nursing lambs', 'Weaned lambs'];
const DIRS = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
const TOE = ['Grass', 'Clover or vetch', 'Weed', 'Bare soil', 'Dead litter'];
// NRCS 2026 inventory: [field, percent good forage, percent legume]
const nrcsFor = name => name.startsWith('6505-2') ? ['6505 Field 2', 58, 18] : name.startsWith('6505-1') ? ['6505 Field 1', 58, 4] : name === '4' ? ['Field 4', 64, 0] :
  name === '3A' ? ['Field 3A', 54, 6] : name.startsWith('3B') ? ['Field 3B', 48, 8] : name.startsWith('3.') ? ['Field 3', 73, 19] : ['6333 Field 2', 70, 11];

// ---------- building blocks ----------
const section = (title, body, key) => {
  const v = (draft.notes || {})[key] || '';
  return `<div class="card"><h2>${title}</h2>${body}<details${v ? ' open' : ''}><summary>+ Note</summary><textarea data-note="${key}" aria-label="Note: ${esc(title)}">${esc(v)}</textarea></details></div>`;
};
const isOn = (key, v, multi) => multi ? (draft[key] || []).includes(v) : String(draft[key] ?? '') === v;
const chips = (key, list, multi) => `<div class="chips">${list.map(v => `<button type="button" class="chip${isOn(key, v, multi) ? ' on' : ''}" data-chip="${key}" data-v="${esc(v)}"${multi ? ' data-multi' : ''}>${esc(v)}</button>`).join('')}</div>`;
const stepper = (group, id) => `<div class="count"><button type="button" data-count="${group}" data-id="${esc(id)}" data-d="-1" aria-label="Fewer">−</button><b>${(draft[group] || {})[id] || 0}</b><button type="button" data-count="${group}" data-id="${esc(id)}" data-d="1" aria-label="More">+</button></div>`;
const counted = (group, id) => (draft[group] || {})[id] ? ' on' : '';
// Pictures that may be shown to everyone (credited under Settings). The rest come from the private picture file.
const OPEN_PICS = ['cbcs1', 'cbcs2', 'cbcs3', 'cbcs4', 'cbcs5', 'cdung1', 'cdung2', 'cdung3', 'cdung4', 'cdung5', 'fam1', 'fam2', 'fam3', 'fam4', 'fam5', 'rumen1', 'rumen2', 'rumen3', 'rumen4', 'rumen5', 'sbcs1', 'sbcs2', 'sbcs3', 'sbcs4', 'sbcs5', 'sdung1', 'sdung2', 'sdung3', 'sdung4', 'sdung5', 'sfeel1', 'sfeel2', 'sfeel3', 'sfeel4', 'sfeel5', 'stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6'];
const pic = name => {
  const src = own[name] || (pack && pack.img[name]) || (OPEN_PICS.includes(name) ? 'img/ref/' + name + '.jpg' : '');
  return src ? `<img class="chart" src="${esc(src)}" alt="">` : '<span class="ph">No picture yet</span>';
};
// A score picture, replaceable with your own photo. "parts" lists the pictures that make up the tile.
const slot = (key, parts) => `<div data-slot="${key}">${own[key] ? pic(key) : parts.map(pic).join('')}</div>`;
const myPhoto = key => `<label class="add">My photo<input type="file" accept="image/*" data-mine="${key}"></label>`;
const scoreTile = (key, s, picture, text, mine) => `<div class="tile${String(draft[key]) === String(s) ? ' on' : ''}" data-tile="${key}"><button type="button" class="plain" data-chip="${key}" data-v="${s}">${picture}<b>${s}</b><small>${text}</small></button>${myPhoto(mine)}</div>`;
const needPack = () => '';

// ---------- forms ----------
const FORMS = {
  check: () => section('Paddock', select('pad', 'Paddock', padOptions([])), 'paddock') +
    section('Grass height (inches)', chips('height', ['< 1', '2', '3', '4', '5', '6', '7', '8', '9', '10+']), 'height') +
    section('Bare ground', `<div class="grid">${[0, 10, 25, 50, 75].map(p => `<button type="button" class="tile${isOn('bare', String(p)) ? ' on' : ''}" data-chip="bare" data-v="${p}">${bareArt(p)}${p}%</button>`).join('')}</div>`, 'bare') +
    section('Growth stage', needPack() + `<div class="grid two">${STAGES.map(([name, tell], i) => `<button type="button" class="tile${isOn('stage', name) ? ' on' : ''}" data-chip="stage" data-v="${name}">${pic('stage' + (i + 1))}<b>${name}</b><small>${tell}</small></button>`).join('')}</div>`, 'stage') +
    section('Species', '<div class="mut">Tap a plant once for a little, twice for some, three times for a lot, and again to clear.</div><div id="species">' + speciesHtml() + '</div>', 'species') +
    section('Problems', chips('problems', ['Mud or trampling', 'Erosion', 'Standing water', 'Tree damage', 'Stream bank damage'], true), 'problems') +
    section('Old manure pats', chips('oldpats', ['Gone', 'Breaking down', 'Still whole']), 'oldpats') +
    `<div class="card">${photoField}${area('note', 'Anything else')}</div>`,

  animal: () => needPack() + `<div id="kindpart">${animalHtml()}</div>`,

  point: () => section('Paddock', select('pad', 'Paddock', padOptions([])), 'paddock') + '<div id="pointpart"></div>',

  toe: () => section('Paddock', select('pad', 'Paddock', padOptions([])), 'paddock') + '<div id="toepart"></div>' +
    `<div class="card">${area('note', 'Note')}</div>`,

  soil: () => section('Paddock', select('pad', 'Paddock', padOptions([])), 'paddock') +
    section('Earthworms in one shovelful', `<div class="count large"><button type="button" data-worm="-1" aria-label="Fewer">−</button><b id="worms">${draft.worms ?? 0}</b><button type="button" data-worm="1" aria-label="More">+</button></div>`, 'worms') +
    section('Pour water: how long to soak in?', chips('soak', ['Under 1 minute', '1–5 minutes', 'Over 5 minutes', 'Still puddled']), 'soak') +
    section('Soil feel', chips('feel', ['Dry', 'Moist', 'Wet']), 'feel') +
    `<div class="card">${photoField}${area('note', 'Note')}</div>`
};

function bareArt(pct) {
  let s = 7, cells = '';
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  [...Array(100).keys()].map(i => [rnd(), i]).sort((a, b) => a[0] - b[0]).slice(0, pct).forEach(([, i]) => cells += `<rect x="${i % 10 * 10}" y="${Math.floor(i / 10) * 10}" width="10" height="10" fill="#a9835a"/>`);
  return `<svg class="sq" viewBox="0 0 100 100"><rect width="100" height="100" fill="#5c8a3d"/>${cells}</svg>`;
}

// ---------- plants ----------
const addedPlants = () => live('plant');
const speciesName = id => (Object.values(SPECIES).flat().find(s => s[0] === id) || [])[1] || (records.find(r => r.id === id) || {}).name || id;
function speciesHtml() {
  const tile = (id, name, picture, toxic, info) => {
    const a = (draft.sp || {})[id] || 0;
    return `<div class="tile${a ? ' on' : ''}"><button type="button" class="plain" data-species="${esc(id)}">${picture}${esc(name)}</button>${toxic ? '<span class="tox">Toxic</span>' : ''}<span class="badge"${a ? '' : ' hidden'}>${AMOUNT[a]}</span>${info ? `<button type="button" class="more" data-info="${id}">More photos</button>` : ''}</div>`;
  };
  const groups = Object.entries(SPECIES).map(([g, list]) => `<h3>${g}</h3><div class="grid">${list.map(([id, name, , toxic]) => tile(id, name, own[id] ? `<img src="${esc(own[id])}" alt="">` : `<img src="img/${id}.jpg" alt="">`, toxic, true)).join('')}${addedPlants().filter(p => p.group === g).map(p => tile(p.id, p.name, p.thumb ? `<img src="${esc(p.thumb)}" alt="">` : '<span class="ph">No photo</span>', p.toxic)).join('')}</div>`).join('');
  return groups + `<h3>Something else</h3><details id="newplant"><summary>+ Add a plant</summary><div class="box"><input type="text" id="np_name" placeholder="Plant name">
    <select id="np_group">${Object.keys(SPECIES).map(g => `<option>${g}</option>`).join('')}</select><label class="check"><input type="checkbox" id="np_tox"> Toxic to animals</label>
    <label for="np_photo">Photo <small>(optional)</small></label><input type="file" id="np_photo" accept="image/*"><button type="button" class="btn" data-addplant>Add to the list</button></div></details>`;
}
function openInfo(id) {
  const [, name, tip] = Object.values(SPECIES).flat().find(s => s[0] === id);
  const views = (PLANT_VIEWS[id] || [id]).concat(id === 'wildcarrot' ? ['hemlock'] : []);
  openSheet(`<div class="head"><b>${name}</b><button type="button" class="chip" data-close>Close</button></div><p>${tip}</p>${own[id] ? `<img src="${esc(own[id])}" alt="">` : ''}
    ${views.map(v => `${v === 'hemlock' ? '<div class="warn">Poison hemlock, for comparison:</div>' : ''}<img src="img/${v}.jpg" alt="">`).join('')}${myPhoto(id)}`);
}
function openSheet(html) { const s = $('#sheet'); s.innerHTML = html; s.hidden = false; s.scrollTop = 0; matchHistory(); }
function closeSheet() {
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  $('#sheet').hidden = true; $('#sheet').innerHTML = '';
  matchHistory();
}

// ---------- animals ----------
function animalHtml() {
  draft.kind = draft.kind || 'Cattle';
  const k = draft.kind, cow = k === 'Cattle';
  const classes = Object.values(AU).map(([n]) => n).filter(n => SHEEP_CLASS.includes(n) !== cow);
  const photo = pack && pack.img[cow ? 'cattle' : 'sheep'];
  return (photo ? `<img class="hero" src="${esc(photo)}" alt="">` : '') +
    section('Who', chips('kind', ['Cattle', 'Sheep']) + select('klass', 'Animal class', [['', 'Mixed or not noted'], ...classes.map(n => [n, n])]) +
      field('tag', 'Animal or group', 'type="text"', '(tag or name)') + numField('weight', 'Weight', '(lb, optional)'), 'who') +
    section('Body condition (1–5)', `<div class="grid${cow ? '' : ' two'}">${BCS[k].map((d, i) => { const s = i + 1, key = (cow ? 'cbcs' : 'sbcs') + s;
      return scoreTile('bcs', s, slot(key, cow ? [key] : [key, 'sfeel' + s]), d, key); }).join('')}</div>`, 'bcs') +
    (cow ? section('Rumen fill: look from behind, left side', `<div class="grid two">${RUMEN.map((d, i) => { const s = i + 1; return scoreTile('rumen', s, slot('rumen' + s, ['rumen' + s]), d, 'rumen' + s); }).join('')}</div>`, 'rumen') : '') +
    section(`Manure: add one for each ${cow ? 'pat' : 'pile'}`, `<div class="grid two">${DUNG[k].map(([look, means], i) => { const s = i + 1, key = (cow ? 'cdung' : 'sdung') + s;
      return `<div class="tile${counted('dung', s)}">${slot(key, [key])}<b>${s}. ${look}</b><small>${means}</small>${stepper('dung', s)}${myPhoto(key)}</div>`; }).join('')}</div><div id="dungavg">${dungText()}</div>`, 'manure') +
    section('Quick flags: how many animals?', `<div class="grid two">${FLAGS.concat(cow ? [] : ['Dirty hind end']).map(f => `<div class="tile flag${counted('flags', f)}"><b>${f}</b>${stepper('flags', f)}</div>`).join('')}</div>` +
      field('flagwho', 'Which animals?', 'type="text"', '(tags or names)'), 'flags') +
    (cow ? '' : section('Eye color (FAMACHA)', `<div class="mut">Pull the lower lid down and hold the official card beside it, in daylight. How many animals got each score?</div>
      <div class="grid two">${EYES.map(([n, c, a]) => `<div class="tile${counted('eyes', n)}">${pic('fam' + n)}<b>${n}. ${c}</b><small>${a}</small>${stepper('eyes', n)}</div>`).join('')}</div><div class="mut">Screen colors are not exact, so score from your card. The pictures are the drawings from the FAMACHA guide card.</div>`, 'famacha')) +
    section('Medicine given today', `<div id="medlist">${medHtml()}</div><input type="text" id="med_name" placeholder="Medicine or product">
      <div class="row"><input type="number" inputmode="decimal" id="med_amt" placeholder="Amount" min="0" step="any"><select id="med_unit">${['mL', 'cc', 'tablets', 'g', 'oz'].map(u => `<option>${u}</option>`).join('')}</select></div>
      <select id="med_route">${['By mouth', 'Under the skin', 'In the muscle', 'Pour-on', 'Other'].map(u => `<option>${u}</option>`).join('')}</select>
      <input type="text" id="med_who" placeholder="Given to (tags or names)"><input type="number" inputmode="numeric" id="med_wd" min="0" step="1" placeholder="Withdrawal days, from the label or vet">
      <button type="button" class="btn" data-addmed>Add this medicine</button>`, 'medicine') +
    `<div class="card">${photoField}${area('note', 'Anything else')}</div>`;
}
const dungAverage = dung => {
  const e = Object.entries(dung || {}).filter(([, v]) => v);
  const n = e.reduce((a, [, v]) => a + v, 0);
  return n ? { avg: (e.reduce((a, [s, v]) => a + s * v, 0) / n).toFixed(1), n } : null;
};
const dungText = () => { const d = dungAverage(draft.dung); return d ? `<p><b>Average score ${d.avg}</b> from ${d.n}.</p>` : ''; };
const medHtml = () => (draft.meds || []).map((m, i) => `<div class="entry"><div><b>${esc(m.name)}</b>, ${esc(m.amt || '?')} ${esc(m.unit)}, ${esc(m.route.toLowerCase())}<div class="mut">${esc(m.who || 'Animals not noted')}${m.clear ? ' · Do not sell or butcher before ' + nice(m.clear) : ''}</div></div><button type="button" data-delmed="${i}">Remove</button></div>`).join('');
function addMed() {
  const v = id => $('#med_' + id).value.trim();
  if (!$('#med_name') || !v('name')) return false;
  const date = $('#form').elements.date.value || today();
  draft.meds = (draft.meds || []).concat({ name: v('name'), amt: v('amt'), unit: v('unit'), route: v('route'), who: v('who'), wd: v('wd'), clear: +v('wd') ? addDay(date, +v('wd')) : '' });
  ['name', 'amt', 'who', 'wd'].forEach(k => $('#med_' + k).value = '');
  $('#medlist').innerHTML = medHtml();
  return true;
}

// ---------- toe test ----------
function drawToe() {
  const t = draft.toes || [], n = t.length, id = $('#form').elements.pad.value;
  const pc = (...k) => n ? Math.round(t.filter(x => k.includes(x)).length / n * 100) + '%' : '–';
  const nrcs = id ? nrcsFor(padName(id)) : null;
  $('#toepart').innerHTML = `<div class="card"><h2>${n < 25 ? `Step ${n + 1} of 25: what is under your toe?` : '25 steps done'}</h2>
    ${n < 25 ? `<div class="grid two">${TOE.map(k => `<button type="button" class="btn" data-toe="${k}">${k}</button>`).join('')}</div>` : ''}<button type="button" class="chip" data-undo>Undo last step</button></div>
    <div class="card"><h2>Result so far</h2><table><tr><th></th><th>Today</th><th>NRCS 2026${nrcs ? ', ' + nrcs[0] : ''}</th></tr>
    <tr><td>Good forage</td><td>${pc('Grass', 'Clover or vetch')}</td><td>${nrcs ? nrcs[1] + '%' : '–'}</td></tr><tr><td>Clover and vetch</td><td>${pc('Clover or vetch')}</td><td>${nrcs ? nrcs[2] + '%' : '–'}</td></tr>
    <tr><td>Weeds</td><td>${pc('Weed')}</td><td>–</td></tr><tr><td>Bare soil</td><td>${pc('Bare soil')}</td><td>–</td></tr></table></div>`;
}

// ---------- photo points ----------
const lastPoint = id => live('point').filter(r => r.pad === id && (!editing || r.id !== editing.id)).pop();
const firstSpot = id => live('point').find(r => r.pad === id && r.lat);
const toPx = (lat, lon) => { const g = pack.geo; return [g.ax[0] * (lon - g.lon0) * g.kx + g.ax[1], g.ay[0] * (lat - g.lat0) * g.ky + g.ay[1]]; };
const toLatLon = ([x, y]) => { const g = pack.geo; return [g.lat0 + (y - g.ay[1]) / g.ay[0] / g.ky, g.lon0 + (x - g.ax[1]) / g.ax[0] / g.kx]; };
function walk(id) {
  const spot = firstSpot(id);
  const target = spot ? [+spot.lat, +spot.lon] : (pack ? toLatLon(PADS[id].c) : null);
  if (!here) return 'Waiting for your location. Allow location if the phone asks.';
  if (!target) return 'No saved spot yet. Your first photo sets it.';
  const north = (target[0] - here[0]) * 364000, east = (target[1] - here[1]) * 364000 * Math.cos(here[0] * Math.PI / 180);
  const feet = Math.hypot(north, east);
  if (feet < 20) return '<b>You are on the spot.</b>';
  const dir = DIRS[(Math.round(Math.atan2(east, north) / (Math.PI / 4)) + 8) % 8].toLowerCase();
  return `<b>About ${feet > 1500 ? (feet / 5280).toFixed(1) + ' miles' : Math.round(feet / 5) * 5 + ' feet'} to the ${dir}.</b>`;
}
function pointMap(id) {
  const p = PADS[id], spot = firstSpot(id);
  const target = spot && pack ? toPx(+spot.lat, +spot.lon) : p.c;
  const you = here && pack ? toPx(...here) : null;
  const w = 150, h = 110, u = w / 100;
  return `<div class="closeup"><svg viewBox="${target[0] - w / 2} ${target[1] - h / 2} ${w} ${h}"><image href="map.jpg" width="${FARM.w}" height="${FARM.h}"/><path d="${p.d}" fill="none" stroke="#fff" stroke-width="${u * .7}"/>
    ${you ? `<path d="M${you} L${target}" stroke="#fff" stroke-width="${u * .6}" stroke-dasharray="${u * 2} ${u * 1.5}"/>` : ''}
    <circle cx="${target[0]}" cy="${target[1]}" r="${u * 3}" fill="#e9b949" stroke="#000" stroke-width="${u * .5}"/>
    ${you ? `<circle cx="${you[0]}" cy="${you[1]}" r="${u * 2.5}" fill="#2b7de9" stroke="#fff" stroke-width="${u * .8}"/>` : ''}</svg></div>
    <p>${walk(id)}</p><div class="mut">Gold: where to stand. Blue: you.</div>`;
}
const ghost = id => { const r = lastPoint(id); return r ? (r.photo || r.thumb || '') : ((pack && pack.img['pt_' + id]) || ''); };
function drawPoint() {
  const id = $('#form').elements.pad.value, box = $('#pointpart');
  if (!PADS[id]) { box.innerHTML = '<div class="card mut">Choose a paddock to see the spot.</div>'; return; }
  const last = lastPoint(id), old = ghost(id);
  box.innerHTML = section('1. Walk to the spot', `<div id="walkmap">${pointMap(id)}</div>`, 'walk') +
    section('2. Face the same way', (last && last.facing ? `<p><b>Last time you faced ${esc(last.facing.toLowerCase())}.</b></p>` : '<div class="mut">Which way are you facing? This is saved for next time.</div>') + chips('facing', DIRS), 'facing') +
    section('3. Take the photo', `<div id="compare">${compareHtml(old)}</div><button type="button" class="btn main" data-cam>${old ? 'Open camera with the last photo as a guide' : 'Open camera'}</button>
      <label for="photo">Or use the phone’s camera or gallery</label><input id="photo" type="file" accept="image/*">`, 'shot');
  watchPhotoInput();
  fadeControl();
}
function compareHtml(old) {
  const now = photoData || (editing && (editing.photo || editing.thumb)) || '';
  if (old && now) return `<div class="photo"><img src="${esc(old)}" alt="Last photo"><img class="new" id="newshot" src="${esc(now)}" alt="New photo"></div><input type="range" id="fade" min="0" max="100" value="50" aria-label="Compare last and new">`;
  if (now) return `<div class="photo"><img src="${esc(now)}" alt="New photo"></div>`;
  if (old) return `<div class="photo"><img src="${esc(old)}" alt="Last photo"></div><div class="mut">Last photo from this paddock.</div>`;
  return '<div class="mut">No photo here yet. This one sets the spot.</div>';
}
function fadeControl() {
  const f = $('#fade'), n = $('#newshot');
  if (f && n) { n.style.opacity = .5; f.oninput = () => n.style.opacity = f.value / 100; }
}
function gotPhoto(data) {   // called for both the phone camera and the in-app camera
  photoData = data;
  if (addType !== 'point') return;
  if (here) { draft.lat = here[0].toFixed(6); draft.lon = here[1].toFixed(6); }
  $('#compare').innerHTML = compareHtml(ghost($('#form').elements.pad.value));
  fadeControl();
}
function watchPhotoInput() {
  const ph = $('#photo');
  if (ph) ph.onchange = async () => { if (ph.files[0]) gotPhoto(await shrink(ph.files[0]).catch(() => { toast('That photo could not be read.'); return null; })); };
}
async function openCamera() {
  const old = ghost($('#form').elements.pad.value);
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1600 }, height: { ideal: 1200 } } }); }
  catch (e) { return toast('The camera could not open. Use the photo button below instead.'); }
  openSheet(`<div class="cam"><video autoplay playsinline muted></video>${old ? `<img src="${esc(old)}" alt="">` : ''}</div>
    ${old ? '<div class="mut">Line the scene up with the faint picture.</div>' : ''}<button type="button" class="btn main" data-snap>Take photo</button><button type="button" class="btn" data-close>Cancel</button>`);
  $('#sheet video').srcObject = stream;
}
function snap() {
  const v = $('#sheet video');
  if (!v.videoWidth) return;
  const k = Math.min(1, 1200 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  closeSheet(); gotPhoto(c.toDataURL('image/jpeg', 0.7));
}
function startLocation() {
  if (watchId !== null || !navigator.geolocation) return;
  watchId = navigator.geolocation.watchPosition(p => {
    here = [p.coords.latitude, p.coords.longitude];
    const box = $('#walkmap'), id = $('#form') && $('#form').elements.pad && $('#form').elements.pad.value;
    if (box && PADS[id]) box.innerHTML = pointMap(id);
  }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
}
function stopLocation() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null; here = null;
}

// ---------- opening and saving a field form ----------
function startForm(type) {
  draft = {};
  if (editing) DRAFT_KEYS.forEach(k => { if (editing[k] !== undefined) draft[k] = JSON.parse(JSON.stringify(editing[k])); });
  if (type === 'animal' && !draft.kind) draft.kind = editing && SHEEP_CLASS.includes(editing.klass) ? 'Sheep' : 'Cattle';
}
function afterForm(type) {
  if (type === 'toe') drawToe();
  if (type === 'point') { drawPoint(); startLocation(); }
}
// Adds the tapped answers to the entry being saved. Returns a message if something is missing.
async function finishRecord(rec) {
  if (rec.type === 'animal') addMed();   // keep a medicine that was typed but not added
  Object.assign(rec, JSON.parse(JSON.stringify(draft)));
  if (['check', 'point', 'toe', 'soil'].includes(rec.type) && !rec.pad) return 'Choose a paddock.';
  if (rec.type === 'point' && !photoData && !(editing && (editing.photo || editing.photoUrl || editing.thumb))) return 'Take a photo first.';
  if (rec.type === 'toe' && !(rec.toes || []).length) return 'Tap at least one step.';
  if (rec.type === 'check') rec.speciesText = Object.entries(rec.sp || {}).filter(([, a]) => a).map(([id, a]) => `${speciesName(id)} (${AMOUNT[a]})`).join(', ');
  if (rec.type === 'animal') rec.dungAvg = (dungAverage(rec.dung) || {}).avg || '';
  if (rec.type === 'soil') rec.worms = rec.worms ?? 0;
  rec.notesText = [rec.note, ...Object.entries(rec.notes || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join('; ');
  if (rec.type === 'point' && photoData) rec.thumb = await thumbnail(photoData);
  return '';
}
// A small copy that travels with the entry, so other phones can see it.
async function thumbnail(data) {
  const blob = await (await fetch(data)).blob();
  for (const size of [420, 320, 240]) { const t = await shrink(blob, size); if (t.length < 38000) return t; }
  return '';
}

function fieldSummary(r) {
  const n = v => v !== undefined && v !== '' && v !== null;
  if (r.type === 'check') return [padName(r.pad), n(r.height) ? `${r.height} in` : '', n(r.bare) ? `${r.bare}% bare` : '', r.speciesText, (r.problems || []).join(', ')].filter(Boolean).join(', ');
  if (r.type === 'animal') return [[r.kind, r.klass, r.tag].filter(Boolean).join(' '), n(r.weight) ? `${r.weight} lb` : '', n(r.bcs) ? `condition ${r.bcs}` : '', r.rumen ? `rumen ${r.rumen}` : '', r.dungAvg ? `manure ${r.dungAvg}` : '',
    Object.entries(r.flags || {}).filter(([, v]) => v).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', '), (r.meds || []).map(m => `gave ${m.name}`).join(', ')].filter(Boolean).join(', ');
  if (r.type === 'point') return `${padName(r.pad)}${r.facing ? ', facing ' + r.facing.toLowerCase() : ''}`;
  if (r.type === 'toe') { const t = r.toes || []; return `${padName(r.pad)}, ${t.length} steps, ${Math.round(t.filter(x => x === 'Grass' || x === 'Clover or vetch').length / (t.length || 1) * 100)}% good forage`; }
  if (r.type === 'soil') return `${padName(r.pad)}, ${r.worms} earthworms${r.soak ? ', soaked in: ' + r.soak.toLowerCase() : ''}${r.feel ? ', ' + r.feel.toLowerCase() : ''}`;
  if (r.type === 'plant') return `${r.name} (${r.group})`;
  if (r.type === 'done') return (REMINDERS.find(x => x[0] === r.what) || [, r.what])[1];
  return '';
}

// ---------- reminders ----------
const REMINDERS = [['photo', 'Photo points', 'First week of March, June, September, and November'], ['toe', 'Toe test', 'Early April'], ['soil', 'Spring soil check', 'Mid-April'],
  ['tansy', 'Walk for tansy ragwort', 'May and June, every two weeks'], ['bcs', 'Body condition', 'Monthly'], ['dung', 'Manure check', 'Weekly while grazing'],
  ['eyes', 'Sheep eye check', 'Every two weeks, May to October']];
const remOn = k => cfg.get('rem.' + k) !== 'off';
function dueList() {
  const t = today(), y = t.slice(0, 4), m = +t.slice(5, 7), d = +t.slice(8), out = [];
  const within = (type, n, test = () => true) => live(type).some(r => r.date <= t && days(r.date, t) < n && test(r));
  const add = (k, text, go) => { if (remOn(k)) out.push({ k, text, go }); };
  if ([3, 6, 9, 11].includes(m) && d <= 14) {
    const left = FARM.pads.filter(p => !live('point').some(r => r.pad === p.id && r.date.startsWith(t.slice(0, 7)))).length;
    if (left) add('photo', `Photo points: ${plural(left, 'paddock')} left`, 'point');
  }
  if (m === 4 && d <= 15 && !live('toe').some(r => r.date >= `${y}-04-01`)) add('toe', 'Toe test', 'toe');
  if (m === 4 && d >= 10 && d <= 25 && !live('soil').some(r => r.date >= `${y}-04-01`)) add('soil', 'Spring soil check', 'soil');
  if ((m === 5 || m === 6) && !within('done', 14, r => r.what === 'tansy')) add('tansy', 'Walk for tansy ragwort', null);
  if (!within('animal', 31, r => r.bcs)) add('bcs', 'Body condition', 'animal');
  const cur = current();
  if (cur && PADS[cur.pad] && !within('animal', 7, r => r.dungAvg)) add('dung', 'Manure check', 'animal');
  if (m >= 5 && m <= 10 && !within('animal', 14, r => Object.values(r.eyes || {}).some(Boolean))) add('eyes', 'Sheep eye check', 'animal');
  return out;
}
const withdrawals = () => live('animal').flatMap(r => (r.meds || []).filter(m => m.clear && m.clear > today()).map(m => ({ ...m, who: m.who || r.tag || r.kind })));
function dueHtml() {
  const due = dueList(), wd = withdrawals();
  if (!due.length && !wd.length) return '';
  return `<div class="card due">${due.length ? '<h2>Due now</h2>' + due.map(x => `<div class="entry"><div>${x.text}</div><button type="button" ${x.go ? `data-add="${x.go}" data-due` : `data-done="${x.k}"`}>${x.go ? 'Record' : 'Done'}</button></div>`).join('') : ''}
    ${wd.length ? '<h2>Do not sell or butcher yet</h2>' + wd.map(m => `<div>${esc(m.who)}: ${esc(m.name)}, until ${nice(m.clear)}</div>`).join('') : ''}</div>`;
}
function calendarFile() {
  const y = +today().slice(0, 4), stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const rule = { photo: [`${y + (today() > `${y}-11-01` ? 1 : 0)}0301`, 'FREQ=YEARLY;BYMONTH=3,6,9,11;BYMONTHDAY=1'], toe: [`${y + 1}0401`, 'FREQ=YEARLY'], soil: [`${y + 1}0415`, 'FREQ=YEARLY'],
    tansy: [`${y + 1}0501`, 'FREQ=WEEKLY;INTERVAL=2;BYMONTH=5,6'], bcs: [`${y + 1}0101`, 'FREQ=MONTHLY;BYMONTHDAY=1'], dung: [`${y + 1}0315`, 'FREQ=WEEKLY;BYMONTH=3,4,5,6,7,8,9,10,11'],
    eyes: [`${y + 1}0501`, 'FREQ=WEEKLY;INTERVAL=2;BYMONTH=5,6,7,8,9,10'] };
  const event = (id, date, title, extra) => ['BEGIN:VEVENT', `UID:${id}@grazing-tracker`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${date}`, `SUMMARY:${title.replace(/[\\;,]/g, '\\$&')}`, ...extra,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Reminder', 'TRIGGER:PT8H', 'END:VALARM', 'END:VEVENT'];
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//grazing-tracker//EN'];
  REMINDERS.filter(([k]) => remOn(k)).forEach(([k, title]) => lines.push(...event(k, rule[k][0], title, ['RRULE:' + rule[k][1]])));
  withdrawals().forEach((m, i) => lines.push(...event('med' + i + m.clear, m.clear.replace(/-/g, ''), `Withdrawal ends: ${m.name} (${m.who})`, [])));
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// ---------- reference pictures ----------
const kvGet = k => idb(db.transaction('kv').objectStore('kv').get(k));
const kvPut = (k, v) => idb(db.transaction('kv', 'readwrite').objectStore('kv').put(v, k));
async function loadPictures() {
  pack = await kvGet('pack') || null;
  own = await kvGet('own') || {};
}
async function usePack(text) {
  const p = JSON.parse(text);
  if (p.kind !== 'fishdog-reference-pictures' || !p.img || !p.geo) throw new Error('not a picture file');
  Object.keys(p.img).forEach(k => { if (!/^data:image\/jpeg;base64,/.test(p.img[k])) delete p.img[k]; });
  await kvPut('pack', p); pack = p;
}
async function fetchPack(quiet) {
  const url = cfg.get('url');
  if (!url || !navigator.onLine) { if (!quiet) toast('Set up sync first, and connect to signal.'); return; }
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: cfg.get('key'), refs: true, since: +cfg.get('seq') || 0 }) });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); }
    catch (e) { throw new Error(`the sheet sent back a page instead of data (code ${res.status}): ${text.replace(/<style[\s\S]*?<\/style>|<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)}`); }
    if (!data.ok) throw new Error(data.error);
    if (!data.refs) { if (!quiet) toast(data.refs === null ? 'The picture file is not in the Google Drive yet.' : 'The sheet script needs updating first.'); return; }
    await usePack(data.refs);
    if (!quiet) toast('Reference pictures are on this phone.');
    if (tab !== 'add') render();
  } catch (e) {
    if (quiet) return;
    toast('Could not get the pictures.');
    const box = $('#packmsg');
    if (box) { box.textContent = 'Could not get the pictures: ' + (e.message || e.name); box.hidden = false; }
  }
}
function settingsExtra() {
  $('#view').insertAdjacentHTML('beforeend', `<div class="card"><h2>Reference pictures</h2><div class="mut">${pack ? `On this phone (${Object.keys(pack.img).length} pictures, ${esc(pack.version)}).` : 'Not on this phone yet.'}</div>
      <button type="button" class="btn" data-getpack>Get them from the farm sheet</button><div id="packmsg" class="warn" hidden></div><label for="packfile">Or load the picture file</label><input id="packfile" type="file" accept=".json,application/json"></div>
    <div class="card"><h2>Reminders</h2><div class="mut">What is due shows on the Map screen. For a buzz on your phone, add the calendar file once.</div>
      ${REMINDERS.map(([k, title, when]) => `<div class="entry"><div><b>${title}</b><div class="mut">${when}</div></div><button type="button" data-rem="${k}">${remOn(k) ? 'On' : 'Off'}</button></div>`).join('')}
      <button type="button" class="btn" data-ics>Add to my phone calendar</button></div>
    <div class="card"><h2>Photo credits</h2><details><summary>Show</summary><p class="mut">${esc(pack ? pack.credit : '')} Score pictures are from charts by Ahmed Abduraman (cattle condition), Overberg Agri and Beef + Lamb New Zealand (sheep condition), the FAMACHA anaemia guide card (eye scores), WormBoss with images credited to Leo Jambre, CSIRO (sheep manure), and unnamed manure and rumen fill charts. Growth stage pictures are from Oregon State University (forages.oregonstate.edu) and AGRI 635 class slides. Seed set photo: Krzysztof Ziarnek, Kenraiz, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>, via Wikimedia Commons. Aerial imagery: Google Earth. Plant photos are cropped, from Wikimedia Commons:</p>
      ${Object.values(PLANT_CREDITS).map(([t, a, l, u]) => `<div class="mut"><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>, ${esc(a)}, ${esc(l)}</div>`).join('')}</details></div>`);
  $('#packfile').addEventListener('change', async e => {
    try { await usePack(await e.target.files[0].text()); toast('Reference pictures loaded.'); render(); }
    catch (err) { toast('That is not the picture file.'); }
  });
}

// ---------- taps and typing ----------
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-chip],[data-count],[data-species],[data-info],[data-close],[data-addplant],[data-addmed],[data-delmed],[data-toe],[data-undo],[data-worm],[data-cam],[data-snap],[data-done],[data-getpack],[data-ics],[data-rem]');
  if (!t) return;
  const d = t.dataset;
  if (d.chip) {
    const k = d.chip;
    if (k === 'kind') {
      if (draft.kind === d.v) return;
      ['bcs', 'rumen', 'dung', 'flags', 'eyes'].forEach(x => delete draft[x]);
      const keep = { tag: $('#form').elements.tag.value, note: $('#form').elements.note.value };
      draft.kind = d.v; $('#kindpart').innerHTML = animalHtml();
      Object.entries(keep).forEach(([n, v]) => $('#form').elements[n].value = v);
      return watchPhotoInput();
    }
    if ('multi' in d) { const a = draft[k] || []; draft[k] = a.includes(d.v) ? a.filter(x => x !== d.v) : a.concat(d.v); }
    else draft[k] = String(draft[k] ?? '') === d.v ? '' : d.v;
    $('#form').querySelectorAll(`[data-chip="${k}"]`).forEach(b => (b.closest('[data-tile]') || b).classList.toggle('on', isOn(k, b.dataset.v, 'multi' in d)));
    return;
  }
  if (d.count) {
    const o = draft[d.count] = draft[d.count] || {};
    o[d.id] = Math.max(0, (o[d.id] || 0) + +d.d);
    t.parentNode.querySelector('b').textContent = o[d.id];
    t.closest('.tile').classList.toggle('on', !!o[d.id]);
    if (d.count === 'dung') $('#dungavg').innerHTML = dungText();
    return;
  }
  if (d.species) {
    draft.sp = draft.sp || {};
    const a = draft.sp[d.species] = ((draft.sp[d.species] || 0) + 1) % 4;
    const tile = t.closest('.tile'), badge = tile.querySelector('.badge');
    tile.classList.toggle('on', !!a); badge.hidden = !a; badge.textContent = AMOUNT[a];
    return;
  }
  if (d.info) return openInfo(d.info);
  if ('close' in d) return closeSheet();
  if ('addplant' in d) {
    const name = $('#np_name').value.trim(), file = $('#np_photo').files[0];
    if (!name) return toast('Type the plant name.');
    const small = file ? await shrink(file).then(thumbnail).catch(() => '') : '';
    const now = new Date().toISOString();
    await put({ id: uid(), type: 'plant', date: today(), time: nowTime(), created: now, updatedAt: now, by: cfg.get('name'), dirty: true,
      name, group: $('#np_group').value, toxic: $('#np_tox').checked, thumb: small });
    $('#species').innerHTML = speciesHtml(); toast('Added for everyone.');
    return;
  }
  if ('addmed' in d) { if (!addMed()) toast('Type the medicine name.'); return; }
  if (d.delmed) { draft.meds.splice(+d.delmed, 1); $('#medlist').innerHTML = medHtml(); return; }
  if (d.toe) { draft.toes = (draft.toes || []).concat(d.toe).slice(0, 25); return drawToe(); }
  if ('undo' in d) { draft.toes = (draft.toes || []).slice(0, -1); return drawToe(); }
  if (d.worm) { draft.worms = Math.max(0, (+draft.worms || 0) + +d.worm); $('#worms').textContent = draft.worms; return; }
  if ('cam' in d) return openCamera();
  if ('snap' in d) return snap();
  if (d.done) {
    const now = new Date().toISOString();
    await put({ id: uid(), type: 'done', what: d.done, date: today(), time: nowTime(), created: now, updatedAt: now, by: cfg.get('name'), dirty: true });
    render(); return sync(true);
  }
  if ('getpack' in d) return fetchPack();
  if ('ics' in d) return download('grazing-reminders.ics', calendarFile(), 'text/calendar');
  if (d.rem) { cfg.set('rem.' + d.rem, remOn(d.rem) ? 'off' : 'on'); t.textContent = remOn(d.rem) ? 'On' : 'Off'; }
});
document.addEventListener('input', e => {
  const k = e.target.dataset.note;
  if (k) (draft.notes = draft.notes || {})[k] = e.target.value;
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.name === 'pad' && t.form && t.form.id === 'form') {
    if (addType === 'point') { delete draft.lat; delete draft.lon; delete draft.facing; photoData = null; drawPoint(); }
    if (addType === 'toe') { draft.toes = []; drawToe(); }
  }
  if (t.dataset.mine && t.files[0]) {
    const key = t.dataset.mine, small = await shrink(t.files[0], 600).catch(() => null);
    if (!small) return toast('That photo could not be read.');
    own[key] = small; await kvPut('own', own);
    document.querySelectorAll(`[data-slot="${key}"]`).forEach(el => el.innerHTML = pic(key));
    if (!$('#sheet').hidden) openInfo(key);
    if ($('#species')) $('#species').innerHTML = speciesHtml();
    toast('Your photo is saved on this phone.');
  }
});
