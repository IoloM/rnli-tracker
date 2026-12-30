// Rebuilds data/stations.json from the RNLI's own open data.
// node tools/build-stations.mjs            download the live list
// node tools/build-stations.mjs file.json  use a saved copy
import { readFile, writeFile } from 'node:fs/promises';
const here = f => new URL('../' + f, import.meta.url);
const SRC = 'https://services1.arcgis.com/evM5NkxAYjTi6XPw/arcgis/rest/services/RNLI_Lifeboat_Station_locations/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson&resultRecordCount=2000';
const raw = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : await (await fetch(SRC)).json();
const notes = JSON.parse(await readFile(here('data/notes.json'), 'utf8'));
let old = []; try { old = JSON.parse(await readFile(here('data/stations.json'), 'utf8')).stations; } catch {}
const COUNTRY = { ENG: 'England', SCT: 'Scotland', WAL: 'Wales', NIR: 'Northern Ireland', IRL: 'Ireland', IOM: 'Isle of Man', CHI: 'Channel Islands' };
const stations = raw.features.map(({ geometry: g, properties: p }) => ({
  id: String(p.FuncLocId), name: p.Station, county: p.County, country: COUNTRY[p.Country], region: p.Region,
  lat: +g.coordinates[1].toFixed(6), lng: +g.coordinates[0].toFixed(6), url: p.URL, boats: p.AllAssets || '',
  ...(notes[p.Station] ? { flag: notes[p.Station] } : {})
})).sort((a, b) => a.name.localeCompare(b.name, 'en'));
const bad = stations.filter(s => !s.id || s.id === 'null' || !s.name || !s.country || !s.region || !(s.lat > 48 && s.lat < 61.5 && s.lng > -11 && s.lng < 2.5));
if (bad.length || new Set(stations.map(s => s.id)).size !== stations.length) throw new Error('Bad station data: ' + JSON.stringify(bad));
const unused = Object.keys(notes).filter(n => !stations.some(s => s.name === n));
if (unused.length) throw new Error('Notes for unknown stations: ' + unused);
const now = new Map(stations.map(s => [s.id, s]));
for (const o of old) { const n = now.get(o.id); if (!n) console.log('REMOVED', o.name); else { if (n.name !== o.name) console.log('RENAMED', o.name, '->', n.name); if (Math.hypot(n.lat - o.lat, n.lng - o.lng) > .002) console.log('MOVED', n.name); } }
if (old.length) for (const s of stations) if (!old.some(o => o.id === s.id)) console.log('NEW', s.name);
await writeFile(here('data/stations.json'), JSON.stringify({
  source: 'RNLI Lifeboat Station Locations, RNLI Open Data', sourceUrl: 'https://data-rnli.opendata.arcgis.com/',
  licenceUrl: 'https://www.arcgis.com/home/item.html?id=7dad2e58254345c08dfde737ec348166',
  attribution: 'Contains Open Data licensed under the GIS Open Data Licence', sourceUpdated: 'December 2026', checked: '2026-12-26', total: stations.length, stations
}));
console.log(stations.length, 'stations,', stations.filter(s => s.flag).length, 'with notes');
