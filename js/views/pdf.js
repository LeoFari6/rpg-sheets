// Lettore dei PDF caricati: una pagina alla volta, da sfogliare con le frecce,
// col dito (scorrendo di lato), con la tastiera o col cursore in basso; zoom con i pulsanti,
// col pizzico (schermo o trackpad), con Ctrl/⌘+rotella o col doppio tocco, sempre attorno al punto
// indicato; ricerca delle parole nel testo; il testo si può selezionare e copiare (un livello
// trasparente sopra la pagina, quando il PDF ha del testo). Ricorda la pagina a cui si è arrivati.
// Si apre dalla home o da una scheda (allora "indietro" torna alla scheda). Su computer (Chrome, Edge)
// si può spostare in una finestra mobile che resta sopra le altre: la pagina torna indietro e il
// PDF resta aperto lì, alla stessa pagina; dalla finestra un pulsante lo riporta nella pagina.
import { h, icon, modal, toast, pickFile, copyStyles, setUiDoc, calmSpaceOn } from '../ui.js';
import { pipSupported } from '../device.js';
import { conditionIcon } from '../conditions.js';
import { t } from '../i18n.js';
import { getPdf, getPdfFile, updatePdf, openDocument, closeDocument, listPdfs, addPdf, fmtSize, ensureThumb, pdfjs } from '../pdfs.js';

const ZOOM_MIN = 0.25; // sotto il 100% la pagina intera sta nello schermo anche se è lunga
const ZOOM_MAX = 5;
const ZOOM_TAP = 2; // doppio tocco: quanto ingrandisce
const MAX_WIDTH = 920; // su schermi larghi la pagina non diventa enorme

// pixel di una tela: oltre un certo limite i telefoni non la disegnano, quindi con lo zoom alto
// si scende un po' di densità invece di lasciare la pagina bianca
const MAX_PIXELS = globalThis.matchMedia?.('(pointer: coarse)').matches ? 16e6 : 36e6;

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

// Finestra mobile per un PDF (Document Picture-in-Picture), con gli stili e il tema della pagina.
// Va chiesta subito dopo il clic (il browser la apre solo in risposta a un gesto); null se non si apre.
async function pdfWindow() {
  let w;
  try { w = await window.documentPictureInPicture.requestWindow({ width: 520, height: 720 }); }
  catch (e) { toast(t('Finestra mobile non disponibile: {err}', { err: e.message }), 'error', 5000); return null; }
  const d = w.document;
  copyStyles(d);
  calmSpaceOn(d);
  d.head.append(Object.assign(d.createElement('link'), { rel: 'icon', type: 'image/png', href: new URL('icons/icon-64.png', location.href).href }));
  d.title = document.title;
  d.documentElement.dataset.theme = document.documentElement.dataset.theme;
  if (document.documentElement.dataset.look) d.documentElement.dataset.look = document.documentElement.dataset.look; else delete d.documentElement.dataset.look;
  d.documentElement.lang = document.documentElement.lang;
  d.documentElement.setAttribute('style', document.documentElement.getAttribute('style') || '');
  d.body.classList.add('floatwin');
  d.addEventListener('pointerdown', () => setUiDoc(d), true); // "Vai alla pagina" e i messaggi si aprono lì
  return w;
}

/** Apre un PDF direttamente nella finestra mobile (dalla home o dall'elenco di una scheda): la pagina resta dov'è. */
export async function openPdfFloating(id, back = '') {
  const w = await pdfWindow();
  if (w) await renderPdf(w.document.body, id, back, w);
}

/** Pulsante "apri in una finestra mobile" per una riga dell'elenco dei PDF (solo dove si può). */
export const floatPdfButton = (p, back = '', after = null) => (pipSupported()
  ? h('button', { type: 'button', class: 'btn ghost sq pip-btn pdf-float', title: t('Apri in una finestra mobile'), 'aria-label': t('Apri «{nome}» in una finestra mobile', { nome: p.name }),
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); openPdfFloating(p.id, back); after?.(); } }, conditionIcon('finestra'))
  : null);

// floatWin: il lettore nasce già nella finestra mobile (root = il suo body)
export async function renderPdf(root, id, back = '', floatWin = null) {
  const backHref = `#/${back}`;
  const info = await getPdf(id).catch(() => null);
  if (!info) { toast(t('PDF non trovato'), 'error'); if (floatWin) floatWin.close(); else location.hash = backHref; return; }
  (floatWin?.document || document).title = `${info.name} · ${t('RPG Sheets')}`;

  let doc = null;
  let page = Math.max(1, info.page || 1);
  let zoom = 1;
  let task = null; // disegno in corso (si annulla se si cambia pagina)
  let vpNow = null; // misure della pagina disegnata (per i riquadri della ricerca)
  let fitPage = false; // "pagina intera": lo zoom segue l'altezza dello schermo

  // stage = riquadro che scorre (in su, in giù e di lato); leaf = il foglio, grande quanto dice lo zoom
  const leaf = h('div', { class: 'pdfv-sheet' });
  const sheet = h('div', { class: 'pdfv-page' }, leaf);
  const stage = h('div', { class: 'pdfv-stage', tabindex: '-1' },
    h('div', { class: 'muted pdfv-wait' }, h('span', { class: 'pdfv-spin', 'aria-hidden': 'true' }), h('span', {}, t('Apro il PDF…'))));
  const label = h('button', { type: 'button', class: 'pdfv-num', title: t('Vai alla pagina…'), onclick: () => askPage() });
  const slider = h('input', { type: 'range', class: 'pdfv-slider', min: 1, max: 1, value: 1, 'aria-label': t('Pagina'),
    oninput: (e) => { label.textContent = `${e.target.value} / ${doc?.numPages || '?'}`; fillSlider(); },
    onchange: (e) => go(Number(e.target.value)) });
  const prev = h('button', { type: 'button', class: 'btn ghost sq pdfv-nav', title: t('Pagina precedente'), 'aria-label': t('Pagina precedente'), onclick: () => go(page - 1) }, icon('back'));
  const next = h('button', { type: 'button', class: 'btn ghost sq pdfv-nav', title: t('Pagina successiva'), 'aria-label': t('Pagina successiva'), onclick: () => go(page + 1) }, icon('fwd'));
  const zoomBtn = (dir) => h('button', { type: 'button', class: 'btn ghost sq', title: dir > 0 ? t('Ingrandisci') : t('Rimpicciolisci'), 'aria-label': dir > 0 ? t('Ingrandisci') : t('Rimpicciolisci'),
    onclick: () => setZoom(zoom * (dir > 0 ? 1.25 : 0.8)) }, icon(dir > 0 ? 'zoomin' : 'zoomout'));
  const zoomOut = zoomBtn(-1);
  const zoomIn = zoomBtn(1);
  // percentuale dello zoom: un tocco passa dalla larghezza dello schermo alla pagina intera e viceversa
  const zoomLbl = h('button', { type: 'button', class: 'pdfv-zoom', onclick: () => (fitPage || zoom !== 1 ? setZoom(1) : showWhole()) }, '100%');
  // la parte già letta del cursore è colorata
  const fillSlider = () => slider.style.setProperty('--done', `${slider.max > 1 ? ((slider.value - 1) / (slider.max - 1)) * 100 : 100}%`);

  // ---- barra della ricerca (sotto la barra in alto) ----
  const findInput = h('input', { class: 'input pdfv-find-input', type: 'search', placeholder: t('Cerca nel PDF'), 'aria-label': t('Cerca nel PDF'), enterkeyhint: 'search' });
  const findInfo = h('span', { class: 'pdfv-find-info muted' });
  const findPrev = h('button', { type: 'button', class: 'btn ghost sq', title: t('Risultato precedente'), 'aria-label': t('Risultato precedente'), disabled: true, onclick: () => step(-1) }, icon('up'));
  const findNext = h('button', { type: 'button', class: 'btn ghost sq', title: t('Risultato successivo'), 'aria-label': t('Risultato successivo'), disabled: true, onclick: () => step(1) }, icon('down'));
  const findBar = h('div', { class: 'pdfv-find', hidden: true }, findInput, findInfo, findPrev, findNext,
    h('button', { type: 'button', class: 'btn ghost sq', title: t('Chiudi la ricerca'), 'aria-label': t('Chiudi la ricerca'), onclick: () => toggleFind(false) }, icon('x')));
  const pipBtn = pipSupported() ? h('button', { type: 'button', class: 'btn ghost sq pip-btn', title: t('Finestra mobile: il PDF resta sopra le altre finestre'), 'aria-label': t('Finestra mobile'), onclick: () => togglePip() }, conditionIcon('finestra')) : null;
  const findBtn = h('button', { type: 'button', class: 'btn ghost sq', title: t('Cerca nel PDF'), 'aria-label': t('Cerca nel PDF'), onclick: () => toggleFind() }, icon('search'));

  const header = h('header', { class: 'topbar pdfv-top' },
    h('a', { href: backHref, class: 'btn ghost sq pdfv-back', title: t('Indietro'), 'aria-label': t('Indietro') }, icon('back')),
    h('h1', { class: 'pdfv-title' }, info.name),
    h('div', { class: 'topbar-actions' }, pipBtn, findBtn),
    findBar);
  const bar = h('nav', { class: 'pdfv-bar', 'aria-label': t('Comandi del PDF') },
    slider,
    h('div', { class: 'pdfv-group' }, prev, label, next),
    h('div', { class: 'pdfv-group pdfv-zooms' }, zoomOut, zoomLbl, zoomIn));
  const shell = h('div', { class: 'pdfv-shell' }, h('main', { class: 'pdfv' }, stage), header, bar);
  root.append(shell);
  // il foglio passa sotto le due barre: lo spazio in alto e in basso segue la loro altezza
  const measureBars = () => {
    shell.style.setProperty('--pdfv-top', `${header.offsetHeight}px`);
    shell.style.setProperty('--pdfv-bottom', `${Math.max(0, shell.clientHeight - bar.offsetTop)}px`);
  };
  // un tocco sulla pagina nasconde le barre (resta solo il PDF), un altro le riporta
  const setBare = (on) => shell.classList.toggle('bare', on);

  // ---- misure e disegno della pagina ----
  let base = null; // misure della pagina mostrata, a grandezza naturale
  const fitWidth = () => {
    const cs = getComputedStyle(sheet);
    return Math.max(80, Math.min(stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), MAX_WIDTH));
  };
  const wholeZoom = () => {
    const cs = getComputedStyle(sheet);
    const room = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    return clampZoom(Math.min(1, room / (base.height * (fitWidth() / base.width))));
  };
  const clampZoom = (z) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
  // dà subito al foglio la grandezza giusta: la tela già disegnata si stira, poi draw() la rifà nitida
  const size = () => {
    if (!base) return;
    if (fitPage) zoom = wholeZoom();
    const w = fitWidth() * zoom;
    leaf.style.width = `${w}px`;
    leaf.style.height = `${(w * base.height) / base.width}px`;
    leaf.style.setProperty('--total-scale-factor', w / base.width); // il testo selezionabile segue lo zoom
    zoomLbl.textContent = `${Math.round(zoom * 100)}%`;
    zoomLbl.title = fitPage || zoom !== 1 ? t('Adatta alla larghezza') : t('Pagina intera');
    zoomLbl.setAttribute('aria-label', `${zoomLbl.textContent} · ${zoomLbl.title}`);
    zoomOut.disabled = zoom <= ZOOM_MIN + 0.001;
    zoomIn.disabled = zoom >= ZOOM_MAX - 0.001;
    shell.classList.toggle('can-pan', stage.scrollWidth > stage.clientWidth + 1 || stage.scrollHeight > stage.clientHeight + 1);
  };
  const draw = async (turn = 0) => {
    if (!doc) return;
    clearTimeout(drawTimer);
    task?.cancel();
    const drawing = page;
    const p = await doc.getPage(page);
    if (drawing !== page) return;
    const b = p.getViewport({ scale: 1 });
    if (turn || !base) { base = b; if (fitPage) zoom = wholeZoom(); }
    const vp = p.getViewport({ scale: (fitWidth() * zoom) / b.width });
    const ratio = Math.min((stage.ownerDocument.defaultView || window).devicePixelRatio || 1, 3, Math.sqrt(MAX_PIXELS / (vp.width * vp.height)));
    // tela nuova a ogni disegno: quella vecchia resta visibile finché la nuova non è pronta
    const cv = h('canvas', { class: `pdfv-canvas${turn ? ` turn-${turn > 0 ? 'next' : 'prev'}` : ''}` });
    cv.width = Math.max(1, Math.floor(vp.width * ratio));
    cv.height = Math.max(1, Math.floor(vp.height * ratio));
    task?.cancel();
    const mine = task = p.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null });
    try { await mine.promise; } catch (e) { if (e?.name === 'RenderingCancelledException') return; throw e; }
    if (drawing !== page || mine !== task) return;
    const text = await textLayer(p, drawing).catch(() => null); // senza testo la pagina si legge lo stesso
    if (drawing !== page || mine !== task) return;
    vpNow = vp;
    leaf.replaceChildren(cv, ...(text ? [text] : []), marks());
    size();
  };
  // testo trasparente sopra la tela, per selezionarlo e copiarlo: si fa una volta per pagina
  // (con lo zoom resta lo stesso, cambia solo la scala)
  let textDiv = null;
  let textPage = 0;
  const textLayer = async (p, n) => {
    if (textDiv && textPage === n) return textDiv;
    const { TextLayer } = await pdfjs();
    const { tc } = await pageText(n);
    const div = h('div', { class: 'pdfv-text' });
    await new TextLayer({ textContentSource: tc, container: div, viewport: p.getViewport({ scale: 1 }) }).render();
    textDiv = div; textPage = n;
    return div;
  };
  // c'è del testo selezionato nella pagina? (allora i tocchi non cambiano pagina né nascondono le barre)
  const selecting = () => { const sel = stage.ownerDocument.getSelection(); return !!sel && !sel.isCollapsed && !!textDiv?.contains(sel.anchorNode); };
  let drawTimer = 0;
  const drawSoon = () => { clearTimeout(drawTimer); drawTimer = setTimeout(() => draw().catch((e) => toast(e.message, 'error')), 160); };
  const show = () => {
    label.textContent = `${page} / ${doc.numPages}`;
    slider.value = page;
    fillSlider();
    prev.disabled = page <= 1;
    next.disabled = page >= doc.numPages;
  };
  let saveTimer = 0;
  const go = (n, { keepScroll = false } = {}) => {
    if (!doc) return Promise.resolve();
    const to = Math.max(1, Math.min(doc.numPages, Math.round(n) || 1));
    if (to === page) { show(); return Promise.resolve(); }
    const turn = to > page ? 1 : -1;
    page = to;
    show();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => updatePdf(id, { page, opened: Date.now() }).catch(() => {}), 400);
    return draw(turn).then(() => { if (!keepScroll && page === to) stage.scrollTo({ top: 0, left: 0 }); }).catch((e) => toast(e.message, 'error'));
  };
  // ---- zoom attorno a un punto ----
  // punto dello schermo → punto del foglio (frazioni 0–1), e il contrario spostando lo scorrimento:
  // così quello che sta sotto le dita o il puntatore resta fermo mentre la pagina cresce
  const spotAt = (x, y) => {
    const b = leaf.getBoundingClientRect();
    return { fx: (x - b.left) / (b.width || 1), fy: (y - b.top) / (b.height || 1) };
  };
  const keepSpot = ({ fx, fy }, x, y) => {
    const b = leaf.getBoundingClientRect();
    stage.scrollLeft += b.left + fx * b.width - x;
    stage.scrollTop += b.top + fy * b.height - y;
  };
  const middle = () => { const b = stage.getBoundingClientRect(); return [b.left + stage.clientWidth / 2, b.top + stage.clientHeight / 2]; };
  const setZoom = (z, x, y, spot) => {
    if (!base) return;
    if (x === undefined) [x, y] = middle();
    const at = spot || spotAt(x, y);
    fitPage = false;
    zoom = clampZoom(z);
    if (!spot && Math.abs(zoom - 1) < 0.015) zoom = 1;
    size();
    keepSpot(at, x, y);
    drawSoon();
  };
  const showWhole = () => { if (!base) return; fitPage = true; size(); stage.scrollTo({ top: 0, left: 0 }); drawSoon(); };
  // doppio tocco o doppio clic: ingrandisce lì, o torna alla larghezza dello schermo
  const tapZoom = (x, y) => setZoom(zoom > 1.05 ? 1 : ZOOM_TAP, x, y);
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
    const out = { str: fold(str), items, tc };
    texts.set(n, out);
    return out;
  };
  // riquadri della pagina disegnata: tutti i risultati, quello attuale più marcato
  const marks = () => {
    const layer = h('div', { class: 'pdfv-marks' });
    const txt = texts.get(page);
    if (!vpNow || !hits.length || !txt) return layer;
    const { width: W, height: H } = vpNow;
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
          // in percentuale: seguono il foglio anche mentre si ingrandisce
          style: `left:${(Math.min(r[0], r[2]) / W) * 100}%;top:${(Math.min(r[1], r[3]) / H) * 100}%;width:${(Math.abs(r[2] - r[0]) / W) * 100}%;height:${(Math.abs(r[3] - r[1]) / H) * 100}%`,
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
    if (open) setBare(false);
    findBtn.classList.toggle('on', open);
    if (open) { findInput.focus(); findInput.select(); return; }
    searchId++; hits = []; cur = -1; searched = ''; findInput.value = ''; findInfo.textContent = '';
    findPrev.disabled = findNext.disabled = true;
    refreshMarks();
  };

  // ---- gesti sullo schermo: pizzico, scorrere di lato per cambiare pagina, tocco e doppio tocco ----
  let touch = null;
  let lastTouch = 0; // i telefoni mandano anche clic finti dopo un tocco: si ignorano
  let tapTimer = 0;
  let lastTap = null;
  const two = (e) => {
    const [a, b] = e.touches;
    return { d: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
  };
  stage.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2 && base) {
      const m = two(e);
      clearTimeout(tapTimer); lastTap = null;
      touch = { pinch: m.d, z0: zoom, spot: spotAt(m.x, m.y) };
    } else if (e.touches.length === 1) {
      touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, sx: stage.scrollLeft, t: Date.now(), sel: selecting() };
    }
  }, { passive: true });
  // le due dita possono anche spostarsi insieme: la pagina le segue
  stage.addEventListener('touchmove', (e) => {
    if (!touch?.pinch || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const m = two(e);
    setZoom(touch.z0 * (m.d / touch.pinch), m.x, m.y, touch.spot);
  }, { passive: false });
  const endTouch = (e) => {
    lastTouch = Date.now();
    if (!touch) return;
    if (touch.pinch) { // finito il pizzico: un dito rimasto giù non deve cambiare pagina
      if (e.touches.length < 2) { touch = null; if (Math.abs(zoom - 1) < 0.04) setZoom(1); }
      return;
    }
    const { x, y, sx, t: t0, sel } = touch;
    touch = null;
    if (e.type === 'touchcancel') return; // era uno scorrimento
    if (sel || selecting()) return; // si sta selezionando del testo (o il tocco toglie la selezione)
    const tc = e.changedTouches[0];
    const dx = tc.clientX - x;
    const dy = tc.clientY - y;
    const ms = Date.now() - t0;
    if (Math.hypot(dx, dy) < 10 && ms < 300) {
      if (lastTap && Date.now() - lastTap.t < 300 && Math.hypot(tc.clientX - lastTap.x, tc.clientY - lastTap.y) < 40) {
        clearTimeout(tapTimer); lastTap = null;
        tapZoom(tc.clientX, tc.clientY);
      } else {
        lastTap = { x: tc.clientX, y: tc.clientY, t: Date.now() };
        tapTimer = setTimeout(() => { lastTap = null; if (findBar.hidden) setBare(!shell.classList.contains('bare')); }, 300);
      }
      return;
    }
    // con la pagina ingrandita, si cambia pagina solo se non c'era altro da scorrere di lato
    const atEdge = stage.scrollWidth <= stage.clientWidth + 1
      || ((dx < 0 ? stage.scrollLeft + stage.clientWidth >= stage.scrollWidth - 2 : stage.scrollLeft <= 1) && Math.abs(sx - stage.scrollLeft) < 2);
    if (atEdge && Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx) * 0.6 && ms < 800) go(page + (dx < 0 ? 1 : -1));
  };
  stage.addEventListener('touchend', endTouch);
  stage.addEventListener('touchcancel', endTouch);

  // ---- computer: pizzico sul trackpad (arriva come Ctrl+rotella), Ctrl/⌘+rotella, trascinamento ----
  shell.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); // altrimenti il browser ingrandisce tutta l'app
    const d = Math.max(-25, Math.min(25, e.deltaY * (e.deltaMode ? 16 : 1)));
    setZoom(zoom * Math.exp(-d * 0.01), e.clientX, e.clientY);
  }, { passive: false });
  // Safari sul Mac usa eventi suoi per il pizzico (sul telefono bastano quelli delle dita)
  let gesture = null;
  shell.addEventListener('gesturestart', (e) => {
    e.preventDefault();
    gesture = touch || !base ? null : { z0: zoom, spot: spotAt(e.clientX, e.clientY) };
  }, { passive: false });
  shell.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    if (gesture && !touch) setZoom(gesture.z0 * e.scale, e.clientX, e.clientY, gesture.spot);
  }, { passive: false });
  shell.addEventListener('gestureend', (e) => { e.preventDefault(); gesture = null; }, { passive: false });
  // col mouse la pagina ingrandita si prende e si sposta
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    const b = stage.getBoundingClientRect();
    if (e.pointerType !== 'mouse' || e.button !== 0 || !shell.classList.contains('can-pan')) return;
    if (e.target.closest?.('.pdfv-text span')) return; // sulle parole il mouse seleziona il testo
    if (e.clientX - b.left >= stage.clientWidth || e.clientY - b.top >= stage.clientHeight) return; // barre di scorrimento
    drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop };
    stage.setPointerCapture(e.pointerId);
    shell.classList.add('panning');
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    stage.scrollLeft = drag.l - (e.clientX - drag.x);
    stage.scrollTop = drag.t - (e.clientY - drag.y);
  });
  const endDrag = () => { drag = null; shell.classList.remove('panning'); };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  // doppio clic: sulle parole seleziona la parola, altrove ingrandisce
  stage.addEventListener('dblclick', (e) => { if (Date.now() - lastTouch > 800 && !e.target.closest?.('.pdfv-text span')) tapZoom(e.clientX, e.clientY); });

  // tastiera: frecce e pagina su/giù, Ctrl/⌘+F per cercare (si toglie da sola lasciando il lettore)
  const onKey = (e) => {
    if (!stage.isConnected) { e.currentTarget.removeEventListener('keydown', onKey); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFind(true); return; }
    if (e.target.closest?.('input, textarea, dialog')) return;
    // Ctrl/⌘+A seleziona il testo della pagina, non tutta l'app
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && textDiv?.isConnected) { e.preventDefault(); textDiv.ownerDocument.getSelection().selectAllChildren(textDiv); return; }
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(page + 1); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(page - 1); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '+' || e.key === '=') setZoom(zoom * 1.25);
    if (e.key === '-') setZoom(zoom * 0.8);
    if (e.key === '0') setZoom(1);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); stage.scrollBy({ top: e.key === 'ArrowDown' ? 80 : -80 }); }
    if (e.key === ' ' && !e.target.closest?.('button, a')) { e.preventDefault(); stage.scrollBy({ top: stage.clientHeight * (e.shiftKey ? -0.8 : 0.8), behavior: 'smooth' }); }
  };
  let keyDoc = document; // chi riceve la tastiera: la pagina o la finestra mobile
  keyDoc.addEventListener('keydown', onKey);

  // ---- finestra mobile (Document Picture-in-Picture): il lettore si sposta lì così com'è ----
  let pipWin = null;
  const togglePip = async () => {
    if (pipWin) { // dalla finestra: il PDF torna nella pagina, alla stessa pagina
      clearTimeout(saveTimer);
      await updatePdf(id, { page, opened: Date.now() }).catch(() => {});
      location.hash = pdfHref(id, back);
      pipWin.close();
      return;
    }
    const w = await pdfWindow();
    if (!w) return;
    attach(w);
    location.hash = backHref; // la pagina torna alla scheda (o alla home)
  };
  // il lettore passa (o nasce) nella finestra mobile w
  const attach = (w) => {
    const d = w.document;
    keyDoc.removeEventListener('keydown', onKey);
    keyDoc = d;
    d.addEventListener('keydown', onKey);
    pipWin = w;
    shell.classList.add('floating');
    pipBtn.title = t('Riporta il PDF nella pagina');
    pipBtn.setAttribute('aria-label', pipBtn.title);
    d.body.append(shell);
    // chiusa la finestra (anche con la sua X) si libera la memoria del documento
    w.addEventListener('pagehide', () => {
      setUiDoc(null);
      if (pipWin !== w) return;
      pipWin = null; searchId++;
      try { removeEventListener('hashchange', leave); } catch { /* il PDF non si era aperto */ }
      closeDocument(doc);
    });
    measureBars(); size(); drawSoon();
    stage.focus({ preventScroll: true });
  };
  if (floatWin) attach(floatWin);
  // girando il telefono o allargando la finestra la pagina si adatta e si ridisegna
  let dims = '';
  const ro = new ResizeObserver(() => {
    if (!stage.isConnected) { ro.disconnect(); return; }
    measureBars();
    const now = `${stage.clientWidth}x${fitPage ? stage.clientHeight : 0}`;
    if (now === dims) return;
    dims = now;
    size();
    drawSoon();
  });
  measureBars();
  for (const el of [header, bar]) ro.observe(el);

  // ---- apertura ----
  try {
    const file = await getPdfFile(id);
    if (!file) throw new Error(t('Il file del PDF non c\'è più in questo browser.'));
    doc = await openDocument(file);
  } catch (e) {
    stage.replaceChildren(h('div', { class: 'muted pdfv-wait' }, icon('alert'), h('span', {}, e.message || t('Il PDF non si apre.'))));
    return;
  }
  if (!stage.isConnected) { closeDocument(doc); return; } // si è già tornati indietro
  page = Math.min(page, doc.numPages);
  slider.max = doc.numPages;
  stage.replaceChildren(sheet);
  show();
  dims = `${stage.clientWidth}x0`;
  await draw().catch((e) => toast(e.message, 'error'));
  ro.observe(stage);
  stage.focus({ preventScroll: true });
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
  // nella finestra mobile: la scheda resta lì sotto, e questo elenco si chiude
  const close = () => body.closest('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true }));
  const upload = async () => {
    const file = await pickFile('application/pdf,.pdf');
    if (!file) return;
    toast(t('Carico «{nome}»…', { nome: file.name }));
    try { const p = await addPdf(file); toast(t('PDF caricato'), 'ok'); open(p.id); } catch (e) { toast(e.message, 'error', 6000); }
  };
  const body = h('div', { class: 'pdf-pick' },
    items.length ? null : h('p', { class: 'muted' }, t('Nessun PDF caricato: aggiungi manuali, regole della casa o mappe per averli a portata di mano.')),
    h('div', { class: 'pdf-list' },
      ...items.map((p) => h('div', { class: 'pdf-row' },
        h('button', { type: 'button', class: 'pdf-link', onclick: () => open(p.id) }, ...pdfRowContent(p)),
        floatPdfButton(p, back, () => close()))),
      h('button', { type: 'button', class: 'pdf-add', onclick: upload }, icon('upload'), h('span', {}, t('Carica PDF')))));
  return modal({ title: t('Manuali e PDF'), body, actions: [{ label: t('Chiudi'), value: null }], outside: true });
}
