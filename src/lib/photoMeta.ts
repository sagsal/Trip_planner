/**
 * Reads when and where a photo was taken (EXIF GPS + original date) in the browser.
 * Only these few numbers are read; the picture itself is never uploaded.
 * Handles JPEG and iPhone HEIC/HEIF files. Returns null when the photo has no location.
 */

export interface PhotoPoint {
  lat: number;
  lng: number;
  /** Local time the photo was taken, "YYYY-MM-DDTHH:MM:SS" (no time zone, as the camera recorded it) */
  time: string | null;
}

type Reader = (start: number, length: number) => Promise<DataView>;

const fileReader = (file: Blob): Reader => async (start, length) =>
  new DataView(await file.slice(start, start + length).arrayBuffer());

/** Reads one photo's location and time; null if it has no GPS position (or can't be read). */
export async function readPhotoPoint(file: Blob): Promise<PhotoPoint | null> {
  try {
    const read = fileReader(file);
    const head = await read(0, 16);
    if (head.byteLength < 12) return null;
    if (head.getUint16(0) === 0xffd8) return parseTiff(await jpegExif(read, file.size));
    if (str(head, 4, 4) === 'ftyp') return parseTiff(await heifExif(read, file.size));
    return null;
  } catch {
    return null;
  }
}

function str(v: DataView, off: number, len: number) {
  let s = '';
  for (let i = 0; i < len && off + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(off + i));
  return s;
}

/* ------------------------------- JPEG ------------------------------- */

async function jpegExif(read: Reader, size: number): Promise<DataView | null> {
  let pos = 2;
  while (pos + 4 <= size && pos < 1_000_000) {
    const m = await read(pos, 4);
    if (m.getUint8(0) !== 0xff) return null;
    const marker = m.getUint8(1);
    if (marker === 0xda || marker === 0xd9) return null; // image data starts: no EXIF before it
    const len = m.getUint16(2);
    if (marker === 0xe1) {
      const seg = await read(pos + 4, len - 2);
      if (str(seg, 0, 6) === 'Exif\0\0') return new DataView(seg.buffer, seg.byteOffset + 6, seg.byteLength - 6);
    }
    pos += 2 + len;
  }
  return null;
}

/* ------------------------------- HEIC ------------------------------- */

interface Box { type: string; start: number; size: number; header: number }

async function boxesIn(read: Reader, start: number, end: number): Promise<Box[]> {
  const out: Box[] = [];
  let pos = start;
  while (pos + 8 <= end && out.length < 200) {
    const h = await read(pos, 16);
    let size = h.getUint32(0);
    const type = str(h, 4, 4);
    let header = 8;
    if (size === 1) { size = h.getUint32(8) * 2 ** 32 + h.getUint32(12); header = 16; }
    else if (size === 0) size = end - pos;
    if (size < header) break;
    out.push({ type, start: pos, size, header });
    pos += size;
  }
  return out;
}

async function heifExif(read: Reader, fileSize: number): Promise<DataView | null> {
  const top = await boxesIn(read, 0, fileSize);
  const meta = top.find((b) => b.type === 'meta');
  if (!meta || meta.size > 4_000_000) return null;
  const mv = await read(meta.start, meta.size);
  const metaBoxes = await boxesIn(async (s, l) => new DataView(mv.buffer, mv.byteOffset + s, Math.min(l, mv.byteLength - s)), meta.header + 4, meta.size);

  // iinf: find the item whose type is "Exif"
  const iinf = metaBoxes.find((b) => b.type === 'iinf');
  const iloc = metaBoxes.find((b) => b.type === 'iloc');
  if (!iinf || !iloc) return null;
  let p = iinf.start + iinf.header;
  const iinfVersion = mv.getUint8(p);
  p += 4;
  const count = iinfVersion === 0 ? mv.getUint16(p) : mv.getUint32(p);
  p += iinfVersion === 0 ? 2 : 4;
  let exifId = -1;
  for (let i = 0; i < count && p + 8 <= iinf.start + iinf.size; i++) {
    const size = mv.getUint32(p);
    if (str(mv, p + 4, 4) === 'infe') {
      const v = mv.getUint8(p + 8);
      if (v >= 2) {
        const id = v === 2 ? mv.getUint16(p + 12) : mv.getUint32(p + 12);
        const typeAt = p + 12 + (v === 2 ? 2 : 4) + 2;
        if (str(mv, typeAt, 4) === 'Exif') { exifId = id; break; }
      }
    }
    if (size < 8) break;
    p += size;
  }
  if (exifId < 0) return null;

  // iloc: where that item's bytes are in the file
  p = iloc.start + iloc.header;
  const ilocVersion = mv.getUint8(p);
  p += 4;
  const a = mv.getUint8(p), b = mv.getUint8(p + 1);
  const offSize = a >> 4, lenSize = a & 15, baseSize = b >> 4, idxSize = ilocVersion >= 1 ? b & 15 : 0;
  p += 2;
  const n = ilocVersion < 2 ? mv.getUint16(p) : mv.getUint32(p);
  p += ilocVersion < 2 ? 2 : 4;
  const num = (size: number) => {
    let v = 0;
    for (let i = 0; i < size; i++) v = v * 256 + mv.getUint8(p + i);
    p += size;
    return v;
  };
  for (let i = 0; i < n; i++) {
    const id = ilocVersion < 2 ? num(2) : num(4);
    if (ilocVersion >= 1) num(2); // construction method
    num(2); // data reference index
    const base = num(baseSize);
    const extents = num(2);
    let first: { off: number; len: number } | null = null;
    for (let e = 0; e < extents; e++) {
      if (idxSize) num(idxSize);
      const off = num(offSize), len = num(lenSize);
      if (!first) first = { off: base + off, len };
    }
    if (id === exifId && first) {
      const data = await read(first.off, first.len);
      // The item starts with a 4-byte offset to the TIFF header (often after "Exif\0\0")
      const skip = 4 + data.getUint32(0);
      return new DataView(data.buffer, data.byteOffset + skip, data.byteLength - skip);
    }
  }
  return null;
}

/* ------------------------------- EXIF (TIFF) ------------------------------- */

function parseTiff(t: DataView | null): PhotoPoint | null {
  if (!t || t.byteLength < 8) return null;
  const order = str(t, 0, 2);
  if (order !== 'II' && order !== 'MM') return null;
  const le = order === 'II';
  const u16 = (o: number) => t.getUint16(o, le);
  const u32 = (o: number) => t.getUint32(o, le);

  const ifd = (off: number) => {
    const tags = new Map<number, { type: number; count: number; valueOff: number }>();
    if (off <= 0 || off + 2 > t.byteLength) return tags;
    const n = u16(off);
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12;
      if (e + 12 > t.byteLength) break;
      const type = u16(e + 2), count = u32(e + 4);
      const unit = type === 5 || type === 10 ? 8 : type === 3 ? 2 : type === 4 ? 4 : 1;
      tags.set(u16(e), { type, count, valueOff: unit * count > 4 ? u32(e + 8) : e + 8 });
    }
    return tags;
  };
  const ascii = (tag?: { count: number; valueOff: number }) => (tag ? str(t, tag.valueOff, tag.count).replace(/\0+$/, '') : '');
  const rationals = (tag?: { count: number; valueOff: number }) => {
    if (!tag) return [];
    const out: number[] = [];
    for (let i = 0; i < tag.count && tag.valueOff + i * 8 + 8 <= t.byteLength; i++) {
      const d = u32(tag.valueOff + i * 8 + 4);
      out.push(d ? u32(tag.valueOff + i * 8) / d : 0);
    }
    return out;
  };

  const ifd0 = ifd(u32(4));
  const gpsPtr = ifd0.get(0x8825);
  const exifPtr = ifd0.get(0x8769);
  if (!gpsPtr) return null;
  const gps = ifd(u32(gpsPtr.valueOff));
  const latRef = ascii(gps.get(1)), lngRef = ascii(gps.get(3));
  const la = rationals(gps.get(2)), lo = rationals(gps.get(4));
  if (la.length < 3 || lo.length < 3) return null;
  let lat = la[0] + la[1] / 60 + la[2] / 3600;
  let lng = lo[0] + lo[1] / 60 + lo[2] / 3600;
  if (latRef === 'S') lat = -lat;
  if (lngRef === 'W') lng = -lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;

  let raw = '';
  if (exifPtr) raw = ascii(ifd(u32(exifPtr.valueOff)).get(0x9003)); // DateTimeOriginal
  if (!raw) raw = ascii(ifd0.get(0x0132)); // DateTime
  const m = raw.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  const time = m && m[1] !== '0000' ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, time };
}
