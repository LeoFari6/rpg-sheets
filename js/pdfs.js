// PDF caricati dal giocatore (manuali, regole della casa, mappe…), da sfogliare dalla home.
// Il file sta nell'IndexedDB del browser, in un archivio tutto suo: la pulizia delle
// immagini dei personaggi non lo tocca. Per leggerli si usa PDF.js (cartella vendor/pdfjs).
import { t } from './i18n.js';

const DB = 'gdr-schede-pdf';
const FILES = 'file'; // id → Blob
const META = 'info'; // id → { id, name, size, pages, page, added, opened, thumb }
let dbPromise;
function db() {
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(FILES); req.result.createObjectStore(META); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
async function run(stores, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(stores, mode);
    let out;
    Promise.resolve(fn(tx)).then((v) => { out = v; });
    tx.oncomplete = () => resolve(out?.result ?? out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error(t('Salvataggio del PDF non riuscito (spazio finito?)')));
  });
}

// ---- PDF.js (si carica solo quando serve) -------------------------------------------
let lib;
export async function pdfjs() {
  if (!lib) {
    lib = await import('../vendor/pdfjs/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  }
  return lib;
}
/** Apre un PDF (Blob) con PDF.js: restituisce il documento. */
export async function openDocument(blob) {
  const { getDocument } = await pdfjs();
  return getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    wasmUrl: new URL('../vendor/pdfjs/wasm/', import.meta.url).href, // immagini delle scansioni (JBIG2, JPEG 2000)
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;
}
/** Chiude un documento aperto e libera la memoria (anche il worker di PDF.js). */
export const closeDocument = (doc) => doc?.loadingTask?.destroy().catch(() => {});

// ---- anteprima: la prima pagina, piccola, salvata come immagine nelle informazioni ----
const THUMB_W = 160; // px: nitida anche su schermi ad alta densità, pochi KB
async function makeThumb(doc) {
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: THUMB_W / base.width });
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(vp.width);
  cv.height = Math.min(Math.ceil(vp.height), THUMB_W * 2); // pagine lunghissime: basta la parte alta
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, cv.width, cv.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  page.cleanup();
  return cv.toDataURL('image/jpeg', 0.75);
}
// PDF caricati prima delle anteprime: si crea la prima volta che servono, uno alla volta
let queue = Promise.resolve();
/** Anteprima di un PDF già salvato che non ne ha ancora una (false se non si riesce). */
export function ensureThumb(id) {
  const job = queue.then(async () => {
    const cur = await getPdf(id);
    if (!cur) return false;
    if (cur.thumb !== undefined) return cur.thumb;
    let doc, thumb = false;
    try { doc = await openDocument(await getPdfFile(id)); thumb = await makeThumb(doc); } catch { /* resta l'icona */ }
    closeDocument(doc);
    await updatePdf(id, { thumb });
    return thumb;
  });
  queue = job.catch(() => {});
  return job;
}

// ---- archivio ---------------------------------------------------------------------
const newId = () => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const cleanName = (n) => String(n || '').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 80) || t('Senza nome');

/** Tutti i PDF salvati, dal più recente aperto (o aggiunto). */
export async function listPdfs() {
  const all = await run(META, 'readonly', (tx) => tx.objectStore(META).getAll());
  return (all || []).sort((a, b) => (b.opened || b.added || 0) - (a.opened || a.added || 0));
}
export const getPdf = (id) => run(META, 'readonly', (tx) => tx.objectStore(META).get(id));
export const getPdfFile = (id) => run(FILES, 'readonly', (tx) => tx.objectStore(FILES).get(id));

/** Salva un file PDF scelto dal giocatore: restituisce le sue informazioni. */
export async function addPdf(file) {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== '%PDF-') throw new Error(t('Questo file non è un PDF.'));
  let pages = 0, thumb = false;
  let doc;
  try { doc = await openDocument(file); pages = doc.numPages; } catch { closeDocument(doc); throw new Error(t('Il PDF non si apre: forse è danneggiato o protetto da password.')); }
  thumb = await makeThumb(doc).catch(() => false);
  closeDocument(doc);
  const info = { id: newId(), name: cleanName(file.name), size: file.size, pages, page: 1, added: Date.now(), thumb };
  navigator.storage?.persist?.().catch(() => {}); // chiede al browser di non cancellare i file da solo
  await run([FILES, META], 'readwrite', (tx) => { tx.objectStore(FILES).put(file, info.id); tx.objectStore(META).put(info, info.id); });
  return info;
}
/** Cambia alcune informazioni (nome, pagina a cui si è arrivati…). */
export async function updatePdf(id, patch) {
  const cur = await getPdf(id);
  if (!cur) return;
  await run(META, 'readwrite', (tx) => tx.objectStore(META).put({ ...cur, ...patch }, id));
}
export const deletePdf = (id) => run([FILES, META], 'readwrite', (tx) => { tx.objectStore(FILES).delete(id); tx.objectStore(META).delete(id); });

/** Toglie tutti i PDF da questo browser. */
export const clearPdfs = () => run([FILES, META], 'readwrite', (tx) => { tx.objectStore(FILES).clear(); tx.objectStore(META).clear(); });

/** "3,2 MB", "1,5 GB", "12 KB" (0 → "0 KB") */
export function fmtSize(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  const num = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  if (bytes >= 1073741824) return `${num(bytes / 1073741824)} GB`;
  if (bytes >= 1048576) return `${num(bytes / 1048576)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
