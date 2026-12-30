// Test copy for this computer only. Nothing here talks to the real database.
export async function demo() {
  const st = (await (await fetch('data/stations.json')).json()).stations, id = n => st.find(s => s.name === n).id;
  const pic = (a, b) => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = a; g.fillRect(0, 0, 800, 600); g.fillStyle = b; g.fillRect(0, 380, 800, 220); g.fillStyle = '#fff'; g.font = '48px sans-serif'; g.fillText('Example photo', 230, 300); return c.toDataURL('image/jpeg'); };
  const V = new Map(); let owner = sessionStorage.demoOwner === '1', S = { raised: 419, raised_on: '2026-09-10', donate_url: 'https://www.gofundme.com/f/raising-money-for-the-rnli-by-visiting-all-stations' };
  const ph = (sid, u) => ({ id: crypto.randomUUID(), station_id: sid, path: sid + '/x.jpg', thumb_path: sid + '/x-small.jpg', width: 800, height: 600, url: u, thumb: u });
  [['Poole', '2026-05-03', 'Example note. The real ones will be yours.', 1], ['Cromer', '2026-04-11', 'A second example, with a photo.', 1], ['Oban', '2025-08-20', '', 0], ['Moelfre', '2025-07-02', 'Example note.', 0], ['Howth', null, '', 0], ['St Helier', '2025-02-14', '', 0], ['Peel', '2024-10-05', '', 0]].forEach(([n, d, note, p]) => V.set(id(n), { station_id: id(n), visited_on: d, note, public_from: '2026-01-01T00:00:00Z', created_at: d || '', photos: p ? [ph(id(n), pic('#4f8fa0', '#17596a'))] : [] }));
  const need = () => { if (!owner) throw new Error('Not allowed'); };
  const T = () => JSON.parse(sessionStorage.demoTrips || '[]'), keepT = a => sessionStorage.demoTrips = JSON.stringify(a);
  return {
    demo: true, trips: async () => { need(); return T(); }, deleteTrip: async i => { need(); keepT(T().filter(t => t.id !== i)); },
    saveTrip: async t => { need(); if (window.failTrip) { window.failTrip--; throw new Error('offline'); } const a = T(), i = a.findIndex(x => x.id === t.id), rev = (t.rev || 0) + 1; if (i >= 0 && a[i].rev !== t.rev) return null; const n = JSON.parse(JSON.stringify({ id: t.id, name: t.name, data: t.data, rev })); i >= 0 ? a[i] = n : a.push(n); keepT(a); return rev; },
    check: async () => owner,
    load: async () => ({ settings: { ...S }, visits: [...V.values()].filter(v => owner || new Date(v.public_from) <= new Date()).map(v => ({ ...v, photos: [...v.photos] })) }),
    signIn: async () => { owner = true; sessionStorage.demoOwner = '1'; }, signUp: async () => { owner = true; }, signOut: async () => { owner = false; delete sessionStorage.demoOwner; },
    saveVisit: async v => { need(); V.set(v.station_id, { photos: [], created_at: new Date().toISOString(), public_from: new Date(Date.now() + 108e5).toISOString(), ...V.get(v.station_id), ...v }); },
    deleteVisit: async v => { need(); V.delete(v.station_id); },
    addPhoto: async (sid, p) => { need(); if (window.failPhoto) { window.failPhoto--; throw new Error('offline'); } V.get(sid).photos.push({ ...ph(sid, URL.createObjectURL(p.full)), width: p.width, height: p.height }); },
    deletePhoto: async p => { need(); const v = V.get(p.station_id); v.photos = v.photos.filter(x => x.id !== p.id); },
    saveSettings: async s => { need(); S = { ...S, ...s }; },
    suggestions: async () => { const r = await fetch('private/suggestions.json'); return r.ok ? r.json() : []; }
  };
}
