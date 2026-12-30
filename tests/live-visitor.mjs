// Checks the REAL database as a visitor who is not signed in. Every write must be refused.
// Safe to run any time: writes are aimed at a made-up station, or change a value to itself.
import { SUPABASE_URL as U, SUPABASE_KEY as K } from '../assets/config.js';
const call = async (method, path, body, extra = {}) => { const r = await fetch(U + path, { method, headers: { apikey: K, 'Content-Type': 'application/json', Prefer: 'return=representation', ...extra }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) }); return { status: r.status, text: await r.text() }; };
let bad = 0;
const t = (name, pass, r) => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, '|', r.status, r.text.slice(0, 160)); };
const refused = r => [400, 401, 403, 422].includes(r.status);
const R = '/rest/v1/';
const reads = await Promise.all(['settings?select=*', 'visits?select=station_id,visited_on,note', 'photos?select=id,station_id,path', 'visits?select=public_from', 'visits?select=created_at', 'photos?select=created_at', 'date_suggestions?select=*', 'owner?select=*', 'trips?select=*', 'trips?select=name'].map(q => call('GET', R + q)));
t('can read the fundraising total', reads[0].status === 200 && JSON.parse(reads[0].text).length === 1, reads[0]);
t('can read public visits', reads[1].status === 200, reads[1]);
t('can read public photos', reads[2].status === 200, reads[2]);
t('no visit still waiting is shown', !/TEST hidden/.test(reads[1].text + reads[2].text), reads[1]);
['when a visit goes public', 'when a visit was added', 'when a photo was added', 'private date suggestions', 'the owner table', 'trip plans', 'trip names'].forEach((n, i) => t('cannot read ' + n, reads[i + 3].status >= 400, reads[i + 3]));
const S = { station_id: '999999', note: 'visitor' }, file = 'photos/999999/x.jpg', jpg = { 'Content-Type': 'image/jpeg' };
const tries = {
  'add a visit': ['POST', R + 'visits', S], 'edit visits': ['PATCH', R + 'visits?station_id=eq.999999', { note: 'hacked' }], 'delete visits': ['DELETE', R + 'visits?station_id=eq.999999'],
  'add a photo record': ['POST', R + 'photos', { station_id: '999999', path: '999999/h.jpg', thumb_path: '999999/hs.jpg', width: 1, height: 1 }], 'edit photo records': ['PATCH', R + 'photos?station_id=eq.999999', { width: 2 }], 'delete photo records': ['DELETE', R + 'photos?station_id=eq.999999'],
  'add settings': ['POST', R + 'settings', { id: 1, raised: 1, donate_url: 'https://gofund.me/x' }], 'change the total': ['PATCH', R + 'settings?id=eq.999', { raised: 439 }], 'delete the settings': ['DELETE', R + 'settings?id=eq.999'],
  'add a trip': ['POST', R + 'trips', { id: '99999999-9999-4999-8999-999999999999', name: 'visitor', data: {} }], 'edit trips': ['PATCH', R + 'trips?name=eq.visitor', { name: 'x' }], 'delete trips': ['DELETE', R + 'trips?name=eq.visitor'],
  'upload a file': ['POST', '/storage/v1/object/' + file, 'x', jpg], 'replace a file': ['PUT', '/storage/v1/object/' + file, 'x', jpg],
  'create an account': ['POST', '/auth/v1/signup', { email: 'visitor-test@example.com', password: 'not-a-real-account-1' }]
};
await Promise.all(Object.entries(tries).map(async ([n, a]) => { const r = await call(...a); t('cannot ' + n, refused(r), r); }));
const del = await call('DELETE', '/storage/v1/object/photos', { prefixes: ['999999/x.jpg'] }); t('cannot delete files', refused(del) || del.text === '[]', del);
const list = await call('POST', '/storage/v1/object/list/photos', { prefix: '' }); t('cannot list files', refused(list) || list.text === '[]', list);
const again = await call('GET', R + 'settings?select=*'); t('total unchanged afterwards', again.text === reads[0].text, again);
const v2 = await call('GET', R + 'visits?select=station_id,visited_on,note'); t('visits unchanged afterwards', v2.text === reads[1].text, v2);
console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
