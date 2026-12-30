// The private planning side. Trips are readable only by the owner: the database refuses everyone else.
import { $, app, open, shut, toast } from './app.js';
import { locate, editVisit, checklist } from './owner.js';
import { esc, find, km, miles, shortestOrder, dayTimes, span, ukToday, niceDate, newestFirst, BUFFER_MIN, VISIT_MIN } from './lib.js';
const OSRM = 'https://router.project-osrm.org/', MAX = 15, root = $('#admin');
const tab = sessionStorage.rnliTab ??= crypto.randomUUID(), DRAFT = 'rnli-draft-', ASK = { '': 'Not asked yet', asked: 'Asked, waiting to hear', ok: 'Agreed' };
let trips = null, cur = null, di = 0, map = null, pins = null, filter = 'all', near = [], job = 0;
const go = h => { if (location.hash === h) show(); else location.hash = h; };
const clock = d => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const shortDay = d => new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const st = id => app.byId.get(id), day = () => cur.data.days[di];
const addDays = (d, n) => { const x = new Date(d + 'T12:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const newDay = (start, date) => ({ date: date || null, time: '09:00', start: start || null, end: null, stops: [], legs: {}, note: '' });
const dates = t => t.data.days.map(d => d.date).filter(Boolean).sort();
const stopsOf = t => t.data.days.flatMap(d => d.stops.map(s => s.id));
const over = t => { const d = dates(t); return d.length > 0 && d.at(-1) < ukToday(); };
const planned = skip => { const m = new Map(); for (const t of trips) if (t !== skip && !over(t)) for (const id of stopsOf(t)) if (!app.visits.has(id)) m.set(id, t.name); return m; };

/* ---------- loading and saving ---------- */
function tidy(t) {
  t.data = { note: '', ...t.data }; if (!Array.isArray(t.data.days) || !t.data.days.length) t.data.days = [newDay()];
  for (const d of t.data.days) { for (const [k, v] of Object.entries(newDay())) d[k] ??= v; d.stops = d.stops.filter(s => app.byId.has(s.id)); }
  return t;
}
async function load() {
  if (trips) return;
  const got = (await app.api.trips()).map(tidy);
  for (const k of Object.keys(localStorage).filter(k => k.startsWith(DRAFT))) { // changes that never reached the database
    let d; try { d = tidy(JSON.parse(localStorage[k])); } catch { localStorage.removeItem(k); continue; }
    const i = got.findIndex(t => t.id === d.id); if (i >= 0) got[i] = d; else got.push(d);
    waiting.add(d.id);
  }
  trips = got; if (waiting.size) flush();
}
const waiting = new Set(); let timer, saving = false;
const state = t => { const e = $('#saved'); if (e) e.textContent = t; };
function touch(t = cur) {
  try { localStorage[DRAFT + t.id] = JSON.stringify(t); } catch { /* storage full: the save below still runs */ }
  waiting.add(t.id); state('Saving…'); clearTimeout(timer); timer = setTimeout(flush, 700);
}
async function flush() {
  if (saving) return; saving = true; clearTimeout(timer);
  try {
    while (waiting.size) {
      const id = [...waiting][0], t = trips.find(t => t.id === id); waiting.delete(id); if (!t) { localStorage.removeItem(DRAFT + id); continue; }
      let rev; try { t.data.by = tab; rev = await app.api.saveTrip(t, tab); } catch (e) { waiting.add(id); throw e; }
      if (rev === null) { // changed on another device: keep both rather than lose either
        const mine = { ...t, id: crypto.randomUUID(), rev: 0, name: (t.name.slice(0, 60) + ' (other copy)') }; localStorage.removeItem(DRAFT + id);
        const latest = (await app.api.trips()).map(tidy); trips = [...latest, mine]; if (cur?.id === id) cur = mine; touch(mine);
        toast('This trip was also changed on another device, so both copies were kept.'); if (cur === mine) { history.replaceState(null, '', '#plan/' + mine.id); trip(); } continue;
      }
      t.rev = rev; if (waiting.has(id)) localStorage[DRAFT + id] = JSON.stringify(t); else localStorage.removeItem(DRAFT + id);
    }
    state('Saved');
  } catch (e) { state('Not saved yet. Trying again soon.'); timer = setTimeout(flush, 8000); } finally { saving = false; }
}
addEventListener('online', () => waiting.size && flush());
addEventListener('beforeunload', e => { if (waiting.size || saving) e.preventDefault(); });
export async function leave() { if (waiting.size) await flush(); if (waiting.size) throw new Error('Your last trip changes are not saved yet. Check your connection before signing out.'); trips = cur = null; if (map) { map.remove(); map = null; } root.innerHTML = ''; }
export const allTrips = async () => { await load(); return trips.map(({ id, name, data }) => ({ id, name, data })); };

/* ---------- screens ---------- */
export async function show() {
  const [view, id] = location.hash.slice(1).split('/'), mine = ++job;
  if (map) { map.remove(); map = null; }
  if (!trips) root.innerHTML = '<p class="small">Loading your plans…</p>';
  try { await load(); } catch (e) { if (mine === job) { root.innerHTML = '<p class="flag">Your trips could not be loaded. Check your connection.</p><button class="btn" id="again">Try again</button>'; $('#again').onclick = show; } return; }
  if (mine !== job) return;
  if (view === 'visits') { cur = null; return visits(); }
  const t = id && trips.find(t => t.id === id);
  if (t) { if (cur !== t) { cur = t; const i = t.data.days.findIndex(d => d.date === ukToday()); di = Math.max(0, i); } return trip(); }
  cur = null; list();
}
export function repaint() { if (!trips || root.hidden) return; if (cur) { drawDay(); drawPins(); } else if (location.hash.startsWith('#visits')) visits(); else list(); }

const card = t => {
  const d = dates(t), ids = stopsOf(t), done = ids.filter(i => app.visits.has(i)).length;
  return `<li><a class="trip" href="#plan/${t.id}"><strong>${esc(t.name)}</strong><span>${d.length ? shortDay(d[0]) + (d.at(-1) !== d[0] ? ' to ' + shortDay(d.at(-1)) : '') : 'No date yet'}</span><span>${plural(ids.length, 'station')}, ${plural(t.data.days.length, 'day')}${done ? `, ${done} visited` : ''}</span></a></li>`;
};
function list() {
  const past = trips.filter(over), next = trips.filter(t => !over(t)).sort((a, b) => (dates(a)[0] || '9').localeCompare(dates(b)[0] || '9') || a.name.localeCompare(b.name));
  const P = planned(), togo = app.stations.filter(s => !app.visits.has(s.id)), R = {};
  for (const s of togo) { R[s.region] ??= [0, 0]; R[s.region][0]++; if (P.has(s.id)) R[s.region][1]++; }
  const now = next.flatMap(t => t.data.days.map((d, i) => ({ t, d, i }))).find(x => x.d.date === ukToday() && x.d.stops.length);
  root.innerHTML = `<div class="ahead"><h1>Trips</h1><button class="btn" id="newtrip">New trip</button></div>
  <p class="lede"><strong>${togo.length}</strong> stations to go. <strong>${P.size}</strong> in a trip, <strong>${togo.length - P.size}</strong> not planned yet.</p>
  <div class="acols"><section>${now ? today(now) : ''}${next.length ? `<ul class="trips">${next.map(card).join('')}</ul>` : '<p>No trips yet. Make one, then add stations from the map or by searching.</p>'}
  ${past.length ? `<h2>Past trips</h2><ul class="trips past">${past.sort((a, b) => dates(b)[0].localeCompare(dates(a)[0])).map(card).join('')}</ul>` : ''}</section>
  <section><h2>Left to plan</h2><ul class="left">${Object.keys(R).sort().map(r => `<li><span>${esc(r)}</span><span>${R[r][0] - R[r][1] ? `${R[r][0] - R[r][1]} left${R[r][1] ? `, ${R[r][1]} planned` : ''}` : 'All planned'}</span></li>`).join('')}</ul></section></div>`;
  $('#newtrip').onclick = () => create();
  root.querySelector('[data-visit]')?.addEventListener('click', e => editVisit(e.target.dataset.visit));
}
function today({ t, d, i }) {
  const left = d.stops.filter(s => !app.visits.has(s.id)), s = left[0] && st(left[0].id);
  return `<div class="now"><h2>Today: ${esc(t.name)}</h2>${s ? `<p>Next is <strong>${esc(s.name)}</strong>. ${plural(left.length, 'station')} left today.</p><div class="acts"><a class="btn" target="_blank" rel="noopener" href="${drive(s)}">Directions</a><button class="btn plain" data-visit="${s.id}">Mark as visited</button><a class="btn plain" href="#plan/${t.id}">Open the plan</a></div>` : `<p>Every station planned for today is done.</p><a class="btn plain" href="#plan/${t.id}">Open the plan</a>`}</div>`;
}
const drive = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
function create(first) {
  const b = open(`<h2>New trip</h2><form><label>Name<input name="name" maxlength="80" placeholder="North Wales weekend" required></label><label>First day (optional)<input name="date" type="date"></label><p class="err" role="alert"></p><button class="btn" type="submit">Make trip</button></form>`);
  b.querySelector('form').onsubmit = e => {
    e.preventDefault(); const f = e.target, t = { id: crypto.randomUUID(), name: f.name.value.trim(), rev: 0, data: { note: '', days: [newDay(null, f.date.value)] } };
    if (!t.name) return f.querySelector('.err').textContent = 'Give the trip a name.';
    if (first) t.data.days[0].stops.push({ id: first });
    trips.push(t); touch(t); shut(); go('#plan/' + t.id);
  };
}
export async function addTo(id) { // from a station on the public map
  try { await load(); } catch { return toast('Your trips could not be loaded. Check your connection.'); }
  const T = trips.filter(t => !over(t));
  const b = open(`<h2>Add ${esc(st(id).name)} to a trip</h2><ul class="list">${T.flatMap(t => t.data.days.map((d, i) => `<li><button class="row" data-t="${t.id}" data-d="${i}"><span>${esc(t.name)}<small>Day ${i + 1}${d.date ? ', ' + shortDay(d.date) : ''}, ${plural(d.stops.length, 'station')}</small></span></button></li>`)).join('')}</ul><div class="acts"><button class="btn" id="nt">New trip</button></div>`);
  b.querySelector('#nt').onclick = () => create(id);
  b.querySelector('.list').onclick = e => { const r = e.target.closest('[data-t]'); if (!r) return; const t = trips.find(t => t.id === r.dataset.t); if (put(t, +r.dataset.d, id)) { shut(); toast(`Added to ${t.name}`); } };
}
function put(t, i, id) {
  if (stopsOf(t).includes(id)) return toast(`${st(id).name} is already in this trip.`), false;
  if (t.data.days[i].stops.length >= MAX) return toast(`${MAX} stations is the most for one day.`), false;
  t.data.days[i].stops.push({ id }); touch(t); return true;
}

/* ---------- one trip ---------- */
function trip() {
  di = Math.min(di, cur.data.days.length - 1);
  root.innerHTML = `<p class="back"><a href="#plan">All trips</a><span id="saved" class="small" role="status">${waiting.has(cur.id) ? 'Saving…' : 'Saved'}</span></p>
  <label class="sr" for="tname">Trip name</label><input id="tname" class="tname" maxlength="80" value="${esc(cur.name)}">
  <div class="planner"><div class="pmap"><div id="pmap" role="region" aria-label="Planning map"></div><p class="key"><span><i class="pin"></i>To go</span><span><i class="pin plan"></i>In a trip</span><span><i class="pin yes"></i>Visited</span></p></div>
  <div class="pday"><div class="days" id="days"></div><div id="dayform"></div><div id="stops" aria-live="polite"></div><div id="nearby"></div>
  <label class="tnote">Trip notes<textarea id="tnote" maxlength="4000" placeholder="Where I'm staying, ferry bookings, what to bring">${esc(cur.data.note)}</textarea></label>
  <div class="acts"><button class="btn plain" id="copy">Copy as text</button><button class="btn plain" id="print">Print or save</button><button class="btn danger" id="del">Delete trip</button></div></div></div>`;
  $('#tname').onchange = e => { const v = e.target.value.trim(); if (!v) return e.target.value = cur.name; cur.name = v; touch(); };
  $('#tnote').oninput = e => { cur.data.note = e.target.value; touch(); };
  $('#copy').onclick = async () => { const t = asText(); try { await navigator.clipboard.writeText(t); toast('Plan copied. It includes your start place, so only send it to people you trust.'); } catch { open(`<h2>Copy the plan</h2><textarea rows="14" readonly>${esc(t)}</textarea>`); } };
  $('#print').onclick = () => print();
  $('#del').onclick = async e => {
    if (!confirm(`Delete "${cur.name}" for good? Your visits are not affected.`)) return; const t = cur; e.target.disabled = true;
    try { waiting.delete(t.id); while (saving) await new Promise(r => setTimeout(r, 100)); await app.api.deleteTrip(t.id); waiting.delete(t.id); localStorage.removeItem(DRAFT + t.id); trips = trips.filter(x => x !== t); go('#plan'); toast('Trip deleted'); } catch { e.target.disabled = false; toast('Not deleted. Check your connection and try again.'); }
  };
  drawDays(); drawDay(); drawMap();
}
function drawDays() {
  $('#days').innerHTML = cur.data.days.map((d, i) => `<button data-day="${i}" aria-pressed="${i === di}">Day ${i + 1}${d.date ? `<small>${shortDay(d.date)}</small>` : ''}</button>`).join('') + '<button data-day="new">Add day</button>';
  $('#days').onclick = e => {
    const b = e.target.closest('[data-day]'); if (!b) return;
    if (b.dataset.day === 'new') { const last = cur.data.days.at(-1), s = last.stops.at(-1), end = last.end || (s && { lat: st(s.id).lat, lng: st(s.id).lng, label: st(s.id).name }) || last.start; cur.data.days.push(newDay(end, last.date && addDays(last.date, 1))); di = cur.data.days.length - 1; touch(); }
    else di = +b.dataset.day;
    drawDays(); drawDay(); drawPins(true);
  };
}
function drawForm() {
  const d = day();
  $('#dayform').innerHTML = `<form><div class="two"><label>Date<input name="date" type="date" value="${esc(d.date)}"></label><label>Leave at<input name="time" type="time" value="${esc(d.time)}" required></label></div>
  <div class="two"><label>Start from<input name="start" placeholder="Town, postcode or station" value="${esc(d.start?.label)}"></label><label>Finish at<input name="end" placeholder="Last station" value="${esc(d.end?.label)}"></label></div>
  <div class="minis"><button type="button" class="link" data-f="here">Start from my location</button>${d.start ? '<button type="button" class="link" data-f="back">Finish where I started</button>' : ''}${cur.data.days.length > 1 ? '<button type="button" class="link" data-f="drop">Remove this day</button>' : ''}</div>
  <p class="err" role="alert"></p><label>Add a station<input name="q" type="search" placeholder="Search, or tap one on the map" autocomplete="off"></label><ul class="list" id="hits"></ul></form>`;
  const f = $('#dayform form'), err = t => { const e = f.querySelector('.err'); if (e) e.textContent = t || ''; };
  f.onsubmit = e => { e.preventDefault(); f.querySelector('#hits [data-add]')?.click(); };
  f.date.onchange = () => { d.date = f.date.value || null; delete d.now; touch(); drawDays(); drawStops(); };
  f.time.onchange = () => { if (!f.time.value) return f.time.value = d.time; d.time = f.time.value; delete d.now; touch(); drawStops(); };
  for (const k of ['start', 'end']) f[k].onchange = async () => {
    const q = f[k].value.trim(); err(); if (!q) { d[k] = null; } else try { d[k] = await place(q); } catch (e) { return err(e.message); }
    touch(); if (cur && day() === d) { const found = d[k]?.found; drawDay(); drawPins(); if (found) $('#dayform .err').insertAdjacentHTML('beforebegin', `<p class="small">Found: ${esc(found)}</p>`); }
  };
  f.onclick = async e => {
    const w = e.target.dataset.f; if (!w) return; err();
    if (w === 'back') d.end = { ...d.start };
    if (w === 'here') try { d.start = { ...await locate(), label: 'My location' }; } catch (x) { return err(x.message); }
    if (w === 'drop') { if (d.stops.length && !confirm(`Remove day ${di + 1} and its ${plural(d.stops.length, 'station')}?`)) return; cur.data.days.splice(di, 1); di = Math.max(0, di - 1); drawDays(); }
    touch(); drawDay(); drawPins();
  };
  f.q.oninput = () => { const own = new Set(stopsOf(cur)), P = planned(cur); $('#hits').innerHTML = find(app.stations, f.q.value).filter(s => !own.has(s.id)).slice(0, 7).map(s => addRow(s, P)).join(''); };
  $('#hits').onclick = $('#nearby').onclick = e => { const b = e.target.closest('[data-add]'); if (!b) return; if (put(cur, di, b.dataset.add)) { const typed = !!b.closest('#hits'); drawDay(); drawPins(true); if (typed) $('#dayform [name=q]').focus(); } };
}
const addRow = (s, P, extra) => `<li><button type="button" class="row" data-add="${s.id}"><i class="pin ${app.visits.has(s.id) ? 'yes' : P.has(s.id) ? 'plan' : ''}"></i><span>${esc(s.name)}<small>${extra ? extra + '. ' : ''}${app.visits.has(s.id) ? 'Already visited' : P.has(s.id) ? 'In ' + esc(P.get(s.id)) : esc(s.county)}</small></span><b>Add</b></button></li>`;
async function place(q) {
  const s = app.stations.find(s => s.name.toLowerCase() === q.toLowerCase()); if (s) return { lat: s.lat, lng: s.lng, label: s.name };
  let r; try { r = await ask(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=gb,ie,im,je,gg&q=${encodeURIComponent(q)}`); } catch { throw new Error('The place search is not answering. Try a station name instead.'); }
  if (!r[0]) throw new Error(`"${q}" was not found. Try a town or a full postcode.`);
  return { lat: +r[0].lat, lng: +r[0].lon, label: q, found: r[0].display_name };
}
function drawDay() { drawForm(); drawStops(); }

/* ---------- drives ---------- */
const ask = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok && r.status !== 400) throw new Error('busy'); return r.json(); };
const at = p => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`, key = (a, b) => at(a) + '>' + at(b);
const guess = (a, b) => Math.round(km(a, b) * 1.35 / 55 * 3600); // rough: 35% longer than a straight line, at 34 mph
const points = d => [...(d.start ? [d.start] : []), ...d.stops.map(s => st(s.id)), ...(d.end && d.stops.length ? [d.end] : [])];
const legsOf = d => { const p = points(d); return p.slice(1).map((b, i) => ({ a: p[i], b, k: key(p[i], b), r: d.legs[key(p[i], b)] })); };
async function measure(d) { // [seconds, uses a ferry, metres from the nearest road, no road found]
  const L = legsOf(d), need = L.filter(l => !l.r); if (!need.length) return false;
  const read = j => j.routes[0].legs.map((l, i) => [Math.round(l.duration), l.steps.some(s => s.mode === 'ferry') ? 1 : 0, Math.round(j.waypoints[i + 1].distance)]);
  const url = p => `${OSRM}route/v1/driving/${p.map(at).join(';')}?overview=false&steps=true`;
  const j = await ask(url(points(d))); if (j.code === 'Ok') { read(j).forEach((r, i) => d.legs[L[i].k] = r); }
  else for (const l of need) { await new Promise(r => setTimeout(r, 1100)); const o = await ask(url([l.a, l.b])); d.legs[l.k] = o.code === 'Ok' ? read(o)[0] : [guess(l.a, l.b), 0, 0, 1]; }
  const keep = new Set(legsOf(d).map(l => l.k)); for (const k of Object.keys(d.legs)) if (!keep.has(k)) delete d.legs[k];
  return true;
}
let mt; function remeasure(d, t) {
  clearTimeout(mt); if (legsOf(d).every(l => l.r)) return;
  mt = setTimeout(async () => { try { if (await measure(d)) touch(t); } catch { fails.add(d); } if (cur === t && day() === d) paintStops(); }, 900);
}
const fails = new WeakSet();
function times(d) {
  const L = legsOf(d), secs = L.map(l => l.r ? l.r[0] : guess(l.a, l.b)), now = d.now && d.date === ukToday() ? d.now : null;
  return { L, ...dayTimes({ ...d, date: d.date || ukToday(), now }, secs, !!d.start) };
}

/* ---------- the day's timetable ---------- */
function drawStops() { paintStops(); fails.delete(day()); remeasure(day(), cur); drawNear(); }
function warnings(l) { return !l ? [] : [!l.r && 'Rough guess until the route is checked', l.r?.[3] && 'No road route found, so this is a guess', l.r?.[1] && 'Uses a ferry. Check sailing times', l.r?.[2] > 1500 && `Nearest road is ${miles(l.r[2] / 1000)} from the station`].filter(Boolean); }
function paintStops() {
  const d = day(), box = $('#stops'); if (!box) return;
  if (!d.stops.length) { box.innerHTML = '<p class="empty">No stations on this day yet.</p>'; return; }
  const T = times(d), off = d.start ? 0 : -1, next = d.stops.find(s => !app.visits.has(s.id)), isToday = d.date === ukToday();
  const leg = l => `<li class="leg">${span(Math.ceil((l.r ? l.r[0] : guess(l.a, l.b)) / 60))} drive + ${BUFFER_MIN} min${warnings(l).map(w => `<em>${w}</em>`).join('')}</li>`;
  box.innerHTML = `<p class="sum"><strong>${plural(d.stops.length, 'station')}</strong>, ${clock(T.begin)} to ${clock(T.finish)}. ${span(T.driving)} driving, ${span(T.minutes)} in total.</p>
  ${T.minutes > 720 ? '<p class="flag">This day is over 12 hours. Think about moving some stations to another day.</p>' : ''}
  ${fails.has(d) ? '<p class="flag">The route service did not answer, so some drives are rough guesses. <button class="link" data-act="retry">Try again</button></p>' : ''}
  <ol class="line">${d.start ? `<li class="end"><span>${clock(T.begin)}</span><div>Leave ${esc(d.start.label)}</div></li>` : ''}
  ${d.stops.map((s, i) => { const p = st(s.id), r = T.rows[i], l = T.L[i + off], done = app.visits.has(s.id); return `${l ? leg(l) : ''}<li class="stop ${done ? 'done' : ''}"><span>${clock(r.arrive)}</span><i class="num">${done ? '✓' : i + 1}</i><button class="sbtn" data-stop="${i}"><strong>${esc(p.name)}</strong><small>Leave at ${clock(r.depart)}${s.mins && s.mins !== VISIT_MIN ? `, ${span(s.mins)} there` : ''}${s.at ? `. Booked for ${esc(s.at)}` : ''}</small>${r.late ? `<em>${plural(r.late, 'minute')} late for your booked time</em>` : r.wait ? `<small>${span(r.wait)} spare before your booked time</small>` : ''}${s.ask ? `<small>${s.ask === 'ok' ? 'Visit agreed' : 'Asked, waiting to hear'}</small>` : ''}${p.flag ? `<em>${esc(p.flag.text)}</em>` : ''}${s.note ? `<small class="sn">${esc(s.note)}</small>` : ''}</button>${i ? `<button class="up" data-up="${i}" aria-label="Move ${esc(p.name)} earlier">↑</button>` : ''}
    ${isToday && s === next ? `<div class="acts"><a class="btn" target="_blank" rel="noopener" href="${drive(p)}">Directions</a><button class="btn plain" data-visit="${s.id}">Mark as visited</button>${l ? '<button class="btn plain" data-act="now">Leaving now</button>' : ''}</div>` : ''}</li>`; }).join('')}
  ${d.end ? `${leg(T.L.at(-1))}<li class="end"><span>${clock(T.finish)}</span><div>Finish at ${esc(d.end.label)}</div></li>` : ''}</ol>
  ${d.stops.length > 1 ? '<button class="btn plain" data-act="best">Put in the quickest order</button>' : ''}
  <p class="small">Allows ${VISIT_MIN} minutes at each station and ${BUFFER_MIN} extra on every drive. Drive times come from OpenStreetMap roads without live traffic. Places on this plan are sent to its free route service, without your name.</p>`;
  box.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.stop) return editStop(+x.stop); if (x.visit) return editVisit(x.visit);
    if (x.up) { const i = +x.up;[d.stops[i - 1], d.stops[i]] = [d.stops[i], d.stops[i - 1]]; }
    if (x.act === 'now') { d.now = { id: next.id, t: clock(new Date()) }; toast('The rest of today is timed from now'); }
    if (x.act === 'best') { b.disabled = true; b.textContent = 'Working it out…'; try { await best(d); toast(d.stops.some(s => s.at) ? 'Quickest order set. It ignores booked times, so check those.' : 'Quickest order set'); } catch { b.disabled = false; b.textContent = 'Put in the quickest order'; return toast('The route service did not answer. Try again in a minute.'); } }
    touch(); if (!cur || day() !== d) return; drawStops(); drawPins();
  };
}
async function best(d) {
  const was = d.stops.map(s => s.id).join(), P = [d.start || st(d.stops[0].id), ...d.stops.map(s => st(s.id)), ...(d.end ? [d.end] : [])];
  const j = await ask(`${OSRM}table/v1/driving/${P.map(at).join(';')}?annotations=duration`); if (j.code !== 'Ok') throw new Error('busy');
  const n = d.stops.length, m = j.durations.map((r, a) => r.map((v, b) => v ?? guess(P[a], P[b])));
  if (!d.start) m[0] = m[0].map(() => 0); // no fixed start, so any station can be first
  const M = m.slice(0, n + 1).map(r => [d.end ? r[n + 1] : r[0], ...r.slice(1, n + 1)]);
  if (d.stops.map(s => s.id).join() !== was) throw new Error('changed'); d.stops = shortestOrder(M, !!d.end).map(i => d.stops[i - 1]);
}
function drawNear() {
  const d = day(), last = d.stops.at(-1), from = last ? st(last.id) : d.start, own = new Set(stopsOf(cur)), P = planned(cur); if (!$('#nearby')) return;
  near = from ? app.stations.filter(s => !app.visits.has(s.id) && !own.has(s.id)).map(s => [km(from, s), s]).sort((a, b) => a[0] - b[0]).slice(0, 5) : [];
  $('#nearby').innerHTML = near.length ? `<h3>Closest to ${esc(last ? from.name : from.label)}</h3><ul class="list">${near.map(([k, s]) => addRow(s, P, miles(k))).join('')}</ul><p class="small">Straight-line distances, only stations you have not visited.</p>` : '';
}
function editStop(i) {
  const d = day(), s = d.stops[i], p = st(s.id), done = app.visits.has(s.id);
  const b = open(`<h2>${esc(p.name)}</h2><p class="small">${esc(p.county)}, ${esc(p.country)}${done ? '. Visited' : ''}</p><div class="acts"><a class="btn" target="_blank" rel="noopener" href="${drive(p)}">Directions</a><a class="btn plain" target="_blank" rel="noopener" href="${esc(p.url)}">Station page</a><button class="btn plain" id="mk">${done ? 'Edit visit' : 'Mark as visited'}</button></div>
  <form><div class="two"><label>Minutes there<input name="mins" type="number" min="5" max="600" inputmode="numeric" value="${s.mins || VISIT_MIN}" required></label><label>Booked for (optional)<input name="at" type="time" value="${esc(s.at)}"></label></div>
  <label>Asked the station?<select name="ask">${Object.entries(ASK).map(([k, t]) => `<option value="${k}" ${k === (s.ask || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <label>Private note<textarea name="note" maxlength="1000" placeholder="Parking, who to ask for, tide times">${esc(s.note)}</textarea></label>
  ${cur.data.days.length > 1 ? `<label>Day<select name="day">${cur.data.days.map((x, n) => `<option value="${n}" ${n === di ? 'selected' : ''}>Day ${n + 1}${x.date ? ', ' + shortDay(x.date) : ''}</option>`).join('')}</select></label>` : ''}
  <p class="err" role="alert"></p><button class="btn" type="submit">Save</button></form><div class="acts"><button class="btn danger" id="rm">Remove from trip</button></div>`);
  const f = b.querySelector('form'), end = () => { touch(); shut(); drawStops(); drawPins(); };
  f.onsubmit = e => {
    e.preventDefault(); const to = f.day ? +f.day.value : di; if (to !== di && cur.data.days[to].stops.length >= MAX) return f.querySelector('.err').textContent = `Day ${to + 1} already has ${MAX} stations.`;
    Object.assign(s, { mins: +f.mins.value, at: f.at.value, ask: f.ask.value, note: f.note.value.trim() }); if (to !== di) { d.stops.splice(d.stops.indexOf(s), 1); cur.data.days[to].stops.push(s); } end();
  };
  b.querySelector('#rm').onclick = () => { d.stops.splice(d.stops.indexOf(s), 1); end(); };
  b.querySelector('#mk').onclick = () => editVisit(s.id);
}
function asText() {
  return [cur.name, ...cur.data.days.map((d, i) => { const T = times(d); return [`\nDay ${i + 1}${d.date ? ', ' + niceDate(d.date) : ''}`, d.start && `${clock(T.begin)} Leave ${d.start.label}`, ...d.stops.map((s, n) => `${clock(T.rows[n].arrive)} ${st(s.id).name}, leave ${clock(T.rows[n].depart)}`), d.end && d.stops.length && `${clock(T.finish)} Finish at ${d.end.label}`].filter(Boolean).join('\n'); }), cur.data.note && '\n' + cur.data.note].filter(Boolean).join('\n');
}

/* ---------- planning map ---------- */
function drawMap() {
  const L = window.L; map = L.map('pmap', { minZoom: 4, maxZoom: 17 });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
  pins = L.layerGroup().addTo(map); map.fitBounds(L.latLngBounds(app.stations.map(s => [s.lat, s.lng])), { padding: [8, 8] });
  const size = () => map.getContainer().querySelectorAll('.mk').forEach(e => { e.classList.toggle('near', map.getZoom() >= 8); e.classList.toggle('far', map.getZoom() < 7); }); map.on('zoomend', size); map.sizePins = size; drawPins(true);
}
function drawPins(fit) {
  if (!map || !cur) return; const L = window.L, d = day(), here = new Map(d.stops.map((s, i) => [s.id, i + 1])), own = new Set(stopsOf(cur)), P = planned(cur); pins.clearLayers();
  const line = points(d).map(p => [p.lat, p.lng]); if (line.length > 1) L.polyline(line, { color: '#0d3b45', weight: 3, opacity: .75, dashArray: '2 7', interactive: false }).addTo(pins);
  for (const s of app.stations) {
    const n = here.get(s.id), seen = app.visits.has(s.id), other = own.has(s.id) || P.has(s.id), what = n ? `stop ${n}` : seen ? 'visited' : other ? 'in a trip' : 'to go';
    const m = L.marker([s.lat, s.lng], { title: s.name, alt: `${s.name}, ${what}`, zIndexOffset: n ? 2000 : seen ? 0 : 1000, icon: L.divIcon({ className: 'mk', iconSize: [30, 30], html: n ? `<i class="num">${n}</i>` : `<i class="pin ${seen ? 'yes' : other ? 'plan' : ''}"></i>` }) }).addTo(pins);
    m.bindPopup(() => {
      const e = document.createElement('div'); e.className = 'pop'; e.innerHTML = `<strong>${esc(s.name)}</strong><p>${seen ? 'Visited' : other && !n ? esc(own.has(s.id) ? 'On another day of this trip' : 'In ' + P.get(s.id)) : esc(s.county)}</p><button class="btn">${n ? 'Remove' : 'Add to day ' + (di + 1)}</button>`;
      e.querySelector('button').onclick = () => { if (n) { d.stops = d.stops.filter(x => x.id !== s.id); touch(); } else if (!put(cur, di, s.id)) return; map.closePopup(); drawStops(); drawPins(); }; return e;
    });
  }
  map.sizePins(); if (fit && line.length) map.fitBounds(L.latLngBounds(line).pad(.25), { maxZoom: 10 });
}

/* ---------- visits ---------- */
const tests = { all: ['All', () => true], date: ['No date', v => !v.visited_on], pics: ['No photos', v => !v.photos.length], note: ['No text', v => !v.note], wait: ['Not public yet', v => new Date(v.public_from) > new Date()] };
function visits() {
  const q = $('#vq')?.value || '', V = [...app.visits.values()].sort(newestFirst);
  root.innerHTML = `<div class="ahead"><h1>Visits</h1><button class="btn plain" id="ticks">Tick off older visits</button></div><div class="days" id="vf">${Object.entries(tests).map(([k, [t, f]]) => `<button data-k="${k}" aria-pressed="${k === filter}">${t}<small>${V.filter(f).length}</small></button>`).join('')}</div><label class="sr" for="vq">Search visits</label><input id="vq" type="search" placeholder="Search your visits" value="${esc(q)}"><ul class="vlist" id="vl"></ul>`;
  const draw = () => { const hit = $('#vq').value.trim() ? new Set(find(app.stations, $('#vq').value).map(s => s.id)) : null, L = V.filter(v => tests[filter][1](v) && (!hit || hit.has(v.station_id))); $('#vl').innerHTML = L.map(v => `<li><button data-v="${v.station_id}">${v.photos[0] ? `<img loading="lazy" src="${esc(v.photos[0].thumb)}" alt="">` : '<i></i>'}<span><strong>${esc(st(v.station_id).name)}</strong><small>${niceDate(v.visited_on)}, ${plural(v.photos.length, 'photo')}${v.note ? '' : ', no text'}</small></span></button></li>`).join('') || '<li><p>Nothing here.</p></li>'; };
  $('#vf').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { filter = b.dataset.k; visits(); } };
  $('#vq').oninput = draw; $('#vl').onclick = e => { const b = e.target.closest('[data-v]'); if (b) editVisit(b.dataset.v); }; $('#ticks').onclick = checklist; draw();
}
