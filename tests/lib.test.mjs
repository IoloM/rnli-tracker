import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises';
import * as L from '../assets/lib.js';
const { stations, total } = JSON.parse(await readFile(new URL('../data/stations.json', import.meta.url)));
test('238 unique stations, right country split', () => { assert.equal(stations.length, 238); assert.equal(total, 238); const c = {}; stations.forEach(s => c[s.country] = (c[s.country] || 0) + 1); assert.deepEqual(c, { England: 107, Scotland: 46, Wales: 30, Ireland: 36, 'Northern Ireland': 10, 'Isle of Man': 5, 'Channel Islands': 4 }); });
test('timetable adds 15 minutes to every drive and 30 at every station', () => {
  const hm = d => d.toTimeString().slice(0, 5), D = { date: '2026-08-21', time: '09:00', stops: [{ id: 'a' }, { id: 'b' }] }, rows = t => t.rows.map(r => [hm(r.arrive), hm(r.depart)]);
  let t = L.dayTimes(D, [3600, 1801, 600], true); assert.deepEqual(rows(t), [['10:15', '10:45'], ['11:31', '12:01']]); assert.equal(hm(t.finish), '12:26'); assert.equal(t.minutes, 60 + 31 + 10 + 3 * 15 + 2 * 30); assert.equal(t.driving, 101);
  t = L.dayTimes(D, [3600], false); assert.deepEqual(rows(t), [['09:00', '09:30'], ['10:45', '11:15']]); assert.equal(hm(t.finish), '11:15');
  t = L.dayTimes(D, [3600, 600], false); assert.equal(hm(t.finish), '11:40');
  t = L.dayTimes({ ...D, stops: [{ id: 'a', at: '11:00', mins: 60 }, { id: 'b', at: '12:00' }] }, [3600, 1800], true); assert.deepEqual(rows(t), [['10:15', '12:00'], ['12:45', '13:15']]); assert.equal(t.rows[0].wait, 45); assert.equal(t.rows[1].late, 45);
  t = L.dayTimes({ ...D, now: { id: 'b', t: '13:00' } }, [3600, 1800], true); assert.deepEqual(rows(t), [['10:15', '10:45'], ['13:45', '14:15']]); });
test('order matches brute force', () => { const perms = a => a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; let miss = 0;
  for (let k = 0; k < 60; k++) for (const back of [false, true]) { const p = Array.from({ length: 7 }, () => ({ lat: 50 + rnd() * 5, lng: -4 + rnd() * 5 })), m = p.map(a => p.map(b => L.km(a, b))), c = o => { let q = 0, t = 0; for (const i of o) { t += m[q][i]; q = i; } return t + (back ? m[q][0] : 0); };
    const best = Math.min(...perms([1, 2, 3, 4, 5, 6]).map(c)), got = L.shortestOrder(m, back); assert.deepEqual([...got].sort(), [1, 2, 3, 4, 5, 6]); if (c(got) > best * 1.0001) miss++; } assert.equal(miss, 0); });
test('contact details spotted, boat numbers and dates allowed', () => { for (const x of ['a@b.co.uk', 'call 07700 900123', '+44 1723 000 000']) assert.ok(L.contactIn(x), x); for (const x of ['Shannon 13-60', 'Launched 120 times in 2026', '21/08/2026 at 16:00']) assert.ok(!L.contactIn(x), x); });
test('search and escaping', () => { assert.equal(L.find(stations, 'dun laog')[0].name, 'Dun Laoghaire'); assert.equal(L.find(stations, 'chiswick')[0].name, 'Wandsworth Riverside'); assert.equal(L.esc('<img onerror="x">'), '&lt;img onerror=&quot;x&quot;&gt;'); });
test('UK day', () => assert.equal(L.ukToday(new Date('2026-07-01T23:30:00Z')), '2026-07-02'));
test('15 stations sort quickly', () => { const m = Array.from({ length: 16 }, (_, i) => Array.from({ length: 16 }, (_, j) => Math.abs(i - j) * 60)), t = Date.now(); assert.deepEqual(L.shortestOrder(m), [...Array(15).keys()].map(i => i + 1)); assert.ok(Date.now() - t < 1500); });
