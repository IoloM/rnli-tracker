// Route planner. The plan is kept only on this phone and never goes to the public site or its database.
import { app, open, toast } from './app.js';
import { locate } from './owner.js';
import { esc, find, km, miles, shortestOrder, timetable, span, ukToday, BUFFER_MIN, VISIT_MIN } from './lib.js';
const KEY = 'rnli-route', OSRM = 'https://router.project-osrm.org/', MAX = 15;
const blank = () => ({ stops: [], start: null, date: ukToday(), time: '09:00', best: true, back: false });
let P; try { P = { ...blank(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { P = blank(); }
const keep = () => localStorage.setItem(KEY, JSON.stringify(P));
const get = async url => { const c = AbortSignal.timeout(20000), r = await fetch(url, { signal: c }); if (!r.ok) throw new Error('busy'); return r.json(); };
const guess = (a, b) => km(a, b) * 1.35 / 55 * 3600; // rough: 35% longer than a straight line, at 34 mph
const clock = d => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export async function drives(pts) { // seconds between every pair, null where there is no road or ferry
  const d = await get(`${OSRM}table/v1/driving/${pts.map(p => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';')}?annotations=duration`);
  if (d.code !== 'Ok') throw new Error('busy'); return { m: d.durations, off: d.sources.map(s => s.distance) };
}
async function ferries(pts) {
  const d = await get(`${OSRM}route/v1/driving/${pts.map(p => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';')}?overview=false&steps=true`);
  return d.routes[0].legs.map(l => l.steps.some(s => s.mode === 'ferry'));
}
export function route() {
  const b = open(`<h2>Plan a route</h2><p>Allows ${VISIT_MIN} minutes at each station and adds ${BUFFER_MIN} minutes to every drive. Your plan stays on this phone.</p>
  <form data-own><label>Start place<input name="start" placeholder="Town, postcode or station" value="${esc(P.start?.label)}" required></label><button type="button" class="btn plain" id="here">Use my location</button>
  <div class="two"><label>Date<input name="date" type="date" value="${esc(P.date)}" required></label><label>Start time<input name="time" type="time" value="${esc(P.time)}" required></label></div>
  <label>Add stations<input id="rq" type="search" placeholder="Search for a station" autocomplete="off"></label><ul class="list" id="rr"></ul><ol class="list" id="rs"></ol>
  <label class="check"><input type="checkbox" name="best" ${P.best ? 'checked' : ''}><span>Put the stations in the quickest order</span></label>
  <label class="check"><input type="checkbox" name="back" ${P.back ? 'checked' : ''}><span>Finish back at the start</span></label>
  <p class="small">The start place and stations are sent to two free OpenStreetMap services to find the place and work out the drives. Use a town or station if you would rather not send your address.</p>
  <p class="err" role="alert"></p><button class="btn" type="submit">Make timetable</button></form><div id="plan" aria-live="polite"></div>`);
  const f = b.querySelector('form'), err = t => f.querySelector('.err').textContent = t || '', $ = s => b.querySelector(s);
  const list = () => { keep(); $('#rs').innerHTML = P.stops.map((id, i) => `<li><span class="row">${i + 1}. ${esc(app.byId.get(id)?.name)}</span>${i ? `<button type="button" class="btn plain" data-up="${i}" aria-label="Move ${esc(app.byId.get(id)?.name)} up">↑</button>` : ''}<button type="button" class="btn plain" data-out="${i}" aria-label="Remove ${esc(app.byId.get(id)?.name)}">×</button></li>`).join(''); };
  P.stops = P.stops.filter(id => app.byId.has(id)); list();
  $('#rq').oninput = e => { $('#rr').innerHTML = find(app.stations, e.target.value).filter(s => !P.stops.includes(s.id)).slice(0, 8).map(s => `<li><button type="button" class="row" data-id="${s.id}"><i class="pin ${app.visits.has(s.id) ? 'yes' : ''}"></i><span>${esc(s.name)}<small>${app.visits.has(s.id) ? 'Visited' : esc(s.county)}</small></span></button></li>`).join(''); };
  $('#rq').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#rr [data-id]')?.click(); } };
  $('#rr').onclick = e => { const r = e.target.closest('[data-id]'); if (!r) return; if (P.stops.length >= MAX) return err(`${MAX} stations is the most for one route.`); P.stops.push(r.dataset.id); $('#rq').value = ''; $('#rr').innerHTML = ''; list(); $('#rq').focus(); };
  $('#rs').onclick = e => { const { up, out } = e.target.dataset; if (up) { const i = +up;[P.stops[i - 1], P.stops[i]] = [P.stops[i], P.stops[i - 1]]; P.best = f.best.checked = false; } if (out) P.stops.splice(+out, 1); if (up || out) list(); };
  $('#here').onclick = async () => { err(); try { P.start = { ...await locate(), label: 'My location' }; f.start.value = 'My location'; keep(); } catch (e) { err(e.message); } };
  f.onsubmit = async e => {
    e.preventDefault(); err(); const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Working out the drives…'; $('#plan').innerHTML = '';
    try {
      Object.assign(P, { date: f.date.value, time: f.time.value, best: f.best.checked, back: f.back.checked });
      if (!P.stops.length) throw new Error('Add at least one station.');
      const q = f.start.value.trim();
      if (P.start?.label !== q) {
        const s = app.stations.find(s => s.name.toLowerCase() === q.toLowerCase());
        if (s) P.start = { lat: s.lat, lng: s.lng, label: s.name };
        else { let r; try { r = await get(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=gb,ie,im,je,gg&q=${encodeURIComponent(q)}`); } catch { throw new Error('The place search is not answering. Try a station name or use your location.'); } if (!r[0]) throw new Error('That start place was not found.'); P.start = { lat: +r[0].lat, lng: +r[0].lon, label: q, found: r[0].display_name }; }
      }
      const pts = [P.start, ...P.stops.map(id => app.byId.get(id))]; let m, off = pts.map(() => 0), est = pts.map(() => pts.map(() => false));
      try { const d = await drives(pts); m = d.m; off = d.off; } catch { m = pts.map(() => pts.map(() => null)); }
      m = m.map((r, i) => r.map((x, j) => x ?? (est[i][j] = i !== j, guess(pts[i], pts[j]))));
      let o = pts.slice(1).map((_, i) => i + 1); if (P.best) { o = shortestOrder(m, P.back); P.stops = o.map(i => pts[i].id); list(); }
      const path = [0, ...o, ...(P.back ? [0] : [])], legs = path.slice(1).map((to, i) => ({ from: path[i], to, est: est[path[i]][to], sec: m[path[i]][to] }));
      let fer = legs.map(() => false), ferryKnown = true; if (!legs.every(l => l.est)) try { fer = await ferries(path.map(i => pts[i])); } catch { ferryKnown = false; }
      const T = timetable(`${P.date}T${P.time}:00`, legs.map(l => l.sec), o.length), anyEst = legs.some(l => l.est), day = d => d.toDateString() === T.rows[0].leave.toDateString() ? '' : ` (${d.toLocaleDateString('en-GB', { weekday: 'short' })})`;
      const warn = l => [l.est && 'Estimate, not a real route', fer[legs.indexOf(l)] && 'Uses a ferry. Check sailing times', off[l.to] > 1500 && `Nearest road is ${miles(off[l.to] / 1000)} away`].filter(Boolean).map(x => `<br><strong>${x}</strong>`).join('');
      keep();
      $('#plan').innerHTML = `<h3>${new Date(P.date + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>${P.start.found ? `<p class="small">Start found: ${esc(P.start.found)}</p>` : ''}
      <p>Leave ${esc(P.start.label)} at ${clock(T.rows[0].leave)}. Finish at ${clock(T.finish)}${day(T.finish)}. Total ${span(T.minutes)}.</p>
      <table><thead><tr><th>Drive</th><th>Station</th><th>Arrive</th><th>Leave</th></tr></thead><tbody>${T.rows.map((r, i) => `<tr><td>${span(r.drive)}<br><span class="small">+ ${BUFFER_MIN} min</span></td><td>${legs[i].to ? `<a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${pts[legs[i].to].lat},${pts[legs[i].to].lng}">${esc(pts[legs[i].to].name)}</a>` : esc(P.start.label)}${warn(legs[i])}</td><td>${clock(r.arrive)}${day(r.arrive)}</td><td>${r.depart ? clock(r.depart) + day(r.depart) : 'Finish'}</td></tr>`).join('')}</tbody></table>
      ${T.minutes > 720 ? '<p class="flag">This is over 12 hours. Think about splitting it into two days.</p>' : ''}${!ferryKnown ? '<p class="flag">Ferries could not be checked this time.</p>' : ''}
      <p class="small">${legs.every(l => l.est) ? 'All drives here are rough estimates from distance only, because the route service did not answer. Check them in a map app.' : `${anyEst ? 'Drives marked as estimates use distance only. The rest are' : 'Drive times are'} worked out from real roads by OSRM with OpenStreetMap data. They do not include live traffic.`}</p><div class="acts"><button class="btn plain" type="button" id="print">Print or save</button></div>`;
      $('#print').onclick = () => print(); $('#plan').scrollIntoView({ block: 'start' });
    } catch (x) { err(x.message); } finally { btn.disabled = false; btn.textContent = 'Make timetable'; }
  };
}
