// Redraws a photo at a smaller size. Only the picture is copied, so location and camera details are left behind.
async function read(file) {
  const url = URL.createObjectURL(file);
  try { const i = new Image(); i.src = url; await i.decode(); return i; }
  catch { throw new Error(`Could not open "${file.name}". Try a JPEG or take it with the camera button.`); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}
async function draw(img, max, q) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
  if (!blob || blob.type !== 'image/jpeg') throw new Error('This phone could not shrink the photo.');
  return { blob, width: c.width, height: c.height };
}
// Walks the JPEG's header blocks and removes any that can hold personal details (EXIF, XMP, IPTC, comments).
export async function strip(blob) {
  const b = new Uint8Array(await blob.arrayBuffer()), keep = [b.subarray(0, 2)];
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('Not a JPEG');
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Error('Unreadable photo');
    const m = b[i + 1]; if (m === 0xda) { keep.push(b.subarray(i)); break; }
    const len = (b[i + 2] << 8 | b[i + 3]) + 2;
    if (!(m >= 0xe1 && m <= 0xef && m !== 0xe2) && m !== 0xfe) keep.push(b.subarray(i, i + len));
    i += len;
  }
  return new Blob(keep, { type: 'image/jpeg' });
}
export async function shrink(file) {
  const img = await read(file);
  let full = await draw(img, 1600, .82); if (full.blob.size > 2.5e6) full = await draw(img, 1280, .7);
  const small = await draw(img, 480, .75);
  return { full: await strip(full.blob), thumb: await strip(small.blob), width: full.width, height: full.height };
}
