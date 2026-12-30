// Draws the share picture and app icons. MODULES=path/to/node_modules node tools/make-images.mjs
import { createRequire } from 'node:module'; import { readFile } from 'node:fs/promises';
const req = createRequire(process.env.MODULES + '/x.js'), { chromium } = req('playwright'), sharp = req('sharp'), at = f => new URL('../' + f, import.meta.url).pathname.replaceAll('%20', ' ');
const { stations } = JSON.parse(await readFile(at('data/stations.json'), 'utf8')), font = (await readFile(at('vendor/display.woff2'))).toString('base64');
const y = l => Math.log(Math.tan(Math.PI / 4 + l * Math.PI / 360)), ys = stations.map(s => y(s.lat)), xs = stations.map(s => s.lng * Math.PI / 180), k = 560 / (Math.max(...ys) - Math.min(...ys)), w = (Math.max(...xs) - Math.min(...xs)) * k;
const dots = stations.map((s, i) => `<circle cx="${1150 - w + (xs[i] - Math.min(...xs)) * k}" cy="${35 + (Math.max(...ys) - ys[i]) * k}" r="6.5"/>`).join('');
const b = await chromium.launch({ args: ['--mute-audio'] }), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(`<style>@font-face{font-family:D;src:url(data:font/woff2;base64,${font});font-weight:200 800}body{margin:0;background:#0d3b45;color:#fff;font-family:D}svg{position:absolute;inset:0;fill:#ff7a4d}div{position:absolute;left:70px;top:120px;width:640px}h1{font-size:84px;line-height:1;margin:0 0 30px;letter-spacing:-.02em}p{font-size:34px;line-height:1.3;margin:0;color:#d5e6e6;width:520px}</style><svg viewBox="0 0 1200 630">${dots}</svg><div><h1>Visiting every lifeboat station</h1><p>Iolo's personal fundraiser for the RNLI. 238 stations around the UK and Ireland.</p></div>`);
await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: at('assets/share.png') }); await b.close();
for (const n of [180, 512]) await sharp(at('assets/icon.svg'), { density: 600 }).resize(n, n).flatten({ background: '#0d3b45' }).png().toFile(at(`assets/icon-${n}.png`));
