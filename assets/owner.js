// Everything here is only a screen. The database refuses changes from anyone except the owner.
import { $, app, open, shut, toast, refresh, setOwner, station, row } from './app.js';
import { esc, km, miles, ukToday, niceDate, newestFirst, contactIn, find } from './lib.js';
import { shrink } from './photo.js';
const say = (f, t) => { f.querySelector('.err').textContent = t || ''; };
const busy = async (f, fn) => { const b = f.querySelector('[type=submit]'), t = b.textContent; b.disabled = true; say(f); try { await fn(x => b.textContent = x); } catch (e) { say(f, e.message || 'Something went wrong. Nothing was lost, so try again.'); } finally { b.disabled = false; b.textContent = t; } };

export function bar() {
  $('#ownerbar').innerHTML = '<button data-go="add">Add visit</button><button data-go="near">Nearest</button><button data-go="plan">Trips</button><button data-go="visits">Visits</button><button data-go="more">More</button>';
  $('#ownerbar').onclick = e => ({ add, near: nearest, plan: () => location.hash = '#plan', visits: () => location.hash = '#visits', more })[e.target.dataset.go]?.();
}
export function signIn(create = false) {
  const b = open(`<h2>${create ? 'Create the owner account' : 'Owner sign in'}</h2><p>${create ? 'This works once, and only for the owner\'s email address.' : 'Only Iolo can sign in. You do not need an account to look around or donate.'}</p>
  <form><label>Email<input name="email" type="email" autocomplete="username" required></label><label>Password<input name="pw" type="password" autocomplete="${create ? 'new-password' : 'current-password'}" minlength="${create ? 12 : 1}" required></label>${create ? '<p class="small">Use at least 12 characters.</p>' : ''}<p class="err" role="alert"></p><button class="btn" type="submit">${create ? 'Create account' : 'Sign in'}</button></form>`);
  b.querySelector('form').onsubmit = e => { e.preventDefault(); const f = e.target; busy(f, async () => {
    await app.api[create ? 'signUp' : 'signIn'](f.email.value.trim(), f.pw.value);
    if (!await app.api.check()) throw new Error('Signed in, but this is not the owner account.');
    await refresh(); await setOwner(true); shut(); toast('Signed in'); }); };
}
export const locate = () => new Promise((y, n) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => y({ lat: p.coords.latitude, lng: p.coords.longitude }), () => n(new Error('Your location is not available. Allow it in your browser settings, or search instead.')), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }) : n(new Error('This browser cannot find your location.')));
const todo = () => app.stations.filter(s => !app.visits.has(s.id));
const closest = p => todo().map(s => [km(p, s), s]).sort((a, b) => a[0] - b[0]);

async function pick(title, intro, onPick) {
  const b = open(`<h2>${title}</h2><p>${intro}</p><label class="sr" for="pickq">Search stations</label><input id="pickq" type="search" placeholder="Search for a station" autocomplete="off"><p class="small" id="pickmsg">Finding your location…</p><ul class="list" id="picks" data-own></ul>`);
  const show = a => { const u = b.querySelector('#picks'); if (u) u.innerHTML = a.map(([s, t]) => `<li>${row(s, t)}</li>`).join(''); };
  let near = [];
  b.querySelector('#pickq').oninput = e => { const q = e.target.value; show(q.trim() ? find(todo(), q).slice(0, 20).map(s => [s]) : near); };
  b.querySelector('#picks').onclick = e => { const r = e.target.closest('[data-id]'); if (r) onPick(r.dataset.id); };
  const msg = b.querySelector('#pickmsg');
  try { const p = await locate(); near = closest(p).slice(0, 15).map(([d, s]) => [s, `${miles(d)} away in a straight line`]); msg.textContent = 'Nearest first. Your location stays on this phone.'; if (!b.querySelector('#pickq')?.value) show(near); }
  catch (e) { msg.textContent = e.message; }
}
const add = () => pick('Add a visit', 'Choose the station you are at.', editVisit);
const nearest = () => pick('Nearest stations to go', 'These are the closest stations you have not visited.', station);

export function editVisit(id) {
  const s = app.byId.get(id), v = app.visits.get(id), waiting = v?.public_from && new Date(v.public_from) > new Date(); let files = [];
  const b = open(`<h2>${esc(s.name)}</h2><p class="small">${v ? 'Edit this visit' : 'Mark as visited'}</p>
  <form><label>Date<input name="date" type="date" max="${ukToday()}" value="${v ? v.visited_on || '' : ukToday()}"></label>
  <label>Photos<input name="pics" type="file" accept="image/*" multiple></label><div class="pics" id="new"></div>
  ${v?.photos.length ? `<div class="pics" id="old">${v.photos.map(p => `<div><img src="${esc(p.thumb)}" alt="Saved photo"><button type="button" data-del="${p.id}">Remove</button></div>`).join('')}</div>` : ''}
  <label>Short note<textarea name="note" maxlength="1000" placeholder="What was it like?">${esc(v?.note)}</textarea></label>
  <label>Show on the public site<select name="when">${v ? `<option value="keep">${waiting ? 'At the time already set' : 'Already public'}</option>` : ''}${v && !waiting ? '' : '<option value="3">In 3 hours, after I have left</option><option value="0">Straight away</option>'}</select></label>
  <label class="check"><input name="ok" type="checkbox"><span>No crew or volunteer can be identified in the photos or note, or they agreed to be included.</span></label>
  <p class="err" role="alert"></p><button class="btn" type="submit">${v ? 'Save changes' : 'Save visit'}</button></form>
  ${v ? '<div class="acts"><button class="btn danger" id="undo">Undo this visit</button></div>' : ''}`);
  const f = b.querySelector('form');
  const thumbs = () => { b.querySelector('#new').innerHTML = files.map((x, i) => `<div><img src="${x.src}" alt="New photo"><button type="button" data-drop="${i}">Remove</button></div>`).join(''); };
  let reading = Promise.resolve();
  f.pics.onchange = () => { const picked = [...f.pics.files]; f.pics.value = ''; reading = reading.then(async () => { say(f); for (const p of picked) try { const x = await shrink(p); x.src = URL.createObjectURL(x.thumb); files.push(x); thumbs(); } catch (e) { say(f, e.message); } }); };
  b.querySelector('#new').onclick = e => { if (e.target.dataset.drop) { URL.revokeObjectURL(files[e.target.dataset.drop].src); files.splice(e.target.dataset.drop, 1); thumbs(); } };
  b.querySelector('#old')?.addEventListener('click', async e => { const p = v.photos.find(p => p.id === e.target.dataset.del); if (!p || !confirm('Delete this photo for good?')) return; e.target.disabled = true; try { await app.api.deletePhoto(p); e.target.parentElement.remove(); v.photos = v.photos.filter(x => x !== p); refresh(); } catch (x) { say(f, x.message); refresh(); } });
  f.onsubmit = e => { e.preventDefault(); busy(f, async tell => {
    tell('Preparing…'); await reading;
    const note = f.note.value.trim();
    if (contactIn(note)) throw new Error('Take the email address or phone number out of the note.');
    if ((files.length || (note && note !== v?.note)) && !f.ok.checked) throw new Error('Tick the box about crew and volunteers first.');
    tell('Saving…');
    const save = { station_id: id, visited_on: f.date.value || null, note };
    if (f.when.value !== 'keep') save.public_from = new Date(Date.now() + f.when.value * 36e5).toISOString();
    await app.api.saveVisit(save);
    // From here the visit is safe. Each photo leaves the queue once it is stored, so a retry never repeats one.
    const n = files.length;
    try { while (files.length) { tell(`Photo ${n - files.length + 1} of ${n}…`); files[0].position = (v?.photos.at(-1)?.position ?? -1) + n - files.length + 1; await app.api.addPhoto(id, files[0]); files.shift(); } }
    catch (x) { thumbs(); refresh().catch(() => {}); if (f.when.options[0].value !== 'keep') f.when.insertAdjacentHTML('afterbegin', '<option value="keep">At the time already set</option>'); f.when.value = 'keep'; throw new Error(`The visit is saved, but ${files.length} photo${files.length > 1 ? 's are' : ' is'} not. Press save to try again.`); }
    await refresh(); station(id); toast('Saved'); }); };
  b.querySelector('#undo')?.addEventListener('click', async e => {
    if (!confirm(`Undo the visit to ${s.name}? Its note and ${v.photos.length} photo(s) will be deleted for good.`)) return;
    e.target.disabled = true; try { await app.api.deleteVisit(v); await refresh(); shut(); toast('Visit removed'); } catch (x) { say(f, x.message); await refresh(); e.target.disabled = false; } });
}

export async function checklist() {
  const b = open(`<h2>Checklist</h2><p>Tick a station only if you have been there. Dates marked "suggested" come from your emails, calendar and fundraiser posts, so check them first. Leave a date empty if you are not sure.</p>
  <input id="clq" type="search" placeholder="Filter by station, county or country" aria-label="Filter stations"><p class="small" id="cln"></p><form data-own><ul class="list" id="cl"></ul><p class="err" role="alert"></p><button class="btn" type="submit">Save ticked stations</button></form>`);
  const f = b.querySelector('form'), sug = new Map((await app.api.suggestions().catch(() => [])).map(x => [x.station_id, x])), picked = new Map();
  if (!f.isConnected) return;
  const draw = () => {
    const q = b.querySelector('#clq').value, base = q.trim() ? find(todo(), q) : [...todo()].sort((x, y) => sug.has(y.id) - sug.has(x.id) || (sug.get(x.id)?.suggested_on || '9').localeCompare(sug.get(y.id)?.suggested_on || '9') || x.name.localeCompare(y.name));
    b.querySelector('#cl').innerHTML = base.map(s => { const g = sug.get(s.id), on = picked.has(s.id); return `<li class="tick" data-s="${s.id}"><label><input type="checkbox" ${on ? 'checked' : ''}><span>${esc(s.name)}</span></label><input type="date" aria-label="Date visited, ${esc(s.name)}" max="${ukToday()}" value="${on ? picked.get(s.id) : g?.suggested_on || ''}">${g ? `<small>${g.suggested_on ? 'Suggested: ' + niceDate(g.suggested_on) + '. ' : ''}${esc(g.reason)}</small>` : ''}</li>`; }).join('');
    count();
  };
  const count = () => b.querySelector('#cln').textContent = `${app.visits.size} saved, ${picked.size} ticked and not saved yet.`;
  b.querySelector('#clq').oninput = draw;
  b.querySelector('#cl').onchange = e => { const li = e.target.closest('li'), c = li.querySelector('[type=checkbox]'), d = li.querySelector('[type=date]'); c.checked ? picked.set(li.dataset.s, d.value) : picked.delete(li.dataset.s); count(); };
  f.onsubmit = e => { e.preventDefault(); busy(f, async tell => {
    if (!picked.size) throw new Error('Tick at least one station.');
    const past = new Date(Date.now() - 6e4).toISOString(); let i = 0; const n = picked.size;
    try { for (const [id, d] of [...picked]) { tell(`Saving ${++i} of ${n}…`); await app.api.saveVisit({ station_id: id, visited_on: d || null, note: '', public_from: d === ukToday() ? new Date(Date.now() + 108e5).toISOString() : past }); picked.delete(id); } }
    finally { await refresh(); draw(); }
    toast(`${n} station${n > 1 ? 's' : ''} saved`); }); };
  draw();
}

function more() {
  const S = app.settings, b = open(`<h2>More</h2><h3>Fundraising</h3><form id="money"><label>Raised so far (£)<input name="raised" type="number" min="0" step="0.01" inputmode="decimal" value="${+S.raised}" required></label><label>Donation link<input name="url" type="url" value="${esc(S.donate_url)}" required></label><p class="err" role="alert"></p><button class="btn" type="submit">Save fundraising</button></form>
  <h3>Backup</h3><p class="small">Includes your private trip plans, so keep the file to yourself.</p><form id="back"><label class="check"><input name="pics" type="checkbox"><span>Include the photos. This makes a much bigger file.</span></label><p class="err" role="alert"></p><button class="btn plain" type="submit">Download backup</button></form>
  <h3>Account</h3><div class="acts">${location.hash.startsWith('#plan') || location.hash.startsWith('#visits') ? '<button class="btn plain" id="pub">See the public site</button>' : ''}<button class="btn plain" id="out">Sign out</button></div>`);
  b.querySelector('#money').onsubmit = e => { e.preventDefault(); const f = e.target; busy(f, async () => {
    const u = f.url.value.trim(); if (!/^https:\/\/(www\.gofundme\.com|gofund\.me)\//.test(u)) throw new Error('Use a full link that starts with https://www.gofundme.com/');
    await app.api.saveSettings({ raised: +f.raised.value, raised_on: ukToday(), donate_url: u }); await refresh(); shut(); toast('Fundraising updated'); }); };
  b.querySelector('#back').onsubmit = e => { e.preventDefault(); const f = e.target; busy(f, async tell => {
    await refresh(); const trips = await (await import('./admin.js')).allTrips(), withPics = f.pics.checked, visits = [];
    for (const v of [...app.visits.values()].sort(newestFirst)) { const s = app.byId.get(v.station_id), photos = [];
      for (const p of v.photos) { const o = { path: p.path, url: p.url, width: p.width, height: p.height }; if (withPics) { tell('Fetching photos…'); const r = await fetch(p.url); if (!r.ok) throw new Error('A photo could not be fetched, so no backup was made. Try again.'); const bl = await r.blob(); o.data = await new Promise((y, n) => { const x = new FileReader(); x.onload = () => y(x.result); x.onerror = n; x.readAsDataURL(bl); }); } photos.push(o); }
      visits.push({ station_id: v.station_id, station: s.name, country: s.country, visited_on: v.visited_on, note: v.note, public_from: v.public_from, photos }); }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ made: new Date().toISOString(), count: visits.length, total_stations: app.stations.length, fundraising: app.settings, visits, trips }, null, 1)], { type: 'application/json' })); a.download = `lifeboat-visits-${ukToday()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); toast(`Backup of ${visits.length} visits and ${trips.length} trip${trips.length === 1 ? '' : 's'} downloaded`); }); };
  b.querySelector('#pub')?.addEventListener('click', () => { shut(); location.hash = ''; });
  b.querySelector('#out').onclick = async () => { try { await (await import('./admin.js')).leave(); } catch (e) { return toast(e.message); } await app.api.signOut(); await setOwner(false); await refresh(); shut(); toast('Signed out'); };
}
