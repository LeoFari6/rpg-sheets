// Lettore dei PDF caricati: una pagina alla volta, da sfogliare con le frecce,
// col dito (scorrendo di lato), con la tastiera o col cursore in basso; zoom con i pulsanti
// o con due dita; ricerca delle parole nel testo. Ricorda la pagina a cui si è arrivati.
// Si apre dalla home o da una scheda (allora "indietro" torna alla scheda).
import { h, icon, modal, toast, pickFile } from '../ui.js';
import { t } from '../i18n.js';
import { getPdf, getPdfFile, updatePdf, openDocument, closeDocument, listPdfs, addPdf, fmtSize, ensureThumb } from '../pdfs.js';

const ZOOM_MIN = 0.25; // sotto il 100% la pagina intera sta nello schermo anche se è lunga
const ZOOM_MAX = 4;
const MAX_WIDTH = 920; // su schermi larghi la pagina non diventa enorme

// dove cade la lettera n in una riga, come frazione della sua larghezza (misurata con un
// carattere simile: le lettere non sono tutte larghe uguali)
let measurer;
const textFrac = (str, n) => {
  if (n <= 0) return 0;
  if (n >= str.length) return 1;
  measurer ||= document.createElement('canvas').getContext('2d');
  measurer.font = '100px Helvetica, Arial, sans-serif';
  const all = measurer.measureText(str).width;
  return all ? measurer.measureText(str.slice(0, n)).width / all : n / str.length;
};
// lettere confrontate senza maiuscole né accenti, una per una (così le posizioni non si spostano)
const fold = (s) => Array.from(s, (ch) => (ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase() || ch)[0]).join('');

/** Indirizzo del lettore; "back" è la pagina a cui tornare (es. "c/<id>" per una scheda). */
export const pdfHref = (id, back) => `#/pdf/${encodeURIComponent(id)}${back ? `/${back}` : ''}`;

/** Riga di un PDF negli elenchi: anteprima della prima pagina (o icona), nome, pagine, peso, pagina a cui si è arrivati. */
const thumbImg = (src) => h('img', { class: 'pdf-thumb', src, alt: '', loading: 'lazy', decoding: 'async' });
function pdfThumb(p) {
  const box = h('span', { class: 'pdf-ico', 'aria-hidden': 'true' }, p.thumb ? thumbImg(p.thumb) : icon('file'));
  if (p.thumb) box.classList.add('has-thumb');
  else if (p.thumb === undefined) {
    ensureThumb(p.id).then((src) => {
      if (!src) return;
      p.thumb = src;
      box.classList.add('has-thumb');
      box.replaceChildren(thumbImg(src));
    }).catch(() => {});
  }
  return box;
}
export const pdfRowContent = (p) => [
  pdfThumb(p),
  h('span', { class: 'pdf-txt' },
    h('strong', {}, p.name),
    h('small', {}, [
      p.pages === 1 ? t('1 pagina') : t('{n} pagine', { n: p.pages || '?' }),
      fmtSize(p.size || 0),
      p.page > 1 ? t('sei a pagina {n}', { n: p.page }) : null,
    ].filter(Boolean).join(' · '))),
];

export async function renderPdf(root, id, back = '') {
  const backHref = `#/${back}`;
  const info = await getPdf(id).catch(() => null);
  if (!info) { toast(t('PDF non trovato'), 'error'); location.hash = backHref; return; }
  document.title = `${info.name} · ${t('Schede GdR')}`;

  let doc = null;
  let page = Math.max(1, info.page || 1);
  let zoom = 1;
  let task = null; // disegno in corso (si annulla se si cambia pagina)
  let vpNow = null; // misure della pagina disegnata (per i riquadri della ricerca)

  const sheet = h('div', { class: 'pdfv-page' });
  const stage = h('div', { class: 'pdfv-stage' }, h('p', { class: 'muted pdfv-wait' }, t('Apro il PDF…')));
  const label = h('button', { type: 'button', class: 'pdfv-num', title: t('Vai alla pagina…'), onclick: () => askPage() });
  const slider = h('input', { type: 'range', class: 'pdfv-slider', min: 1, max: 1, value: 1, 'aria-label': t('Pagina'),
    oninput: (e) => { label.textContent = `${e.target.value} / ${doc?.numPages || '?'}`; },
    onchange: (e) => go(Number(e.target.value)) });
  const prev = h('button', { type: 'button', class: 'btn ghost sq pdfv-nav', title: t('Pagina precedente'), 'aria-label': t('Pagina precedente'), onclick: () => go(page - 1) }, icon('back'));
  const next = h('button', { type: 'button', class: 'btn ghost sq pdfv-nav', title: t('Pagina successiva'), 'aria-label': t('Pagina successiva'), onclick: () => go(page + 1) }, icon('fwd'));
  const zoomBtn = (dir) => h('button', { type: 'button', class: 'btn ghost sq', title: dir > 0 ? t('Ingrandisci') : t('Rimpicciolisci'), 'aria-label': dir > 0 ? t('Ingrandisci') : t('Rimpicciolisci'),
    onclick: () => setZoom(zoom * (dir > 0 ? 1.25 : 0.8)) }, icon(dir > 0 ? 'zoomin' : 'zoomout'));
  const zoomOut = zoomBtn(-1);
  const zoomIn = zoomBtn(1);
  // percentuale dello zoom: un tocco torna alla larghezza dello schermo
  const zoomLbl = h('button', { type: 'button', class: 'pdfv-zoom', title: t('Torna al 100%'), onclick: () => setZoom(1) }, '100%');

  // ---- barra della ricerca (sotto la barra in alto) ----
  const findInput = h('input', { class: 'input pdfv-find-input', type: 'search', placeholder: t('Cerca nel PDF'), 'aria-label': t('Cerca nel PDF'), enterkeyhint: 'search' });
  const findInfo = h('span', { class: 'pdfv-find-info muted' });
  const findPrev = h('button', { type: 'button', class: 'btn ghost sq', title: t('Risultato precedente'), 'aria-label': t('Risultato precedente'), disabled: true, onclick: () => step(-1) }, icon('up'));
  const findNext = h('button', { type: 'button', class: 'btn ghost sq', title: t('Risultato successivo'), 'aria-label': t('Risultato successivo'), disabled: true, onclick: () => step(1) }, icon('down'));
  const findBar = h('div', { class: 'pdfv-find', hidden: true }, findInput, findInfo, findPrev, findNext,
    h('button', { type: 'button', class: 'btn ghost sq', title: t('Chiudi la ricerca'), 'aria-label': t('Chiudi la ricerca'), onclick: () => toggleFind(false) }, icon('x')));
  const findBtn = h('button', { type: 'button', class: 'btn ghost sq', title: t('Cerca nel PDF'), 'aria-label': t('Cerca nel PDF'), onclick: () => toggleFind() }, icon('search'));

  const header = h('header', { class: 'topbar pdfv-top' },
    h('a', { href: backHref, class: 'btn ghost sq', title: t('Indietro'), 'aria-label': t('Indietro') }, icon('back')),
    h('h1', { class: 'pdfv-title' }, info.name),
    h('div', { class: 'topbar-actions' }, findBtn, zoomOut, zoomLbl, zoomIn),
    findBar);
  const bar = h('nav', { class: 'pdfv-bar' }, prev, slider, label, next);
  root.append(header, h('main', { class: 'pdfv' }, stage), bar);

  // ---- disegno della pagina ----
  const draw = async () => {
    if (!doc) return;
    task?.cancel();
    const drawing = page;
    const p = await doc.getPage(page);
    const base = p.getViewport({ scale: 1 });
    const width = Math.max(80, Math.min(stage.clientWidth - 16, MAX_WIDTH) * zoom);
    const vp = p.getViewport({ scale: width / base.width });
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    // tela nuova a ogni pagina: quella vecchia resta visibile finché la nuova non è pronta
    const cv = h('canvas', { class: 'pdfv-canvas' });
    cv.width = Math.floor(vp.width * dpr);
    cv.height = Math.floor(vp.height * dpr);
    cv.style.width = `${Math.floor(vp.width)}px`;
    cv.style.height = `${Math.floor(vp.height)}px`;
    task = p.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
    try { await task.promise; } catch (e) { if (e?.name === 'RenderingCancelledException') return; throw e; }
    if (drawing !== page) return;
    vpNow = vp;
    sheet.style.transform = '';
    sheet.replaceChildren(h('div', { class: 'pdfv-sheet' }, cv, marks()));
    sheet.classList.toggle('zoomed', zoom > 1.01);
  };
  const show = () => {
    label.textContent = `${page} / ${doc.numPages}`;
    slider.value = page;
    prev.disabled = page <= 1;
    next.disabled = page >= doc.numPages;
  };
  let saveTimer = 0;
  const go = (n, { keepScroll = false } = {}) => {
    if (!doc) return Promise.resolve();
    const to = Math.max(1, Math.min(doc.numPages, Math.round(n) || 1));
    if (to === page) { show(); return Promise.resolve(); }
    page = to;
    show();
    if (!keepScroll) { stage.scrollTo({ top: 0, left: 0 }); window.scrollTo(0, 0); }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => updatePdf(id, { page, opened: Date.now() }).catch(() => {}), 400);
    return draw().catch((e) => toast(e.message, 'error'));
  };
  const setZoom = (z) => {
    zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
    if (Math.abs(zoom - 1) < 0.03) zoom = 1;
    zoomLbl.textContent = `${Math.round(zoom * 100)}%`;
    zoomOut.disabled = zoom <= ZOOM_MIN + 0.001;
    zoomIn.disabled = zoom >= ZOOM_MAX - 0.001;
    return draw().catch((e) => toast(e.message, 'error'));
  };
  const askPage = async () => {
    if (!doc) return;
    const input = h('input', { class: 'input num', type: 'number', inputmode: 'numeric', min: 1, max: doc.numPages, value: page });
    const r = await modal({
      title: t('Vai alla pagina'),
      body: h('label', { class: 'stack' }, h('span', { class: 'lbl' }, t('Pagina (1–{n})', { n: doc.numPages })), input),
      actions: [{ label: t('Annulla'), value: null }, { label: t('Vai'), value: 'go', cls: 'primary' }],
    });
    if (r === 'go') go(Number(input.value));
  };

  // ---- ricerca nel testo ----
  // Il testo di ogni pagina si legge una volta sola; un risultato è { page, start, end }
  // sul testo della pagina, poi diventa uno o più riquadri sopra le parole trovate.
  const texts = new Map(); // pagina → { str, items: [{ start, end, item }] }
  let hits = [];
  let cur = -1;
  let searchId = 0;
  let searched = ''; // parola dell'ultima ricerca (Invio passa al risultato dopo)
  const pageText = async (n) => {
    if (texts.has(n)) return texts.get(n);
    const p = await doc.getPage(n);
    const tc = await p.getTextContent();
    let str = '';
    const items = [];
    for (const it of tc.items) {
      if (typeof it.str !== 'string') continue;
      const start = str.length;
      str += it.str;
      if (it.str) items.push({ start, end: str.length, item: it });
      if (it.hasEOL) str += ' ';
    }
    const out = { str: fold(str), items };
    texts.set(n, out);
    return out;
  };
  // riquadri della pagina disegnata: tutti i risultati, quello attuale più marcato
  const marks = () => {
    const layer = h('div', { class: 'pdfv-marks' });
    const txt = texts.get(page);
    if (!vpNow || !hits.length || !txt) return layer;
    hits.forEach((hit, i) => {
      if (hit.page !== page) return;
      for (const { start, end, item } of txt.items) {
        if (end <= hit.start || start >= hit.end) continue;
        const a = textFrac(item.str, Math.max(hit.start, start) - start);
        const b = textFrac(item.str, Math.min(hit.end, end) - start);
        const [, , c, d, x, y] = item.transform;
        const hgt = item.height || Math.hypot(c, d) || 10;
        const w = item.width || 0;
        // dai punti del PDF ai pixel della pagina disegnata (matrice della vista)
        const [m0, m1, m2, m3, m4, m5] = vpNow.transform;
        const pt = (px, py) => [m0 * px + m2 * py + m4, m1 * px + m3 * py + m5];
        const r = [...pt(x + w * a, y - hgt * 0.2), ...pt(x + w * b, y + hgt * 0.95)];
        layer.append(h('span', {
          class: `pdfv-mark${i === cur ? ' cur' : ''}`,
          style: `left:${Math.min(r[0], r[2])}px;top:${Math.min(r[1], r[3])}px;width:${Math.abs(r[2] - r[0])}px;height:${Math.abs(r[3] - r[1])}px`,
        }));
      }
    });
    return layer;
  };
  const refreshMarks = (scroll = false) => {
    const old = sheet.querySelector('.pdfv-marks');
    if (!old) return;
    const fresh = marks();
    old.replaceWith(fresh);
    if (scroll) fresh.querySelector('.cur')?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  };
  const infoText = (searching, n) => {
    if (!searched) return '';
    if (hits.length) return `${cur + 1} / ${hits.length}${searching ? '…' : ''}`;
    return searching ? t('Cerco… {n}/{tot}', { n, tot: doc.numPages }) : t('Nessun risultato');
  };
  const showHit = async () => {
    findPrev.disabled = findNext.disabled = hits.length < 2;
    if (!hits[cur]) return;
    if (hits[cur].page !== page) await go(hits[cur].page, { keepScroll: true });
    refreshMarks(true);
  };
  const search = async () => {
    const my = ++searchId;
    searched = fold(findInput.value.trim());
    hits = []; cur = -1;
    findPrev.disabled = findNext.disabled = true;
    refreshMarks();
    if (!searched || !doc) { findInfo.textContent = ''; return; }
    const q = searched;
    let anyText = false;
    // si parte dalla pagina aperta e si fa il giro: il primo risultato è quello più vicino
    for (let k = 0; k < doc.numPages; k++) {
      const n = ((page - 1 + k) % doc.numPages) + 1;
      let txt;
      try { txt = await pageText(n); } catch { continue; }
      if (my !== searchId) return; // nel frattempo si è scritto altro
      if (txt.items.length) anyText = true;
      for (let i = txt.str.indexOf(q); i >= 0; i = txt.str.indexOf(q, i + q.length)) hits.push({ page: n, start: i, end: i + q.length });
      if (cur < 0 && hits.length) { cur = 0; showHit(); }
      if (k % 10 === 0) findInfo.textContent = infoText(true, k + 1);
    }
    // in ordine di pagina, tenendo fermo il risultato mostrato
    const shown = hits[cur];
    hits.sort((x, y) => x.page - y.page || x.start - y.start);
    cur = shown ? hits.indexOf(shown) : -1;
    findInfo.textContent = !hits.length && !anyText ? t('Niente testo: forse è una scansione') : infoText(false);
    findPrev.disabled = findNext.disabled = hits.length < 2;
    refreshMarks();
  };
  const step = (dir) => {
    if (!hits.length) return;
    cur = (cur + dir + hits.length) % hits.length;
    findInfo.textContent = infoText(false);
    showHit();
  };
  let findTimer = 0;
  findInput.addEventListener('input', () => { clearTimeout(findTimer); findTimer = setTimeout(search, 350); });
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(findTimer);
      if (hits.length && fold(findInput.value.trim()) === searched) step(e.shiftKey ? -1 : 1); else search();
    }
    if (e.key === 'Escape') { e.preventDefault(); toggleFind(false); }
  });
  const toggleFind = (open = findBar.hidden) => {
    findBar.hidden = !open;
    findBtn.classList.toggle('on', open);
    if (open) { findInput.focus(); findInput.select(); return; }
    searchId++; hits = []; cur = -1; searched = ''; findInput.value = ''; findInfo.textContent = '';
    findPrev.disabled = findNext.disabled = true;
    refreshMarks();
  };

  // ---- gesti: scorrere di lato per cambiare pagina, due dita per lo zoom ----
  let touch = null;
  stage.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      const [a, b] = e.touches;
      touch = { pinch: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z0: zoom, scale: 1 };
    } else if (e.touches.length === 1 && !touch?.pinch) {
      touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, sx: stage.scrollLeft, t: Date.now() };
    }
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (!touch?.pinch || e.touches.length !== 2) return;
    const [a, b] = e.touches;
    touch.scale = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / touch.pinch;
    sheet.style.transform = `scale(${Math.max(ZOOM_MIN / touch.z0, Math.min(ZOOM_MAX / touch.z0, touch.scale))})`;
  }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (!touch) return;
    if (touch.pinch) {
      if (e.touches.length === 0) { const z = touch.z0 * touch.scale; touch = null; setZoom(z); }
      return;
    }
    const tc = e.changedTouches[0];
    const dx = tc.clientX - touch.x;
    const dy = tc.clientY - touch.y;
    // con la pagina ingrandita, si cambia pagina solo se non c'era altro da scorrere di lato
    const atEdge = zoom <= 1.01 || (dx < 0 ? stage.scrollLeft + stage.clientWidth >= stage.scrollWidth - 2 : stage.scrollLeft <= 0) && touch.sx === stage.scrollLeft;
    if (atEdge && Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx) * 0.6 && Date.now() - touch.t < 800) go(page + (dx < 0 ? 1 : -1));
    touch = null;
  });

  // tastiera: frecce e pagina su/giù, Ctrl/⌘+F per cercare (si toglie da sola lasciando il lettore)
  const onKey = (e) => {
    if (!stage.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFind(true); return; }
    if (e.target.closest?.('input, textarea, dialog')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(page + 1); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(page - 1); }
    if (e.key === '+' || e.key === '=') setZoom(zoom * 1.25);
    if (e.key === '-') setZoom(zoom * 0.8);
  };
  document.addEventListener('keydown', onKey);
  // girando il telefono o allargando la finestra la pagina si ridisegna alla nuova larghezza
  let w = 0;
  const ro = new ResizeObserver(() => {
    if (!stage.isConnected) { ro.disconnect(); return; }
    if (Math.abs(stage.clientWidth - w) < 2) return;
    w = stage.clientWidth;
    draw().catch(() => {});
  });

  // ---- apertura ----
  try {
    const file = await getPdfFile(id);
    if (!file) throw new Error(t('Il file del PDF non c\'è più in questo browser.'));
    doc = await openDocument(file);
  } catch (e) {
    stage.replaceChildren(h('p', { class: 'muted pdfv-wait' }, e.message || t('Il PDF non si apre.')));
    return;
  }
  if (!stage.isConnected) { closeDocument(doc); return; } // si è già tornati indietro
  page = Math.min(page, doc.numPages);
  slider.max = doc.numPages;
  stage.replaceChildren(sheet);
  show();
  w = stage.clientWidth;
  await draw().catch((e) => toast(e.message, 'error'));
  ro.observe(stage);
  updatePdf(id, { opened: Date.now(), pages: doc.numPages }).catch(() => {});
  // lasciando il lettore si libera la memoria del documento
  const leave = () => setTimeout(() => { if (!stage.isConnected) { searchId++; closeDocument(doc); removeEventListener('hashchange', leave); } }, 0);
  addEventListener('hashchange', leave);
}

/** Finestra con i PDF caricati, aperta da una scheda: un tocco apre il lettore
 *  e "indietro" riporta alla scheda (back = "c/<id>"). Si può anche caricarne uno. */
export async function openPdfPicker(back) {
  let items = [];
  try { items = await listPdfs(); } catch { /* archivio non disponibile (es. navigazione privata) */ }
  // aprendo un PDF la pagina cambia e la finestra viene tolta insieme alle altre
  const open = (pid) => { location.hash = pdfHref(pid, back); };
  const upload = async () => {
    const file = await pickFile('application/pdf,.pdf');
    if (!file) return;
    toast(t('Carico «{nome}»…', { nome: file.name }));
    try { const p = await addPdf(file); toast(t('PDF caricato'), 'ok'); open(p.id); } catch (e) { toast(e.message, 'error', 6000); }
  };
  const body = h('div', { class: 'pdf-pick' },
    items.length ? null : h('p', { class: 'muted' }, t('Nessun PDF caricato: aggiungi manuali, regole della casa o mappe per averli a portata di mano.')),
    h('div', { class: 'pdf-list' },
      ...items.map((p) => h('button', { type: 'button', class: 'pdf-row pdf-link', onclick: () => open(p.id) }, ...pdfRowContent(p))),
      h('button', { type: 'button', class: 'pdf-add', onclick: upload }, icon('upload'), h('span', {}, t('Carica PDF')))));
  return modal({ title: t('Manuali e PDF'), body, actions: [{ label: t('Chiudi'), value: null }], outside: true });
}
