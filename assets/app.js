import { connect } from './data.js';
import { esc, find, money, newestFirst, niceDate } from './lib.js';
export const $ = s => document.querySelector(s);
export const app = { stations: [], byId: new Map(), visits: new Map(), settings: null, api: null, owner: false, map: null };
const sheet = $('#sheet'), body = $('#sheet-body'); let marks = new Map(), shown = 12, bankShown = 24, ownerUI, opener, reel = [], at = 0;

export function toast(t) { const e = $('#toast'); e.textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => e.textContent = '', 4500); }
export function open(html) { if (!sheet.open) { opener = document.activeElement; sheet.showModal(); } sheet.className = ''; body.innerHTML = html; sheet.scrollTop = 0; const h = body.querySelector('h2'); if (h) { h.tabIndex = -1; h.focus(); sheet.setAttribute('aria-label', h.textContent); } return body; }
export const shut = () => sheet.close();
export const row = (s, small) => `<button class="row" data-id="${s.id}"><i class="pin ${app.visits.has(s.id) ? 'yes' : ''}"></i><span>${esc(s.name)}<small>${esc(small ?? `${s.county}, ${s.country}`)}</small></span></button>`;

export function station(id) {
  const s = app.byId.get(id), v = app.visits.get(id); if (!s) return;
  open(`<h2>${esc(s.name)}</h2><p class="small">${esc(s.county)}, ${esc(s.country)}${s.boats ? ' · ' + esc(s.boats) + ' lifeboat' + (s.boats.includes(',') ? 's' : '') : ''}</p>
  <p class="status"><i class="pin ${v ? 'yes' : ''}"></i>${v ? (v.visited_on ? 'Visited ' + niceDate(v.visited_on) : 'Visited. Date to be added') : 'Still to go'}</p>
  ${v?.public_from && new Date(v.public_from) > new Date() ? `<p class="flag">Only you can see this visit until ${new Date(v.public_from).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.</p>` : ''}
  ${s.flag ? `<p class="flag">${esc(s.flag.text)} <a href="${esc(s.flag.source)}" target="_blank" rel="noopener">Source</a></p>` : ''}
  ${v?.note ? `<p class="note">${esc(v.note)}</p>` : ''}
  ${v?.photos.length ? `<div class="pics">${v.photos.map((p, i) => thumb(p, `Photo ${i + 1} from the visit to ${s.name}`)).join('')}</div>` : ''}
  <div class="acts">${app.owner ? `<button class="btn" data-edit="${id}">${v ? 'Edit visit' : 'Mark as visited'}</button>${v ? '' : `<button class="btn plain" data-plan="${id}">Add to a trip</button>`}` : ''}<a class="btn plain" href="${esc(s.url)}" target="_blank" rel="noopener">Station page on rnli.org</a></div>`);
}

const thumb = (p, alt) => `<a href="${esc(p.url)}" data-photo="${esc(p.id)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(p.thumb)}" alt="${esc(alt)}"></a>`;
// Every photo on the site, newest visit first.
const allPhotos = region => [...app.visits.values()].sort(newestFirst).filter(v => !region || app.byId.get(v.station_id).region === region).flatMap(v => v.photos);
function view(list, i) {
  reel = list; at = i; const p = list[i], s = app.byId.get(p.station_id), v = app.visits.get(p.station_id);
  open(`<h2>${esc(s.name)}</h2><p class="small">${v?.visited_on ? niceDate(v.visited_on) : 'Date to be added'}${list.length > 1 ? ` · Photo ${i + 1} of ${list.length}` : ''}</p>
  <img class="full" src="${esc(p.url)}" width="${+p.width}" height="${+p.height}" alt="Photo from the visit to ${esc(s.name)}">
  <div class="acts">${list.length > 1 ? '<button class="btn" data-step="-1">Previous</button><button class="btn" data-step="1">Next</button>' : ''}<button class="btn plain" data-id="${s.id}">About this visit</button></div>`);
  sheet.className = 'wide'; if (list[i + 1]) new Image().src = list[i + 1].url;
}
function step(n) { if (reel.length < 2 || !body.querySelector('.full')) return; view(reel, (at + n + reel.length) % reel.length); body.querySelector(`[data-step="${n}"]`).focus({ preventScroll: true }); }
function paintBank() {
  const every = allPhotos(), sel = $('#bank-region'), regions = [...new Set(every.map(p => app.byId.get(p.station_id).region))].sort(), was = regions.includes(sel.value) ? sel.value : '';
  $('#photos').hidden = $('#to-photos').hidden = !every.length;
  sel.innerHTML = `<option value="">All regions (${every.length})</option>` + regions.map(r => `<option value="${esc(r)}">${esc(r)} (${allPhotos(r).length})</option>`).join(''); sel.value = was;
  const list = allPhotos(was);
  $('#bank').innerHTML = list.slice(0, bankShown).map(p => { const s = app.byId.get(p.station_id); return thumb(p, 'Photo from the visit to ' + s.name).replace('</a>', `<span>${esc(s.name)}</span></a>`); }).join('');
  $('#bank-more').hidden = list.length <= bankShown;
}

export async function refresh() {
  const d = await app.api.load();
  app.settings = d.settings; app.visits = new Map(d.visits.filter(v => app.byId.has(v.station_id)).map(v => [v.station_id, v]));
  paint(); if (document.body.classList.contains('admin')) (await import('./admin.js')).repaint();
}
function paint() {
  const n = app.visits.size, S = app.settings;
  $('#n').textContent = n; $('#total').textContent = app.stations.length; $('#bar').max = app.stations.length; $('#bar').value = n;
  $('#raised').textContent = money(S.raised) + ' raised';
  $('#donate').href = S.donate_url; $('#raised-on').textContent = S.raised_on ? `Total updated by hand on ${niceDate(S.raised_on)}` : '';
  const R = {}; for (const s of app.stations) { R[s.region] ??= [0, 0]; R[s.region][1]++; if (app.visits.has(s.id)) R[s.region][0]++; }
  $('#regions').innerHTML = Object.keys(R).sort().map(r => `<li><div><span>${esc(r)}</span><span>${R[r][0]} of ${R[r][1]}</span></div><progress max="${R[r][1]}" value="${R[r][0]}" aria-label="${esc(r)}"></progress></li>`).join('');
  const L = [...app.visits.values()].sort(newestFirst);
  $('#timeline').innerHTML = L.slice(0, shown).map(v => { const s = app.byId.get(v.station_id), p = v.photos[0]; return `<li><button data-id="${s.id}"><span><strong>${esc(s.name)}</strong><small>${niceDate(v.visited_on)}</small>${v.note ? `<span class="n">${esc(v.note)}</span>` : ''}</span>${p ? `<img loading="lazy" src="${esc(p.thumb)}" alt="">` : ''}</button></li>`; }).join('') || '<li><p>The first visits will appear here.</p></li>';
  $('#more').hidden = L.length <= shown; paintBank();
  for (const s of app.stations) { const e = marks.get(s.id), yes = app.visits.has(s.id); e.setIcon(L_icon(yes)); e.setZIndexOffset(yes ? 1000 : 0); e.getElement()?.setAttribute('aria-label', `${s.name}, ${yes ? 'visited' : 'still to go'}`); }
  app.sizePins();
}
const home = () => app.map.fitBounds(window.L.latLngBounds(app.stations.map(s => [s.lat, s.lng])), { padding: [12, 12], animate: false });
const L_icon = yes => window.L.divIcon({ className: 'mk', iconSize: [30, 30], html: `<i class="pin ${yes ? 'yes' : ''}"></i>` });
function drawMap() {
  const L = window.L, m = app.map = L.map('map', { scrollWheelZoom: true, minZoom: 4, maxZoom: 17 });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m);
  home();
  for (const s of app.stations) marks.set(s.id, L.marker([s.lat, s.lng], { icon: L_icon(false), title: s.name, alt: s.name }).on('click', () => station(s.id)).addTo(m));
  const size = () => m.getContainer().querySelectorAll('.mk').forEach(e => { e.classList.toggle('near', m.getZoom() >= 8); e.classList.toggle('far', m.getZoom() < 7); }); m.on('zoomend', size); app.sizePins = size;
}
export async function setOwner(on) {
  app.owner = on; document.body.classList.toggle('owner', on); $('#ownerbar').hidden = !on; $('#owner-link').hidden = on;
  if (on) (ownerUI ??= await import('./owner.js')).bar();
  await screen();
}
// #plan and #visits are the owner's private screens. Everything else is the public page.
async function screen() {
  const want = /^#(plan|visits)(\/|$)/.test(location.hash), on = want && app.owner, was = document.body.classList.contains('admin');
  document.body.classList.toggle('admin', on); $('#admin').hidden = !on;
  document.querySelectorAll('#ownerbar [data-go]').forEach(b => b.toggleAttribute('aria-current', on && location.hash.startsWith('#' + b.dataset.go)));
  if (want && !on && app.api) return (ownerUI ??= await import('./owner.js')).signIn();
  if (on) { if (!was || location.hash !== screen.at) scrollTo(0, 0); screen.at = location.hash; await (await import('./admin.js')).show(); }
  else if (was) { app.map.invalidateSize(); home(); }
}
addEventListener('hashchange', screen);

document.addEventListener('click', async e => {
  const pic = e.target.closest('[data-photo]');
  if (pic) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); const own = allPhotos().find(p => p.id === pic.dataset.photo); if (!own) return;
    const list = pic.closest('#bank') ? allPhotos($('#bank-region').value) : app.visits.get(own.station_id).photos; return view(list, list.findIndex(p => p.id === own.id));
  }
  if (e.target.dataset.step) return step(+e.target.dataset.step);
  const t = e.target.closest('[data-id],[data-edit],[data-plan]'); if (!t || e.composedPath().some(x => x.matches?.('[data-own]'))) return;
  if (t.dataset.plan) return (await import('./admin.js')).addTo(t.dataset.plan);
  if (t.dataset.edit) return (ownerUI ??= await import('./owner.js')).editVisit(t.dataset.edit);
  $('#results').hidden = true; station(t.dataset.id);
  if (t.closest('#results')) { const s = app.byId.get(t.dataset.id); app.map.setView([s.lat, s.lng], 10); }
});
$('#q').addEventListener('input', e => {
  const r = find(app.stations, e.target.value), u = $('#results'); u.hidden = !e.target.value.trim();
  u.innerHTML = r.slice(0, 30).map(s => `<li>${row(s)}</li>`).join('') || '<li class="row">No station matches that.</li>';
});
$('#q').addEventListener('keydown', e => { if (e.key === 'Escape') $('#results').hidden = true; if (e.key === 'Enter') $('#results [data-id]')?.click(); });
document.addEventListener('pointerdown', e => { if (!e.target.closest('.search')) $('#results').hidden = true; });
$('#q').addEventListener('focus', e => { if (e.target.value.trim()) $('#results').hidden = false; });
$('#more').onclick = () => { shown += 24; paint(); };
$('#bank-more').onclick = () => { bankShown += 24; paintBank(); };
$('#bank-region').onchange = () => { bankShown = 24; paintBank(); };
sheet.addEventListener('keydown', e => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); });
let from = null;
sheet.addEventListener('touchstart', e => { from = e.touches.length === 1 && e.target.matches('.full') ? e.touches[0] : null; }, { passive: true });
sheet.addEventListener('touchend', e => { if (!from) return; const t = e.changedTouches[0], x = t.clientX - from.clientX; if (Math.abs(x) > 50 && Math.abs(x) > 2 * Math.abs(t.clientY - from.clientY)) step(x < 0 ? 1 : -1); from = null; });
$('.close').onclick = shut; sheet.addEventListener('click', e => { if (e.target === sheet) { const r = sheet.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) shut(); } });
sheet.addEventListener('close', () => { body.innerHTML = ''; opener?.focus?.({ preventScroll: true }); });
$('#owner-link').onclick = async () => (ownerUI ??= await import('./owner.js')).signIn();

// Not awaited at the top level: owner.js imports this file, so waiting here would stop both from loading.
(async () => {
try {
  const d = await (await fetch('data/stations.json')).json();
  app.stations = d.stations; app.byId = new Map(d.stations.map(s => [s.id, s]));
  $('#credit').innerHTML = `Station list: <a href="${esc(d.sourceUrl)}" target="_blank" rel="noopener">${esc(d.source)}</a>, updated ${esc(d.sourceUpdated)} and checked ${niceDate(d.checked)}. <a href="${esc(d.licenceUrl)}" target="_blank" rel="noopener">${esc(d.attribution)}</a>. Reformatted for this map, with my own notes added to some stations.`;
  drawMap();
  app.api = await connect();
  if (app.api.demo) { const b = $('#banner'); b.hidden = false; b.textContent = 'Private test copy. The visits shown are made-up examples.'; }
  const own = await app.api.check().catch(() => false);
  await refresh(); if (own) await setOwner(true); else await screen();
} catch (e) {
  console.error(e); const b = $('#banner'); b.hidden = false; b.textContent = 'The latest visits could not be loaded. Check your connection and refresh.';
  $('#n').textContent = '–'; $('#raised').parentElement.textContent = 'Help me raise money for the RNLI'; $('#donate').href = 'https://www.gofundme.com/f/raising-money-for-the-rnli-by-visiting-all-stations';
}
})();
