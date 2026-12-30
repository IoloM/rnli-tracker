import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises';
import * as L from '../assets/lib.js';
const { stations, total } = JSON.parse(await readFile(new URL('../data/stations.json', import.meta.url)));
test('238 unique stations, right country split', () => { assert.equal(stations.length, 238); assert.equal(total, 238); const c = {}; stations.forEach(s => c[s.country] = (c[s.country] || 0) + 1); assert.deepEqual(c, { England: 107, Scotland: 46, Wales: 30, Ireland: 36, 'Northern Ireland': 10, 'Isle of Man': 5, 'Channel Islands': 4 }); });
test('timetable adds 15 minutes to every drive and 30 at every station', () => {
  const t = L.timetable('2026-08-21T09:00:00', [3600, 1801, 600], 2); const hm = d => d.toTimeString().slice(0, 5);
  assert.deepEqual(t.rows.map(r => [r.drive, hm(r.arrive), r.depart && hm(r.depart)]), [[60, '10:15', '10:45'], [31, '11:31', '12:01'], [10, '12:26', null]]);
  assert.equal(t.minutes, 60 + 31 + 10 + 3 * 15 + 2 * 30); });
test('order matches brute force', () => { const perms = a => a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; let miss = 0;
  for (let k = 0; k < 60; k++) for (const back of [false, true]) { const p = Array.from({ length: 7 }, () => ({ lat: 50 + rnd() * 5, lng: -4 + rnd() * 5 })), m = p.map(a => p.map(b => L.km(a, b))), c = o => { let q = 0, t = 0; for (const i of o) { t += m[q][i]; q = i; } return t + (back ? m[q][0] : 0); };
    const best = Math.min(...perms([1, 2, 3, 4, 5, 6]).map(c)), got = L.shortestOrder(m, back); assert.deepEqual([...got].sort(), [1, 2, 3, 4, 5, 6]); if (c(got) > best * 1.0001) miss++; } assert.equal(miss, 0); });
test('contact details spotted, boat numbers and dates allowed', () => { for (const x of ['a@b.co.uk', 'call 07700 900123', '+44 1723 000 000']) assert.ok(L.contactIn(x), x); for (const x of ['Shannon 13-60', 'Launched 120 times in 2026', '21/08/2026 at 16:00']) assert.ok(!L.contactIn(x), x); });
test('search and escaping', () => { assert.equal(L.find(stations, 'dun laog')[0].name, 'Dun Laoghaire'); assert.equal(L.find(stations, 'chiswick')[0].name, 'Wandsworth Riverside'); assert.equal(L.esc('<img onerror="x">'), '&lt;img onerror=&quot;x&quot;&gt;'); });
test('UK day', () => assert.equal(L.ukToday(new Date('2026-07-01T23:30:00Z')), '2026-07-02'));
test('15 stations sort quickly', () => { const m = Array.from({ length: 16 }, (_, i) => Array.from({ length: 16 }, (_, j) => Math.abs(i - j) * 60)), t = Date.now(); assert.deepEqual(L.shortestOrder(m), [...Array(15).keys()].map(i => i + 1)); assert.ok(Date.now() - t < 1500); });
