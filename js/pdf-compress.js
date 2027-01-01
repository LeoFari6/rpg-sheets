// Comprime un PDF rifacendo più leggere le immagini che contiene (di solito quasi tutto il peso di un
// manuale). Testo, caratteri, indice e collegamenti restano identici: gli altri oggetti del file si
// copiano così come sono. Tutto avviene nel browser. Se qualcosa non torna si rinuncia, mai un file a metà.
//
// Un PDF è una serie di oggetti numerati ("12 0 obj … endobj") e, in fondo, un indice con la posizione
// di ognuno (una tabella "xref" o, dai PDF 1.5, un oggetto compresso). Qui: si legge l'indice, si
// sostituiscono gli oggetti immagine, si riscrive il file con un indice nuovo.

// Quanto comprimere: lato lungo massimo di un'immagine (pixel) e qualità JPEG.
// Nelle scansioni anche il testo è un'immagine: lì si tiene più dettaglio, o non si legge.
const STRONG = { side: 1200, q: 0.45 };
const SCAN = { side: 1800, q: 0.5 };
/** Segno (un commento, invisibile) in testa ai PDF già compressi: scaricati e ricaricati si riconoscono. */
export const ZIPPED = '%gdr-compresso';
const MIN_BYTES = 6000; // immagini più piccole: non vale la pena
const MIN_GAIN = 0.9; // si sostituisce solo se la nuova pesa almeno il 10% in meno

const latin = (b, a = 0, z = b.length) => { let s = ''; for (let i = a; i < z; i += 8192) s += String.fromCharCode(...b.subarray(i, Math.min(z, i + 8192))); return s; };
const bytes = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const bad = (why) => new Error(`PDF: ${why}`);

// ---- lettura dei valori -------------------------------------------------------------
// nome → { name }, riferimento → { ref, gen }, dizionario → Map chiave → { v, a, z } (a–z: dove sta scritto)
const isWs = (c) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
const isDelim = (c) => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
function skip(b, p) {
  for (;;) {
    while (p < b.length && isWs(b[p])) p++;
    if (b[p] !== 37) return p; // % commento
    while (p < b.length && b[p] !== 10 && b[p] !== 13) p++;
  }
}
const word = (b, p) => { let z = p; while (z < b.length && !isWs(b[z]) && !isDelim(b[z])) z++; return z; };
/** Legge un valore dalla posizione p: [valore, fine]. */
function read(b, p, depth = 0) {
  if (depth > 60) throw bad('troppi livelli');
  p = skip(b, p);
  if (p >= b.length) throw bad('file interrotto');
  const c = b[p];
  if (c === 47) { const z = word(b, p + 1); return [{ name: latin(b, p + 1, z).replace(/#([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))) }, z]; }
  if (c === 40) { // (stringa)
    let n = 1; let z = p + 1;
    while (n && z < b.length) { if (b[z] === 92) z++; else if (b[z] === 40) n++; else if (b[z] === 41) n--; z++; }
    return [{ str: true }, z];
  }
  if (c === 91) {
    const out = [];
    for (p = skip(b, p + 1); b[p] !== 93; p = skip(b, p)) { let v; [v, p] = read(b, p, depth + 1); out.push(v); }
    return [out, p + 1];
  }
  if (c === 60 && b[p + 1] === 60) {
    const map = new Map();
    for (p = skip(b, p + 2); !(b[p] === 62 && b[p + 1] === 62); p = skip(b, p)) {
      let k; let v;
      [k, p] = read(b, p, depth + 1);
      if (!k?.name) throw bad('dizionario non valido');
      const a = skip(b, p);
      [v, p] = read(b, a, depth + 1);
      map.set(k.name, { v, a, z: p });
    }
    return [map, p + 2];
  }
  if (c === 60) { const z = b.indexOf(62, p); if (z < 0) throw bad('stringa non chiusa'); return [{ str: true }, z + 1]; }
  const z = word(b, p);
  if (z === p) throw bad('carattere inatteso');
  const s = latin(b, p, z);
  if (!/^[+-]?[\d.]+$/.test(s)) return [{ word: s }, z];
  if (/^\d+$/.test(s)) { // "12 0 R" è un riferimento
    const g = skip(b, z); const gz = word(b, g);
    if (gz > g && gz - g < 6 && /^\d+$/.test(latin(b, g, gz))) {
      const r = skip(b, gz);
      if (b[r] === 82 && word(b, r) === r + 1) return [{ ref: Number(s), gen: Number(latin(b, g, gz)) }, r + 1];
    }
  }
  return [Number(s), z];
}
const find = (b, str, from, to = b.length) => { // prima posizione di str tra from e to
  const w = bytes(str);
  for (let i = b.indexOf(w[0], from); i >= 0 && i + w.length <= to; i = b.indexOf(w[0], i + 1)) { let k = 1; while (k < w.length && b[i + k] === w[k]) k++; if (k === w.length) return i; }
  return -1;
};
const findLast = (b, str, from, to) => {
  const w = bytes(str);
  for (let i = to - w.length; i >= from; i--) { let k = 0; while (k < w.length && b[i + k] === w[k]) k++; if (k === w.length) return i; }
  return -1;
};

// ---- dati compressi dentro il file ---------------------------------------------------
async function pump(stream, data, tail) {
  const w = stream.writable.getWriter();
  const rd = stream.readable.getReader();
  const out = []; let n = 0;
  const feed = (async () => {
    await w.write(data.subarray(0, data.length - tail));
    for (let i = data.length - tail; i < data.length; i++) await w.write(data.subarray(i, i + 1));
    await w.close();
  })().catch(() => {});
  try { for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value); n += value.length; } } catch { /* qualche byte di troppo in coda: vale quello già letto */ }
  await feed;
  const all = new Uint8Array(n); let p = 0;
  for (const x of out) { all.set(x, p); p += x.length; }
  return all;
}
const inflate = (data) => pump(new DecompressionStream('deflate'), data, Math.min(8, data.length));
const deflate = (data) => pump(new CompressionStream('deflate'), data, 0);
/** Toglie il "predittore" PNG, usato per comprimere meglio indici e immagini. */
function unpredict(d, parms) {
  const num = (k, def) => { const v = parms?.get?.(k)?.v; return typeof v === 'number' ? v : def; };
  const kind = num('Predictor', 1);
  if (kind === 1) return d;
  if (kind < 10) throw bad('predittore');
  const bpp = Math.max(1, (num('Colors', 1) * num('BitsPerComponent', 8)) >> 3);
  const row = Math.ceil((num('Colors', 1) * num('BitsPerComponent', 8) * num('Columns', 1)) / 8);
  const rows = Math.floor(d.length / (row + 1));
  const o = new Uint8Array(rows * row);
  for (let y = 0; y < rows; y++) {
    const f = d[y * (row + 1)]; const s = y * (row + 1) + 1; const t = y * row;
    for (let x = 0; x < row; x++) {
      const l = x >= bpp ? o[t + x - bpp] : 0; const u = y ? o[t + x - row] : 0; const ul = y && x >= bpp ? o[t + x - row - bpp] : 0;
      let add = 0;
      if (f === 1) add = l; else if (f === 2) add = u; else if (f === 3) add = (l + u) >> 1;
      else if (f === 4) { const e = l + u - ul; const a = Math.abs(e - l); const bb = Math.abs(e - u); const c = Math.abs(e - ul); add = a <= bb && a <= c ? l : bb <= c ? u : ul; }
      o[t + x] = d[s + x] + add;
    }
  }
  return o;
}

// ---- il file ---------------------------------------------------------------------------
class Pdf {
  constructor(b) { this.b = b; this.at = new Map(); this.packs = new Map(); this.marks = []; } // at: numero → { off, gen } | { pack, idx } | { free }

  async open() {
    const { b } = this;
    const s = findLast(b, 'startxref', Math.max(0, b.length - 4096), b.length);
    if (s < 0) throw bad('indice non trovato');
    const todo = [read(b, s + 9)[0]];
    const seen = new Set();
    while (todo.length) {
      const off = todo.shift();
      if (typeof off !== 'number' || off < 0 || off >= b.length) throw bad('indice fuori dal file');
      if (seen.has(off)) continue;
      seen.add(off);
      this.marks.push(off);
      const p = skip(b, off);
      const t = latin(b, p, p + 4) === 'xref' ? this.table(p + 4, todo) : await this.packed(p);
      this.trailer ||= t;
      const prev = t.get('Prev')?.v;
      if (typeof prev === 'number') todo.push(prev);
    }
    if (this.trailer.has('Encrypt')) throw Object.assign(bad('protetto'), { code: 'locked' });
    if (!this.trailer.get('Root')?.v?.ref) throw bad('manca la radice');
    return this;
  }

  add(n, e) { if (!this.at.has(n)) this.at.set(n, e); } // la prima voce trovata è la più recente

  table(p, todo) {
    const { b } = this;
    const free = [];
    for (;;) {
      p = skip(b, p);
      if (b[p] === 116) break; // trailer
      let first; let count;
      [first, p] = read(b, p); [count, p] = read(b, p);
      if (typeof first !== 'number' || typeof count !== 'number') throw bad('tabella');
      for (let i = 0; i < count; i++) {
        let off; let gen; let k;
        [off, p] = read(b, p); [gen, p] = read(b, p); [k, p] = read(b, p);
        if (k.word === 'n') this.add(first + i, { off, gen }); else if (k.word === 'f') free.push(first + i); else throw bad('tabella');
      }
    }
    const [t] = read(b, p + 7);
    if (!(t instanceof Map)) throw bad('trailer');
    const extra = t.get('XRefStm')?.v; // file misti: qui stanno gli oggetti compressi, segnati come liberi nella tabella
    if (typeof extra === 'number') todo.unshift(extra); else free.forEach((n) => this.add(n, { free: true }));
    return t;
  }

  async packed(p) {
    const o = this.objectAt(p);
    if (!o.dict || o.start === undefined || o.dict.get('Type')?.v?.name !== 'XRef') throw bad('indice');
    const d = await this.data(o);
    const W = o.dict.get('W').v; const size = o.dict.get('Size').v;
    const idx = o.dict.get('Index')?.v || [0, size];
    let q = 0;
    const num = (w, def) => { if (!w) return def; let v = 0; while (w--) v = v * 256 + d[q++]; return v; };
    for (let i = 0; i < idx.length; i += 2) {
      for (let k = 0; k < idx[i + 1]; k++) {
        if (q + W[0] + W[1] + W[2] > d.length) throw bad('indice corto');
        const kind = num(W[0], 1); const x = num(W[1], 0); const y = num(W[2], 0);
        this.add(idx[i] + k, kind === 1 ? { off: x, gen: y } : kind === 2 ? { pack: x, idx: y } : { free: true });
      }
    }
    this.xrefStream = true;
    return o.dict;
  }

  /** Oggetto che comincia in p: { num, gen, val, dict, start, len } (start: dove iniziano i suoi dati, se ne ha). */
  objectAt(p) {
    const { b } = this;
    let num; let gen; let k; let val;
    [num, p] = read(b, p); [gen, p] = read(b, p); [k, p] = read(b, p);
    if (k?.word !== 'obj') throw bad('oggetto non trovato');
    [val, p] = read(b, p);
    const o = { num, gen, val, dict: val instanceof Map ? val : null };
    p = skip(b, p);
    if (o.dict && latin(b, p, p + 6) === 'stream') {
      p += 6;
      if (b[p] === 13) p++;
      if (b[p] === 10) p++;
      o.start = p;
    }
    return o;
  }

  async get(ref) { // segue un riferimento
    if (!ref?.ref) return ref;
    const e = this.at.get(ref.ref);
    if (!e || e.free) return null;
    if (e.off !== undefined) return this.objectAt(e.off).val;
    if (!this.packs.has(e.pack)) this.packs.set(e.pack, this.unpack(e.pack));
    return (await this.packs.get(e.pack)).get(ref.ref);
  }

  async unpack(n) { // oggetto che ne contiene altri, compressi
    const o = this.objectAt(this.at.get(n).off);
    const d = await this.data(o);
    const out = new Map();
    const first = o.dict.get('First').v;
    let p = 0;
    for (let i = 0; i < o.dict.get('N').v; i++) { let id; let off; [id, p] = read(d, p); [off, p] = read(d, p); out.set(id, read(d, first + off)[0]); }
    return out;
  }

  async raw(o) { // i dati così come stanno nel file
    const { b } = this;
    const len = await this.get(o.dict.get('Length')?.v);
    if (typeof len === 'number' && len >= 0) { const e = skip(b, o.start + len); if (latin(b, e, e + 9) === 'endstream') return b.subarray(o.start, o.start + len); }
    const e = find(b, 'endstream', o.start);
    if (e < 0) throw bad('dati interrotti');
    return b.subarray(o.start, b[e - 1] === 10 ? (b[e - 2] === 13 ? e - 2 : e - 1) : e);
  }

  async filters(o) {
    const list = async (k) => { const v = await this.get(o.dict.get(k)?.v); return v === undefined || v === null ? [] : Array.isArray(v) ? Promise.all(v.map((x) => this.get(x))) : [v]; };
    const parms = await list('DecodeParms');
    return (await list('Filter')).map((f, i) => ({ name: f?.name, parms: parms[i] instanceof Map ? parms[i] : null }));
  }

  async data(o) {
    let d = await this.raw(o);
    for (const f of await this.filters(o)) { if (f.name !== 'FlateDecode') throw bad('filtro'); d = unpredict(await inflate(d), f.parms); }
    return d;
  }

  /** Numeri di tutti gli oggetti scritti nel file, cercando "12 0 obj". */
  written() {
    if (!this.nums) {
      this.nums = new Set();
      for (let p = find(this.b, ' obj', 0); p >= 0; p = find(this.b, ' obj', p + 4)) { const m = latin(this.b, Math.max(0, p - 20), p).match(/(\d+) \d+$/); if (m) this.nums.add(Number(m[1])); }
    }
    return this.nums;
  }

  /** Il pezzo di file di un oggetto, fino a "endobj". */
  slice(off) {
    let lo = 0; let hi = this.marks.length; // la prossima posizione nota dopo off
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.marks[m] > off) hi = m; else lo = m + 1; }
    const to = this.marks[lo] ?? this.b.length;
    let end = findLast(this.b, 'endobj', off, to);
    if (end >= 0) return [this.b.subarray(off, end + 6)];
    end = findLast(this.b, 'endstream', off, to); // qualche programma dimentica la chiusura
    if (end < 0) throw bad('oggetto non chiuso');
    return [this.b.subarray(off, end + 9), bytes('\nendobj')];
  }
}

// ---- immagini ---------------------------------------------------------------------------
/** Toglie da un JPEG le parti che il browser userebbe per girarlo o cambiargli i colori; ne legge le misure. */
export function jpegInfo(d) {
  if (d[0] !== 0xff || d[1] !== 0xd8) return null;
  const keep = [d.subarray(0, 2)];
  let p = 2; let out = null;
  while (p + 4 < d.length) {
    if (d[p] !== 0xff) return null;
    const m = d[p + 1];
    if (m === 0xff) { p++; continue; }
    const len = d[p + 2] * 256 + d[p + 3];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) out = { h: d[p + 5] * 256 + d[p + 6], w: d[p + 7] * 256 + d[p + 8], comps: d[p + 9] };
    if (m === 0xda) { keep.push(d.subarray(p)); return out && { ...out, parts: keep }; }
    if (m !== 0xe1 && m !== 0xe2) keep.push(d.subarray(p, p + 2 + len));
    p += 2 + len;
  }
  return null;
}
// Le immagini che il browser non sa aprire (JPEG 2000, colori da stampa) le disegna il lettore PDF,
// da un PDF di una pagina con dentro solo quella.
let painter = null;
async function paint({ pdf, w, h }, { q }) {
  const { openDocument, closeDocument, pdfWorker } = await import('./pdfs.js');
  painter ||= await pdfWorker();
  const doc = await openDocument(new Blob([pdf]), painter);
  try {
    const page = await doc.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const cv = document.createElement('canvas');
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    // se l'immagine non si decodifica il lettore lascia la pagina vuota: si riconosce e si rinuncia
    const cx = cv.getContext('2d');
    await page.render({ canvasContext: cx, viewport: vp, background: 'rgba(0,0,0,0)' }).promise;
    const ok = cx.getImageData(cv.width >> 1, cv.height >> 1, 1, 1).data[3] === 255;
    const blob = ok && await new Promise((done) => { cv.toBlob(done, 'image/jpeg', q); });
    const out = { from: { w, h }, w: cv.width, h: cv.height, data: blob ? new Uint8Array(await blob.arrayBuffer()) : null };
    cv.width = cv.height = 0;
    return out;
  } finally { closeDocument(doc); }
}
/** Ridisegna un'immagine più piccola e la salva in JPEG (nel browser). src: Blob JPEG, { rgb, w, h } o { pdf, w, h }. */
async function recode(src, { side, q }) {
  if (src.pdf) return paint(src, { q });
  const bmp = await createImageBitmap(src.rgb ? toImageData(src) : src, { colorSpaceConversion: 'none' });
  const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * k));
  cv.height = Math.max(1, Math.round(bmp.height * k));
  const cx = cv.getContext('2d');
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const from = { w: bmp.width, h: bmp.height };
  bmp.close();
  const blob = await new Promise((ok) => { cv.toBlob(ok, 'image/jpeg', q); });
  const out = { from, w: cv.width, h: cv.height, data: blob && new Uint8Array(await blob.arrayBuffer()) };
  cv.width = cv.height = 0; // libera subito la memoria (iPhone)
  return out;
}
function toImageData({ rgb, w, h }) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, j = 0; j < a.length; i += 3, j += 4) { a[j] = rgb[i]; a[j + 1] = rgb[i + 1]; a[j + 2] = rgb[i + 2]; a[j + 3] = 255; }
  return new ImageData(a, w, h);
}
// PDF di una pagina con una sola immagine, grande quanto deve diventare
async function wrap(pdf, o, colors, filter, data, w, h, side) {
  const k = Math.min(1, side / Math.max(w, h));
  const W = Math.max(1, Math.round(w * k)); const H = Math.max(1, Math.round(h * k));
  const cs = await pdf.get(o.dict.get('ColorSpace')?.v);
  let prof = null; // profilo dei colori: serve per tradurli bene in quelli dello schermo
  if (Array.isArray(cs) && cs[1]?.ref) { const e = pdf.at.get(cs[1].ref); if (e?.off !== undefined) prof = await pdf.data(pdf.objectAt(e.off)).catch(() => null); }
  const name = { 1: '/DeviceGray', 3: '/DeviceRGB', 4: '/DeviceCMYK' }[colors];
  const dec = o.dict.get('Decode');
  const draws = `${W} 0 0 ${H} 0 0 cm /I Do`;
  const parts = [
    '1 0 obj\n<</Type/Catalog/Pages 2 0 R>>\nendobj\n', '2 0 obj\n<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n',
    `3 0 obj\n<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>\nendobj\n`,
    `4 0 obj\n<</Length ${draws.length}>>\nstream\n${draws}\nendstream\nendobj\n`,
    [`5 0 obj\n<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/BitsPerComponent 8${colors ? `/ColorSpace ${prof ? '[/ICCBased 6 0 R]' : name}` : ''}${dec ? `/Decode ${latin(pdf.b, dec.a, dec.z)}` : ''}/Filter/${filter}/Length ${data.length}>>\nstream\n`, data, '\nendstream\nendobj\n'],
    ...(prof ? [[`6 0 obj\n<</N ${colors}/Alternate${name}/Length ${prof.length}>>\nstream\n`, prof, '\nendstream\nendobj\n']] : []),
  ];
  const out = [bytes('%PDF-1.7\n')]; let pos = out[0].length; let x = '0000000000 65535 f \n';
  for (const part of parts) { x += `${String(pos).padStart(10, '0')} 00000 n \n`; for (const y of [part].flat()) { const d = typeof y === 'string' ? bytes(y) : y; out.push(d); pos += d.length; } }
  out.push(bytes(`xref\n0 ${parts.length + 1}\n${x}trailer\n<</Size ${parts.length + 1}/Root 1 0 R>>\nstartxref\n${pos}\n%%EOF\n`));
  return { pdf: new Uint8Array(await new Blob(out).arrayBuffer()), w, h, dims: { w, h } };
}
// quanti colori ha uno spazio colore comune (0: uno speciale, da non toccare)
async function colorsOf(pdf, v) {
  const cs = await pdf.get(v);
  const name = cs?.name || (Array.isArray(cs) ? (await pdf.get(cs[0]))?.name : null);
  if (name === 'DeviceRGB' || name === 'CalRGB') return 3;
  if (name === 'DeviceGray' || name === 'CalGray') return 1;
  if (name === 'DeviceCMYK') return 4;
  if (name === 'ICCBased') { const prof = await pdf.get(cs[1]); const n = prof instanceof Map ? await pdf.get(prof.get('N')?.v) : 0; return n === 3 || n === 1 || n === 4 ? n : 0; }
  return 0;
}
/** Versione più leggera di un oggetto immagine (pezzi da scrivere nel file), o null se non si può o non conviene. */
async function lighter(pdf, o, opts, draw) {
  const d = o.dict;
  if (d.has('ImageMask') || Array.isArray(await pdf.get(d.get('Mask')?.v)) || (await pdf.get(d.get('SMaskInData')?.v))) return null; // trasparenza legata ai pixel esatti
  const soft = d.get('SMask')?.v;
  if (soft?.ref && (await pdf.get(soft))?.has?.('Matte')) return null; // (idem)
  const raw = await pdf.raw(o);
  if (raw.length < MIN_BYTES) return null;
  const colors = await colorsOf(pdf, d.get('ColorSpace')?.v);
  const fl = await pdf.filters(o);
  const last = fl.at(-1);
  if (!last || (!colors && (last.name !== 'JPXDecode' || d.has('ColorSpace')))) return null;
  if (d.has('Decode') && colors !== 4) return null;
  const w = await pdf.get(d.get('Width')?.v); const ht = await pdf.get(d.get('Height')?.v);
  if (!(w > 0 && ht > 0) || w * ht > 60e6) return null; // enormi: il telefono non ce la farebbe
  let data = raw;
  for (const f of fl) if (f.name === 'FlateDecode') data = unpredict(await inflate(data), f.parms); else if (f !== last) return null;
  let src; let gain = MIN_GAIN;
  const rgb = colors !== 3 || last.name === 'JPXDecode'; // il risultato cambia spazio colore
  if (last.name === 'DCTDecode') {
    if (last.parms?.has('ColorTransform')) return null;
    const j = jpegInfo(data);
    if (!j || j.comps !== colors) return null;
    if (colors === 4) src = await wrap(pdf, o, 4, 'DCTDecode', data, w, ht, opts.side);
    else { src = new Blob(j.parts, { type: 'image/jpeg' }); src.dims = j; }
  } else if (last.name === 'JPXDecode') {
    src = await wrap(pdf, o, colors, 'JPXDecode', data, w, ht, opts.side);
  } else if (last.name === 'FlateDecode') {
    if (colors !== 3 || (await pdf.get(d.get('BitsPerComponent')?.v)) !== 8 || data.length < w * ht * 3) return null;
    src = { rgb: data, w, h: ht, dims: { w, h: ht } };
    gain = 0.6; // disegni con pochi colori vengono meglio così come sono
  } else return null;
  const r = await draw(src, opts);
  if (!r.data || r.from.w !== src.dims.w || r.from.h !== src.dims.h || r.data.length > raw.length * gain) return null;
  let head = `${o.num} ${o.gen} obj\n<<`;
  const own = { Width: r.w, Height: r.h, BitsPerComponent: 8, Filter: '/DCTDecode', Length: r.data.length, ...(rgb ? { ColorSpace: '/DeviceRGB' } : {}) };
  for (const [k, { a, z }] of d) if (!(k in own) && k !== 'DecodeParms' && k !== 'Decode' && k !== 'SMaskInData') head += `/${k.replace(/[^\w.+-]/g, (c) => `#${c.charCodeAt(0).toString(16).padStart(2, '0')}`)} ${latin(pdf.b, a, z)}\n`;
  for (const k in own) head += `/${k} ${own[k]}`;
  return { parts: [bytes(`${head}>>\nstream\n`), r.data, bytes('\nendstream\nendobj')], saved: raw.length - r.data.length };
}

// ---- tutto insieme -------------------------------------------------------------------------
export const canCompress = () => typeof DecompressionStream !== 'undefined' && typeof CompressionStream !== 'undefined';

/** Comprime un PDF (Uint8Array): { blob, images, changed }. onProgress(0–1); signal per interrompere. */
export async function compressPdf(b, { onProgress, signal, draw = recode } = {}) {
  const pdf = await new Pdf(b).open();
  const objs = []; // oggetti da scrivere, in ordine di posizione
  const images = [];
  const gone = [];
  const notes = [];
  const masks = new Set(); // maschere di trasparenza: devono restare in bianco e nero
  for (const [n, e] of pdf.at) {
    if (e.off === undefined || (n === 0)) continue;
    let o = null;
    try { o = pdf.objectAt(e.off); } catch { /* voce sbagliata: si controlla qui sotto */ }
    if (o?.num !== n) { // alcuni programmi lasciano nell'indice oggetti mai scritti: si saltano, ma solo se mancano davvero
      if (pdf.written().has(n)) throw bad('numeri che non tornano');
      gone.push(n);
      continue;
    }
    if (o.start !== undefined && o.dict.get('Type')?.v?.name === 'XRef') continue; // indice vecchio
    if (o.start !== undefined && o.dict.get('Subtype')?.v?.name === 'Image') {
      images.push(o);
      for (const k of ['SMask', 'Mask']) if (o.dict.get(k)?.v?.ref) masks.add(o.dict.get(k).v.ref);
    }
    // appunti dei programmi di impaginazione: non si vedono mai, ma a volte pesano quanto le immagini
    if (o.start !== undefined && o.dict.get('Type')?.v?.name === 'Metadata') notes.push(o);
    objs.push({ n, e });
  }
  gone.forEach((n) => pdf.at.delete(n));
  objs.forEach(({ e }) => pdf.marks.push(e.off));
  pdf.marks.sort((x, y) => x - y);
  if (!pdf.at.has(pdf.trailer.get('Root').v.ref)) throw bad('manca la radice');
  const swap = new Map();
  let fonts = false;
  for (const n of pdf.at.keys()) { const v = await pdf.get({ ref: n }).catch(() => null); if (v instanceof Map && v.get('Type')?.v?.name === 'Font') { fonts = true; break; } }
  for (const o of notes) swap.set(o.num, [bytes(`${o.num} ${o.gen} obj\n<</Type/Metadata/Subtype/XML/Length 0>>\nstream\n\nendstream\nendobj`)]);
  const opts = fonts ? STRONG : SCAN;
  for (let i = 0; i < images.length; i++) {
    if (signal?.aborted) throw Object.assign(bad('annullato'), { code: 'abort' });
    const o = images[i];
    if (!masks.has(o.num)) { const r = await lighter(pdf, o, opts, draw).catch(() => null); if (r) swap.set(o.num, r.parts); }
    onProgress?.((i + 1) / images.length);
    if (i % 8 === 7) await new Promise((ok) => { setTimeout(ok); }); // la pagina resta viva
  }

  // file nuovo: intestazione, oggetti, indice
  const out = [bytes(`%PDF-1.7\n%\xe2\xe3\xcf\xd3\n${ZIPPED}\n`)];
  let pos = out[0].length;
  const put = (x) => { out.push(x); pos += x.length; };
  const where = new Map();
  objs.sort((x, y) => x.e.off - y.e.off);
  for (const { n, e } of objs) {
    where.set(n, { off: pos, gen: e.gen });
    (swap.get(n) || pdf.slice(skip(b, e.off))).forEach(put);
    put(bytes('\n'));
  }
  for (const [n, e] of pdf.at) if (e.pack !== undefined) where.set(n, e);
  const keep = ['Root', 'Info', 'ID'].filter((k) => pdf.trailer.has(k)).map((k) => { const { a, z } = pdf.trailer.get(k); return `/${k} ${latin(b, a, z)}`; }).join('');
  const nums = [...where.keys()].sort((x, y) => x - y);
  const start = pos;
  if ([...where.values()].some((e) => e.pack !== undefined)) { // ci sono oggetti compressi: serve l'indice nuovo stile
    const self = nums.at(-1) + 1;
    where.set(self, { off: pos, gen: 0 });
    const t = new Uint8Array((self + 1) * 8);
    for (const [n, e] of where) {
      const p = n * 8; const [kind, x, y] = e.pack !== undefined ? [2, e.pack, e.idx] : [1, e.off, e.gen];
      t.set([kind, 0, x / 16777216, x / 65536, x / 256, x, y / 256, y].map((v) => Math.floor(v) & 255), p);
    }
    const z = await deflate(t);
    put(bytes(`${self} 0 obj\n<</Type/XRef/W[1 5 2]/Size ${self + 1}${keep}/Filter/FlateDecode/Length ${z.length}>>\nstream\n`));
    put(z);
    put(bytes('\nendstream\nendobj\n'));
  } else {
    const size = nums.at(-1) + 1;
    let x = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let n = 1; n < size; n++) { const e = where.get(n); x += e ? `${String(e.off).padStart(10, '0')} ${String(e.gen).padStart(5, '0')} n \n` : '0000000000 00001 f \n'; }
    put(bytes(`${x}trailer\n<</Size ${size}${keep}>>\n`));
  }
  put(bytes(`startxref\n${start}\n%%EOF\n`));
  painter?.destroy(); painter = null;
  return { blob: new Blob(out, { type: 'application/pdf' }), images: images.length, changed: swap.size - notes.length };
}
