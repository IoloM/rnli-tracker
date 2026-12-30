// Small helpers with no page code, so they can be tested on their own.
export const VISIT_MIN = 30, BUFFER_MIN = 15;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function km(a, b) {
  const r = Math.PI / 180;
  return 12742 * Math.asin(Math.sqrt(Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2));
}
export const miles = k => { const m = k * .621371; return (m < 10 ? m.toFixed(1) : Math.round(m)) + ' miles'; };
export const ukToday = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const niceDate = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'Date to be added';
export const money = n => '£' + Number(n).toLocaleString('en-GB', Number(n) % 1 ? { minimumFractionDigits: 2 } : {});
export const contactIn = s => /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(s) || /(\+|0)([\s().-]*[0-9]){9,}/.test(s);
export const newestFirst = (a, b) => (b.visited_on || '').localeCompare(a.visited_on || '') || (b.created_at || '').localeCompare(a.created_at || '');
export function find(stations, q) {
  const t = fold(q).split(' ').filter(Boolean);
  if (!t.length) return [];
  const score = s => { const n = fold(s.name), all = n + ' ' + fold(`${s.county} ${s.country} ${s.region} ${s.flag?.text || ''}`); return !t.every(x => all.includes(x)) ? 9 : n.startsWith(t[0]) ? 0 : n.includes(t[0]) ? 1 : 2; };
  return stations.map(s => [score(s), s]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map(x => x[1]);
}
// m[i][j] = seconds from i to j. Place 0 is the start. Returns the quickest order of 1..n-1, checking every
// possibility (Held-Karp), which is instant for the 15 stations the planner allows.
export function shortestOrder(m, back = false) {
  const n = m.length - 1; if (n < 1) return [];
  const size = 1 << n, cost = new Float64Array(size * n).fill(Infinity), from = new Int8Array(size * n).fill(-1);
  for (let i = 0; i < n; i++) cost[(1 << i) * n + i] = m[0][i + 1];
  for (let set = 1; set < size; set++) for (let i = 0; i < n; i++) {
    const c = cost[set * n + i]; if (c === Infinity) continue;
    for (let j = 0; j < n; j++) if (!(set >> j & 1)) { const k = (set | 1 << j) * n + j, t = c + m[i + 1][j + 1]; if (t < cost[k]) { cost[k] = t; from[k] = i; } }
  }
  let set = size - 1, end = 0; const total = i => cost[set * n + i] + (back ? m[i + 1][0] : 0);
  for (let i = 1; i < n; i++) if (total(i) < total(end)) end = i;
  const order = []; while (end >= 0) { order.unshift(end + 1); const p = from[set * n + end]; set ^= 1 << end; end = p; }
  return order;
}
// One day's timings. secs = seconds for each drive in order. With no start place the day begins at the first
// station, and one drive more than the stations need means going on to a finish place.
// A stop can have its own minutes and a booked time (at). day.now re-times the rest from "leaving now".
export function dayTimes(day, secs, hasStart) {
  const on = t => new Date(`${day.date}T${t}:00`), begin = on(day.time), rows = []; let t = begin, k = hasStart ? 0 : -1, driving = 0;
  const add = mins => t = new Date(t.getTime() + mins * 60000), go = () => { if (k >= 0) { const d = Math.ceil(secs[k] / 60); driving += d; add(d + BUFFER_MIN); } k++; };
  for (const s of day.stops) {
    if (day.now?.id === s.id) t = on(day.now.t);
    const leave = t; go(); const arrive = t; let wait = 0, late = 0;
    if (s.at) { const gap = Math.round((on(s.at) - t) / 60000); if (gap > 0) add(wait = gap); else late = -gap; }
    add(s.mins || VISIT_MIN); rows.push({ leave, arrive, wait, late, depart: t });
  }
  if (day.stops.length && secs.length > k) go();
  return { begin, rows, finish: t, driving, minutes: Math.round((t - begin) / 60000) };
}
export const span = m => (m >= 60 ? Math.floor(m / 60) + ' h ' : '') + (m % 60 ? m % 60 + ' min' : m >= 60 ? '' : '0 min');
