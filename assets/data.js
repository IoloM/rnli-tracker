import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
const ok = r => { if (r.error) throw new Error(r.error.message); return r.data; };
const script = src => new Promise((y, n) => { const s = document.createElement('script'); s.src = src; s.onload = y; s.onerror = () => n(new Error('Could not load ' + src)); document.head.append(s); });

export async function connect() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (local && (!SUPABASE_URL || new URLSearchParams(location.search).has('demo'))) return (await import('../tools/demo.js')).demo();
  if (!SUPABASE_URL) throw new Error('This site is not connected yet.');
  await script('vendor/supabase.js');
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY), bucket = db.storage.from('photos');
  const link = p => bucket.getPublicUrl(p).data.publicUrl;
  let owner = false;
  const all = async (table, cols, key) => {
    const out = [];
    for (let i = 0; ; i += 1000) { const d = ok(await db.from(table).select(cols).order(key).range(i, i + 999)); out.push(...d); if (d.length < 1000) return out; }
  };
  const check = async () => { const { data } = await db.auth.getSession(); owner = data.session ? ok(await db.rpc('is_owner')) === true : false; return owner; };
  return {
    demo: false, check,
    async load() {
      const [visits, photos, settings] = await Promise.all([
        all('visits', owner ? 'station_id,visited_on,note,public_from,created_at' : 'station_id,visited_on,note', 'station_id'),
        all('photos', 'id,station_id,path,thumb_path,width,height,position', 'id').then(a => a.sort((x, y) => x.position - y.position)),
        db.from('settings').select('raised,raised_on,donate_url').single().then(ok)]);
      return { settings, visits: visits.map(v => ({ ...v, photos: photos.filter(p => p.station_id === v.station_id).map(p => ({ ...p, url: link(p.path), thumb: link(p.thumb_path) })) })) };
    },
    async signIn(email, password) { ok(await db.auth.signInWithPassword({ email, password })); if (!await check()) { await db.auth.signOut(); throw new Error('That account cannot edit this site.'); } },
    async signUp(email, password) { ok(await db.auth.signUp({ email, password })); return check(); },
    async signOut() { await db.auth.signOut({ scope: 'local' }); owner = false; },
    async saveVisit(v) { ok(await db.from('visits').upsert(v)); },
    async deleteVisit(v) {
      if (!ok(await db.from('visits').delete().eq('station_id', v.station_id).select('station_id')).length) throw new Error('Nothing was removed. Sign in again and retry.');
      if (v.photos.length) await wipe(v.photos);
    },
    async addPhoto(id, p) {
      const base = `${id}/${crypto.randomUUID()}`, path = base + '.jpg', thumb_path = base + '-small.jpg', opt = { contentType: 'image/jpeg', cacheControl: '31536000' };
      try {
        ok(await bucket.upload(path, p.full, opt)); ok(await bucket.upload(thumb_path, p.thumb, opt));
        ok(await db.from('photos').insert({ station_id: id, path, thumb_path, width: p.width, height: p.height, position: p.position ?? 500 }));
      } catch (e) { await bucket.remove([path, thumb_path]); throw e; }
    },
    async deletePhoto(p) { ok(await db.from('photos').delete().eq('id', p.id)); await wipe([p]); },
    async saveSettings(s) { if (!ok(await db.from('settings').update(s).eq('id', 1).select('id')).length) throw new Error('Not saved. Sign in again and retry.'); },
    // Trips are private: only the owner can read them. Returns the new version number, or null if another device changed it first.
    async trips() { return owner ? all('trips', 'id,name,data,rev', 'id') : []; },
    async saveTrip(t, by) {
      const row = { name: t.name, data: t.data }; let rev = t.rev;
      if (!rev) { const r = await db.from('trips').insert({ id: t.id, ...row }).select('rev'); if (!r.error) return r.data[0].rev; if (r.error.code !== '23505') throw new Error(r.error.message); }
      const put = async n => ok(await db.from('trips').update(row).eq('id', t.id).eq('rev', n).select('rev'))[0]?.rev;
      const done = rev && await put(rev); if (done) return done;
      // An earlier save from this same tab may have worked with its answer lost, so check who wrote last.
      const [now] = ok(await db.from('trips').select('rev,by:data->>by').eq('id', t.id)); return now?.by === by ? await put(now.rev) ?? null : null;
    },
    async deleteTrip(id) { ok(await db.from('trips').delete().eq('id', id)); },
    async suggestions() { return ok(await db.from('date_suggestions').select('station_id,suggested_on,reason')); }
  };
  async function wipe(ps) {
    const files = ps.flatMap(p => [p.path, p.thumb_path]);
    if (ok(await bucket.remove(files)).length < files.length) throw new Error('Removed from the site, but a photo file was left in storage.');
  }
}
