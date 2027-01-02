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
import { t } from '../i18n.js';
import { getPdf, getPdfFile, updatePdf, openDocument, closeDocument, listPdfs, addPdf, fmtSize, ensureThumb, pdfjs, THUMB_W, replacePdf, checkPdf, SMALL_MEMORY } from '../pdfs.js';

const ZOOM_MIN = 0.25; // sotto il 100% la pagina intera sta nello schermo anche se è lunga
const ZOOM_MAX = 5;
const SPREAD_MIN = 700; // px: sotto questa larghezza due pagine affiancate non si leggono
const SIDE_OVER = 460; // px: se il lettore è più stretto, la barra delle pagine sta sopra il foglio e si chiude scegliendo
const ZOOM_TAP = 2; // doppio tocco: quanto ingrandisce
const MAX_WIDTH = 920; // su schermi larghi la pagina non diventa enorme

// pixel delle tele (4 byte l'uno): la pagina intera ha un limite, e con lo zoom alto si disegna nitida
// solo la parte che si vede, sopra di lei. Troppa memoria e sul telefono il browser chiude la pagina.
const PAGE_PIXELS = SMALL_MEMORY ? 4e6 : 12e6;
const DETAIL_PIXELS = SMALL_MEMORY ? 4e6 : 12e6;
// Safari tiene la memoria di una tela tolta finché non passa la pulizia: azzerandola la lascia subito
const freeCanvas = (...list) => { for (const c of list) c.width = c.height = 0; };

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

// copertina: la prima pagina, o un'icona
const thumbImg = (src) => h('img', { class: 'pdf-thumb', src, alt: '', loading: 'lazy', decoding: 'async' });
function pdfThumb(p) {
  const box = h('span', { class: 'book-cover', 'aria-hidden': 'true' }, p.thumb ? thumbImg(p.thumb) : icon('file'));
  if (p.thumb) box.classList.add('has-thumb');
  if (p.thumb === undefined || !(p.thumbW >= THUMB_W)) {
    ensureThumb(p.id).then((src) => {
      if (!src || src === p.thumb) return;
      p.thumb = src;
      box.classList.add('has-thumb');
      box.replaceChildren(thumbImg(src));
    }).catch(() => {});
  }
  return box;
}
/** Un PDF nello scaffale (nella home e dentro la scheda): la copertina intera, con la barra di dove si è arrivati, e il nome. */
export const pdfCoverContent = (p) => {
  const cover = pdfThumb(p);
  const at = p.pages > 1 && p.page > 1 ? Math.min(p.page, p.pages) : 0;
  return [
    h('span', { class: 'book-stand' }, h('span', { class: 'book-box' }, cover,
      at ? h('span', { class: 'book-at', style: `--at: ${Math.round((at / p.pages) * 100)}%` }) : null)),
    h('span', { class: 'book-txt' },
      h('strong', { title: p.name }, p.name),
      h('small', {}, at ? t('pagina {n} di {tot}', { n: at, tot: p.pages }) : p.pages === 1 ? t('1 pagina') : t('{n} pagine', { n: p.pages || '?' })),
      h('small', {}, fmtSize(p.size || 0))),
  ];
};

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
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); openPdfFloating(p.id, back); after?.(); } }, icon('pip'))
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
  let spread = !!info.spread; // due pagine affiancate (ogni PDF ricorda la sua scelta)
  let fitPage = spread; // "pagina intera": lo zoom segue l'altezza dello schermo

  // stage = riquadro che scorre (in su, in giù e di lato); leaf = il foglio, grande quanto dice lo zoom
  const leaf = h('div', { class: 'pdfv-sheet' });
  const sheet = h('div', { class: 'pdfv-page' }, leaf);
  const stage = h('div', { class: 'pdfv-stage', tabindex: '-1' },
    h('div', { class: 'muted pdfv-wait' }, h('span', { class: 'pdfv-spin', 'aria-hidden': 'true' }), h('span', {}, t('Apro il PDF…'))));
  const label = h('button', { type: 'button', class: 'pdfv-num', title: t('Vai alla pagina…'), onclick: () => askPage() });
  const slider = h('input', { type: 'range', class: 'pdfv-slider', min: 1, max: 1, value: 1, 'aria-label': t('Pagina'),
    oninput: (e) => { label.textContent = `${e.target.value} / ${doc?.numPages || '?'}`; fillSlider(); },
    onchange: (e) => go(Number(e.target.value)) });
  const prev = h('button', { type: 'button', class: 'btn ghost sq pdfv-nav', title: t('Pagina precedente'), 'aria-label': t('Pagina precedente'), onclick: () => prevPage() }, icon('back'));
  const next = h('button', { type: 'button', class: 'btn ghost sq pdfv-nav', title: t('Pagina successiva'), 'aria-label': t('Pagina successiva'), onclick: () => nextPage() }, icon('fwd'));
  const zoomBtn = (dir) => h('button', { type: 'button', class: 'btn ghost sq', title: dir > 0 ? t('Ingrandisci') : t('Rimpicciolisci'), 'aria-label': dir > 0 ? t('Ingrandisci') : t('Rimpicciolisci'),
    onclick: () => setZoom(zoom * (dir > 0 ? 1.25 : 0.8)) }, icon(dir > 0 ? 'zoomin' : 'zoomout'));
  const zoomOut = zoomBtn(-1);
  const zoomIn = zoomBtn(1);
  // percentuale dello zoom: un tocco passa dalla larghezza dello schermo alla pagina intera e viceversa
  const zoomLbl = h('button', { type: 'button', class: 'pdfv-zoom', onclick: () => (fitPage || zoom !== 1 ? setZoom(1) : showWhole()) }, '100%');
  // la parte già letta del cursore è colorata
  const fillSlider = () => slider.style.setProperty('--done', `${slider.max > 1 ? ((slider.value - 1) / (slider.max - 1)) * 100 : 100}%`);

  let pipWin = null; // finestra mobile in cui sta il lettore, se c'è

  // ---- barra laterale con le pagine in piccolo ----
  // Le miniature sono tutte alte uguali, così si sa subito quali si vedono: si disegnano solo quelle,
  // una alla volta, e le più lontane si buttano (un manuale può avere centinaia di pagine).
  const side = h('aside', { class: 'pdfv-side-list', hidden: true, 'aria-label': t('Pagine') });
  let thumbs = []; // { btn, cv } per pagina
  let sideBusy = false;
  let sideTimer = 0;
  const buildSide = async () => {
    const v = (await doc.getPage(1)).getViewport({ scale: 1 });
    side.style.setProperty('--ratio', `${v.width} / ${Math.min(v.height, v.width * 2)}`);
    thumbs = Array.from({ length: doc.numPages }, (_, i) => ({ cv: null, btn: h('button', { type: 'button', class: 'pdfv-thumb', 'aria-label': t('Pagina {n}', { n: i + 1 }),
      onclick: () => { go(i + 1); if (shell.classList.contains('side-over')) toggleSide(false); } }, h('span', { class: 'pdfv-thumb-box' }), h('small', {}, String(i + 1))) }));
    side.replaceChildren(...thumbs.map((x) => x.btn));
  };
  const fillSide = async () => {
    if (sideBusy) return;
    sideBusy = true;
    const failed = new Set();
    try {
      while (!side.hidden && side.isConnected && thumbs.length) {
        const step = thumbs.length > 1 ? thumbs[1].btn.offsetTop - thumbs[0].btn.offsetTop : side.clientHeight;
        const mid = (side.scrollTop + side.clientHeight / 2) / step;
        const near = Math.ceil(side.clientHeight / step / 2) + 2;
        // la prossima da disegnare è la più vicina al centro
        const i = thumbs.map((x, k) => k).filter((k) => !thumbs[k].cv && !failed.has(k) && Math.abs(k + 0.5 - mid) <= near).sort((a, b) => Math.abs(a + 0.5 - mid) - Math.abs(b + 0.5 - mid))[0];
        if (i === undefined) break;
        thumbs.forEach((x, k) => { if (x.cv && Math.abs(k - mid) > near + 30) { x.cv.remove(); x.cv.width = 0; x.cv = null; } });
        try {
          const p = await doc.getPage(i + 1);
          const b = p.getViewport({ scale: 1 });
          const box = thumbs[i].btn.firstChild;
          const dpr = Math.min((side.ownerDocument.defaultView || window).devicePixelRatio || 1, 2);
          const vp = p.getViewport({ scale: Math.min(box.clientWidth / b.width, box.clientHeight / b.height) * dpr });
          const cv = h('canvas', {});
          cv.width = Math.max(1, Math.round(vp.width)); cv.height = Math.max(1, Math.round(vp.height));
          await p.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
          thumbs[i].cv = cv;
          box.replaceChildren(cv);
          if (!shown().includes(i + 1)) p.cleanup();
        } catch { failed.add(i); /* pagina rovinata (o documento chiuso): resta bianca */ }
      }
    } finally { sideBusy = false; }
  };
  side.addEventListener('scroll', () => { clearTimeout(sideTimer); sideTimer = setTimeout(fillSide, 80); }, { passive: true });
  // la pagina aperta è evidenziata e sempre in vista
  const markSide = () => {
    const now = shown();
    thumbs.forEach((x, i) => { const on = now.includes(i + 1); x.btn.classList.toggle('cur', on); if (on) x.btn.setAttribute('aria-current', 'page'); else x.btn.removeAttribute('aria-current'); });
    const el = thumbs[page - 1]?.btn;
    if (side.hidden || !el) return;
    if (el.offsetTop < side.scrollTop || el.offsetTop + el.offsetHeight > side.scrollTop + side.clientHeight) side.scrollTop = el.offsetTop - (side.clientHeight - el.offsetHeight) / 2;
  };
  const toggleSide = async (open = side.hidden, save = true) => {
    if (!doc) return;
    if (open && !thumbs.length) await buildSide();
    side.hidden = !open;
    shell.classList.toggle('side-open', open);
    sideBtn.classList.toggle('on', open);
    sideBtn.setAttribute('aria-pressed', String(open));
    if (save && !shell.classList.contains('side-over')) updatePdf(id, { side: open }).catch(() => {});
    refit();
    if (open) { markSide(); fillSide(); }
  };

  // ---- barra della ricerca (sotto la barra in alto) ----
  const findInput = h('input', { class: 'input pdfv-find-input', type: 'search', placeholder: t('Cerca nel PDF'), 'aria-label': t('Cerca nel PDF'), enterkeyhint: 'search' });
  const findInfo = h('span', { class: 'pdfv-find-info muted' });
  const findPrev = h('button', { type: 'button', class: 'btn ghost sq', title: t('Risultato precedente'), 'aria-label': t('Risultato precedente'), disabled: true, onclick: () => step(-1) }, icon('up'));
  const findNext = h('button', { type: 'button', class: 'btn ghost sq', title: t('Risultato successivo'), 'aria-label': t('Risultato successivo'), disabled: true, onclick: () => step(1) }, icon('down'));
  const findBar = h('div', { class: 'pdfv-find', hidden: true }, findInput, findInfo, findPrev, findNext,
    h('button', { type: 'button', class: 'btn ghost sq', title: t('Chiudi la ricerca'), 'aria-label': t('Chiudi la ricerca'), onclick: () => toggleFind(false) }, icon('x')));
  const pipBtn = pipSupported() ? h('button', { type: 'button', class: 'btn ghost sq pip-btn', title: t('Finestra mobile: il PDF resta sopra le altre finestre'), 'aria-label': t('Finestra mobile'), onclick: () => togglePip() }, icon('pip')) : null;
  const sideBtn = h('button', { type: 'button', class: 'btn ghost sq pdfv-sidebtn', hidden: true, title: t('Pagine'), 'aria-label': t('Mostra o nascondi le pagine'), onclick: () => toggleSide() }, icon('sidebar'));
  const spreadBtn = h('button', { type: 'button', class: 'btn ghost sq pdfv-spread', hidden: true, title: t('Due pagine affiancate'), 'aria-label': t('Due pagine affiancate'), onclick: () => toggleSpread() }, icon('spread'));
  const findBtn = h('button', { type: 'button', class: 'btn ghost sq', title: t('Cerca nel PDF'), 'aria-label': t('Cerca nel PDF'), onclick: () => toggleFind() }, icon('search'));

  const header = h('header', { class: 'topbar pdfv-top' },
    h('a', { href: backHref, class: 'btn ghost sq pdfv-back', title: t('Indietro'), 'aria-label': t('Indietro') }, icon('back')),
    h('h1', { class: 'pdfv-title' }, info.name),
    h('div', { class: 'topbar-actions' }, sideBtn, spreadBtn, pipBtn, findBtn),
    findBar);
  const bar = h('nav', { class: 'pdfv-bar', 'aria-label': t('Comandi del PDF') },
    slider,
    h('div', { class: 'pdfv-group' }, prev, label, next),
    h('div', { class: 'pdfv-group pdfv-zooms' }, zoomOut, zoomLbl, zoomIn));
  const shell = h('div', { class: 'pdfv-shell' }, h('main', { class: 'pdfv' }, stage), side, header, bar);
  // barra delle pagine sopra il foglio: un tocco fuori la chiude e basta
  const tapOut = (e) => {
    if (e.pointerType === 'touch') return; // col dito ci pensa touchstart
    if (side.hidden || !shell.classList.contains('side-over') || side.contains(e.target) || header.contains(e.target)) return;
    e.stopPropagation(); e.preventDefault();
    toggleSide(false);
  };
  shell.addEventListener('pointerdown', tapOut, true);
  shell.addEventListener('touchstart', tapOut, { capture: true, passive: false });
  root.append(shell);
  // il foglio passa sotto le due barre: lo spazio in alto e in basso segue la loro altezza
  const measureBars = () => {
    sideBtn.hidden = !(doc?.numPages > 1);
    shell.classList.toggle('side-over', shell.clientWidth < SIDE_OVER);
    spreadBtn.hidden = !!pipWin || !(doc?.numPages > 1) || stage.clientWidth < SPREAD_MIN;
    shell.style.setProperty('--pdfv-top', `${header.offsetHeight}px`);
    shell.style.setProperty('--pdfv-bottom', `${Math.max(0, shell.clientHeight - bar.offsetTop)}px`);
  };
  // un tocco sulla pagina nasconde le barre (resta solo il PDF), un altro le riporta
  const setBare = (on) => shell.classList.toggle('bare', on);

  // ---- misure e disegno della pagina ----
  // Due pagine affiancate, come un libro aperto: la copertina da sola, poi 2–3, 4–5…
  // Solo nella pagina (non nella finestra mobile) e se c'è spazio. "page" è sempre quella di sinistra.
  const isSpread = () => spread && !pipWin && doc?.numPages > 1 && stage.clientWidth >= SPREAD_MIN;
  const firstOf = (n) => (isSpread() && n > 1 ? n - (n % 2) : n);
  const shown = () => (isSpread() && page > 1 && page < doc.numPages ? [page, page + 1] : [page]);
  const nextPage = () => go(shown().at(-1) + 1);
  const prevPage = () => go(page - 1);
  const toggleSpread = () => {
    spread = !spread;
    updatePdf(id, { spread }).catch(() => {});
    page = firstOf(page);
    fitPage = spread; // il libro aperto si vede tutto; una pagina sola torna larga come lo schermo
    if (!spread) zoom = 1;
    show();
    draw().then(() => stage.scrollTo({ top: 0, left: 0 })).catch((e) => toast(e.message, 'error'));
  };
  // misure di quello che si vede, a grandezza naturale: { width, height, ks: scala di ogni pagina, full: larghezza del libro aperto }
  let base = null;
  let baseKey = '';
  const fitWidth = () => {
    const cs = getComputedStyle(sheet);
    return Math.max(80, Math.min(stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), MAX_WIDTH * (base.full > base.width || base.ks.length > 1 ? 2 : 1)));
  };
  const fitScale = () => fitWidth() / base.full; // dal PDF allo schermo, con lo zoom al 100%
  const wholeZoom = () => {
    const cs = getComputedStyle(sheet);
    const room = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    return clampZoom(Math.min(1, room / (base.height * fitScale())));
  };
  const clampZoom = (z) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
  // dà subito al foglio la grandezza giusta: la tela già disegnata si stira, poi draw() la rifà nitida
  const size = () => {
    if (!base) return;
    if (fitPage) zoom = wholeZoom();
    const s = fitScale() * zoom;
    leaf.style.width = `${base.width * s}px`;
    leaf.style.height = `${base.height * s}px`;
    [...leaf.children].forEach((el, i) => el.style.setProperty('--total-scale-factor', s * (base.ks[i] || 1))); // il testo selezionabile segue lo zoom
    zoomLbl.textContent = `${Math.round(zoom * 100)}%`;
    zoomLbl.title = fitPage || zoom !== 1 ? t('Adatta alla larghezza') : t('Pagina intera');
    zoomLbl.setAttribute('aria-label', `${zoomLbl.textContent} · ${zoomLbl.title}`);
    zoomOut.disabled = zoom <= ZOOM_MIN + 0.001;
    zoomIn.disabled = zoom >= ZOOM_MAX - 0.001;
    shell.classList.toggle('can-pan', stage.scrollWidth > stage.clientWidth + 1 || stage.scrollHeight > stage.clientHeight + 1);
  };
  let drawId = 0;
  let tasks = []; // disegni in corso (si annullano se si cambia pagina)
  let views = new Map(); // pagina → misure con cui è disegnata (per i riquadri della ricerca)
  const draw = async (turn = 0) => {
    if (!doc) return;
    clearTimeout(drawTimer);
    const my = ++drawId;
    tasks.forEach((x) => x.cancel());
    tasks = [];
    const nums = shown();
    const pages = await Promise.all(nums.map((n) => doc.getPage(n)));
    if (my !== drawId) return;
    const vs = pages.map((p) => p.getViewport({ scale: 1 }));
    const key = `${nums} ${isSpread()}`;
    if (key !== baseKey) { // due pagine di misure diverse si portano alla stessa altezza
      const ks = vs.map((v) => vs[0].height / v.height);
      const width = vs.reduce((w, v, i) => w + v.width * ks[i], 0);
      base = { width, height: vs[0].height, ks, full: isSpread() && nums.length === 1 ? width * 2 : width };
      baseKey = key;
      if (fitPage) zoom = wholeZoom();
    }
    const fresh = new Map();
    const dpr = pixelRatio();
    const wanted = (vp) => Math.min(dpr, Math.sqrt(PAGE_PIXELS / nums.length / (vp.width * vp.height)));
    // stessa pagina, solo un altro zoom: se la tela che c'è basta, si tiene quella
    const scaled = pages.map((p, i) => p.getViewport({ scale: fitScale() * zoom * base.ks[i] }));
    const olds = [...leaf.querySelectorAll('.pdfv-canvas')];
    if (key === drawnKey && olds.length === nums.length && olds.every((c, i) => { const w = scaled[i].width * wanted(scaled[i]); return c.width >= w * 0.97 && c.width <= w * 2.2; })) {
      views = new Map(nums.map((n, i) => [n, scaled[i]]));
      size();
      await detail();
      return;
    }
    const sides = await Promise.all(pages.map(async (p, i) => {
      const vp = scaled[i];
      const ratio = wanted(vp);
      // tela nuova a ogni disegno: quella vecchia resta visibile finché la nuova non è pronta
      const cv = h('canvas', { class: `pdfv-canvas${turn ? ` turn-${turn > 0 ? 'next' : 'prev'}` : ''}` });
      cv.width = Math.max(1, Math.floor(vp.width * ratio));
      cv.height = Math.max(1, Math.floor(vp.height * ratio));
      const task = p.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null });
      tasks.push(task);
      drawn.add(nums[i]);
      try { await task.promise; } catch (e) { freeCanvas(cv); if (e?.name === 'RenderingCancelledException') return null; throw e; }
      if (my !== drawId) { freeCanvas(cv); return null; }
      const text = await textLayer(p, nums[i]).catch(() => null); // senza testo la pagina si legge lo stesso
      fresh.set(nums[i], vp);
      return h('div', { class: 'pdfv-side', style: `width:${((vs[i].width * base.ks[i]) / base.width) * 100}%` }, cv, text);
    }));
    if (my !== drawId || sides.includes(null)) { sides.forEach((el) => el && freeCanvas(...el.querySelectorAll('canvas'))); return; }
    stopDetail();
    views = fresh;
    const gone = [...leaf.querySelectorAll('canvas')];
    sides.forEach((el, i) => el.append(marks(nums[i])));
    leaf.classList.toggle('two', sides.length > 1);
    leaf.replaceChildren(...sides);
    freeCanvas(...gone);
    drawnKey = key;
    for (const n of textDivs.keys()) if (!nums.includes(n)) textDivs.delete(n);
    // le immagini delle pagine già viste si buttano: tornandoci si rileggono
    for (const n of drawn) if (!nums.includes(n)) { drawn.delete(n); doc.getPage(n).then((p) => p.cleanup()).catch(() => {}); }
    size();
    await detail();
  };
  const pixelRatio = () => Math.min((stage.ownerDocument.defaultView || window).devicePixelRatio || 1, 3);
  let drawnKey = ''; // che cosa c'è ora sul foglio
  const drawn = new Set(); // pagine con le immagini in memoria
  // con lo zoom alto: la parte di pagina che si vede, ridisegnata nitida sopra la tela intera
  let detailId = 0;
  let detailTimer = 0;
  let detailTask = null;
  const stopDetail = () => { clearTimeout(detailTimer); detailId++; detailTask?.cancel(); detailTask = null; };
  const detail = async () => {
    stopDetail();
    const my = detailId;
    const dpr = pixelRatio();
    const see = stage.getBoundingClientRect();
    const nums = [...views.keys()];
    for (const [i, el] of [...leaf.children].entries()) {
      const vp = views.get(nums[i]);
      const whole = el.querySelector('.pdfv-canvas');
      const old = el.querySelector('.pdfv-detail');
      if (!vp || !whole) continue;
      const r = el.getBoundingClientRect();
      const x = Math.max(0, see.left - r.left - 40);
      const y = Math.max(0, see.top - r.top - 40);
      const w = Math.min(r.width, see.right - r.left + 40) - x;
      const hgt = Math.min(r.height, see.bottom - r.top + 40) - y;
      if (whole.width >= r.width * dpr * 0.95 || w <= 0 || hgt <= 0) { if (old) { freeCanvas(old); old.remove(); } continue; }
      if (Math.abs(r.width - vp.width) > 2) return; // lo zoom è già cambiato: ci pensa il prossimo disegno
      const ratio = Math.min(dpr, Math.sqrt(DETAIL_PIXELS / (w * hgt)));
      const cv = h('canvas', { class: 'pdfv-detail', style: `left:${(x / r.width) * 100}%;top:${(y / r.height) * 100}%;width:${(w / r.width) * 100}%;height:${(hgt / r.height) * 100}%` });
      cv.width = Math.max(1, Math.round(w * ratio));
      cv.height = Math.max(1, Math.round(hgt * ratio));
      const page1 = await doc.getPage(nums[i]);
      if (my !== detailId) { freeCanvas(cv); return; }
      const task = page1.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: [ratio, 0, 0, ratio, -x * ratio, -y * ratio] });
      detailTask = task;
      try { await task.promise; } catch { freeCanvas(cv); return; } // annullato, o non riuscito: resta la tela intera
      if (my !== detailId) { freeCanvas(cv); return; }
      whole.after(cv);
      if (old) { freeCanvas(old); old.remove(); }
    }
  };
  stage.addEventListener('scroll', () => { clearTimeout(detailTimer); detailTimer = setTimeout(() => detail().catch(() => {}), 140); }, { passive: true });
  // testo trasparente sopra la tela, per selezionarlo e copiarlo: si fa una volta per pagina
  // (con lo zoom resta lo stesso, cambia solo la scala)
  const textDivs = new Map();
  const textLayer = async (p, n) => {
    if (textDivs.has(n)) return textDivs.get(n);
    const { TextLayer } = await pdfjs();
    const { tc } = await pageText(n);
    const div = h('div', { class: 'pdfv-text' });
    await new TextLayer({ textContentSource: tc, container: div, viewport: p.getViewport({ scale: 1 }) }).render();
    textDivs.set(n, div);
    return div;
  };
  // testo copiato: tutto di seguito, senza gli "a capo" della pagina. Il PDF spezza le righe in pezzi
  // staccati: lo spazio si rimette solo dove c'è davvero, e le parole divise a fine riga si riuniscono
  const flatText = (sel) => {
    let out = '';
    let last = null;
    for (const div of leaf.querySelectorAll('.pdfv-text')) {
      const walk = div.ownerDocument.createTreeWalker(div, 4 /* solo testo */);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        let txt = '';
        for (let i = 0; i < sel.rangeCount; i++) {
          const r = sel.getRangeAt(i);
          if (!r.intersectsNode(n)) continue;
          txt += n.data.slice(n === r.startContainer ? r.startOffset : 0, n === r.endContainer ? r.endOffset : undefined);
        }
        if (!txt) continue;
        const box = n.parentElement.getBoundingClientRect();
        if (last) {
          const small = Math.min(box.height, last.height);
          const sameLine = Math.min(box.bottom, last.bottom) - Math.max(box.top, last.top) > small * 0.4 && box.left > last.left;
          if (!sameLine && /\p{L}[-\u00ad\u2010]\s*$/u.test(out) && /^\s*\p{Ll}/u.test(txt)) { out = out.replace(/[-\u00ad\u2010]\s*$/, ''); txt = txt.trimStart(); }
          else if (!sameLine || box.left - last.right > small * 0.12) out += ' ';
        }
        out += txt;
        if (txt.trim()) last = box;
      }
    }
    return out.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();
  };
  stage.addEventListener('copy', (e) => {
    const sel = stage.ownerDocument.getSelection();
    const text = sel && !sel.isCollapsed ? flatText(sel) : '';
    if (!text || !e.clipboardData) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', text);
  });
  // c'è del testo selezionato nella pagina? (allora i tocchi non cambiano pagina né nascondono le barre)
  const selecting = () => { const sel = stage.ownerDocument.getSelection(); return !!sel && !sel.isCollapsed && [...textDivs.values()].some((d) => d.contains(sel.anchorNode)); };
  let drawTimer = 0;
  const drawSoon = () => { clearTimeout(drawTimer); drawTimer = setTimeout(() => draw().catch((e) => toast(e.message, 'error')), 160); };
  const show = () => {
    const now = shown();
    label.textContent = `${now.join('–')} / ${doc.numPages}`;
    spreadBtn.classList.toggle('on', spread);
    spreadBtn.setAttribute('aria-pressed', String(spread));
    slider.value = page;
    fillSlider();
    markSide();
    prev.disabled = page <= 1;
    next.disabled = now.at(-1) >= doc.numPages;
  };
  let saveTimer = 0;
  const go = (n, { keepScroll = false } = {}) => {
    if (!doc) return Promise.resolve();
    const to = firstOf(Math.max(1, Math.min(doc.numPages, Math.round(n) || 1)));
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
  const marks = (n) => {
    const layer = h('div', { class: 'pdfv-marks' });
    const txt = texts.get(n);
    const vp = views.get(n);
    if (!vp || !hits.length || !txt) return layer;
    const { width: W, height: H } = vp;
    hits.forEach((hit, i) => {
      if (hit.page !== n) return;
      for (const { start, end, item } of txt.items) {
        if (end <= hit.start || start >= hit.end) continue;
        const a = textFrac(item.str, Math.max(hit.start, start) - start);
        const b = textFrac(item.str, Math.min(hit.end, end) - start);
        const [, , c, d, x, y] = item.transform;
        const hgt = item.height || Math.hypot(c, d) || 10;
        const w = item.width || 0;
        // dai punti del PDF ai pixel della pagina disegnata (matrice della vista)
        const [m0, m1, m2, m3, m4, m5] = vp.transform;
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
    const nums = [...views.keys()].sort((a, b) => a - b);
    sheet.querySelectorAll('.pdfv-marks').forEach((old, i) => old.replaceWith(marks(nums[i])));
    if (scroll) sheet.querySelector('.pdfv-mark.cur')?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  };
  const infoText = (searching, n) => {
    if (!searched) return '';
    if (hits.length) return `${cur + 1} / ${hits.length}${searching ? '…' : ''}`;
    return searching ? t('Cerco… {n}/{tot}', { n, tot: doc.numPages }) : t('Nessun risultato');
  };
  const showHit = async () => {
    findPrev.disabled = findNext.disabled = hits.length < 2;
    if (!hits[cur]) return;
    if (!shown().includes(hits[cur].page)) await go(hits[cur].page, { keepScroll: true });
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
    if (atEdge && Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx) * 0.6 && ms < 800) (dx < 0 ? nextPage : prevPage)();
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
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && textDivs.size) { e.preventDefault(); leaf.ownerDocument.getSelection().selectAllChildren(leaf); return; }
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); nextPage(); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); prevPage(); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && !side.hidden && shell.classList.contains('side-over')) toggleSide(false);
    if (e.key === '+' || e.key === '=') setZoom(zoom * 1.25);
    if (e.key === '-') setZoom(zoom * 0.8);
    if (e.key === '0') setZoom(1);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); stage.scrollBy({ top: e.key === 'ArrowDown' ? 80 : -80 }); }
    if (e.key === ' ' && !e.target.closest?.('button, a')) { e.preventDefault(); stage.scrollBy({ top: stage.clientHeight * (e.shiftKey ? -0.8 : 0.8), behavior: 'smooth' }); }
  };
  let keyDoc = document; // chi riceve la tastiera: la pagina o la finestra mobile
  keyDoc.addEventListener('keydown', onKey);

  // ---- finestra mobile (Document Picture-in-Picture): il lettore si sposta lì così com'è ----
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
    w.addEventListener('resize', () => refit()); // l'osservatore è della pagina: se è nascosta non se ne accorge
    pipWin = w;
    if (!side.hidden && w.innerWidth < SIDE_OVER) toggleSide(false, false);
    if (spread) { fitPage = false; zoom = 1; } // lì una pagina alla volta
    shell.classList.add('floating');
    if (doc) show();
    pipBtn.title = t('Riporta il PDF nella pagina');
    pipBtn.setAttribute('aria-label', pipBtn.title);
    d.body.append(shell);
    // chiusa la finestra (anche con la sua X) si libera la memoria del documento
    w.addEventListener('pagehide', () => {
      setUiDoc(null);
      if (pipWin !== w) return;
      pipWin = null; searchId++;
      try { removeEventListener('hashchange', leave); } catch { /* il PDF non si era aperto */ }
      closeDocument(doc); stopDetail(); freeCanvas(...shell.querySelectorAll('canvas'));
    });
    measureBars(); size(); drawSoon();
    if (!side.hidden) { markSide(); fillSide(); }
    stage.focus({ preventScroll: true });
  };
  if (floatWin) attach(floatWin);
  // girando il telefono o allargando la finestra la pagina si adatta e si ridisegna
  let dims = '';
  const refit = () => {
    measureBars();
    if (!side.hidden) fillSide();
    const now = `${stage.clientWidth}x${fitPage ? stage.clientHeight : 0}`;
    if (now === dims) return;
    dims = now;
    size();
    if (doc) { page = firstOf(page); show(); } // allargando la finestra possono tornare due pagine
    drawSoon();
  };
  const ro = new ResizeObserver(() => { if (stage.isConnected) refit(); else ro.disconnect(); });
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
  measureBars();
  page = firstOf(page);
  show();
  dims = `${stage.clientWidth}x0`;
  await draw().catch((e) => toast(e.message, 'error'));
  ro.observe(stage);
  ro.observe(side);
  if (info.side && shell.clientWidth >= SIDE_OVER) await toggleSide(true, false);
  stage.focus({ preventScroll: true });
  updatePdf(id, { opened: Date.now(), pages: doc.numPages }).catch(() => {});
  // lasciando il lettore si libera la memoria del documento
  const leave = () => setTimeout(() => { if (!stage.isConnected) { searchId++; closeDocument(doc); stopDetail(); freeCanvas(...shell.querySelectorAll('canvas')); removeEventListener('hashchange', leave); } }, 0);
  addEventListener('hashchange', leave);
}

const ASK_FROM = 1048576; // sotto 1 MB non c'è niente da guadagnare: non si chiede
/** PDF appena caricato: si può comprimerlo subito. */
export async function offerCompress(p) {
  const { canCompress } = await import('../pdf-compress.js');
  if (p.zip || p.size < ASK_FROM || !canCompress()) return;
  const yes = await modal({ cls: 'zip-modal', body: h('div', { class: 'zip', tabindex: '-1', autofocus: true },
    h('p', { class: 'zip-ask' }, t('Vuoi comprimerlo?')),
    h('p', { class: 'muted' }, t('Pesa {peso}. Occuperà meno spazio, con immagini un po\' meno nitide.', { peso: fmtSize(p.size) }))),
  actions: [{ label: t('No'), value: null }, { label: t('Comprimi'), value: 'ok', cls: 'primary' }] });
  if (yes) await compressDialog(p, null, true);
}
/** Comprime un PDF già caricato: parte subito, mostra quanto si è guadagnato e solo allora si sostituisce il file
 *  (direct: appena caricato, l'originale è ancora sul dispositivo, quindi si sostituisce senza chiedere di nuovo). */
export async function compressDialog(p, after, direct = false) {
  const { canCompress, compressPdf } = await import('../pdf-compress.js');
  if (!canCompress()) { toast(t('Questo browser è troppo vecchio per comprimere i PDF.'), 'error', 5000); return; }
  const stop = new AbortController();
  const bar = h('progress', { class: 'zip-bar', max: 1, value: 0, 'aria-label': t('Comprimo il PDF…') });
  const work = h('div', { class: 'zip', tabindex: '-1', autofocus: true }, h('p', {}, t('Comprimo il PDF…')), bar);
  let over = false;
  modal({ body: work, cls: 'zip-modal', actions: [{ label: t('Annulla'), value: null }] }).then(() => { if (!over) stop.abort(); });
  const end = () => { over = true; if (!stop.signal.aborted) work.closest('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true })); };
  let out;
  try {
    const file = await getPdfFile(p.id);
    if (!file) throw new Error(t('Il file del PDF non c\'è più in questo browser.'));
    out = await compressPdf(new Uint8Array(await file.arrayBuffer()), { signal: stop.signal, onProgress: (v) => { bar.value = v * 0.95; } });
    if (stop.signal.aborted) return;
    if (out.blob.size > p.size * 0.95) out = null;
    else if (!await checkPdf(out.blob, p.pages)) throw new Error('check');
  } catch (e) {
    if (stop.signal.aborted) return;
    end();
    toast(e.code === 'locked' ? t('Questo PDF è protetto: non si può comprimere.') : t('Questo PDF non si riesce a comprimere. È rimasto com\'era.'), 'error', 6000);
    return;
  }
  if (stop.signal.aborted) return;
  end();
  if (!out) { toast(t('Questo PDF è già leggero: comprimerlo non servirebbe.'), 'info', 5000); return; }
  const ok = direct || await modal({ cls: 'zip-modal', body: h('div', { class: 'zip', tabindex: '-1', autofocus: true },
    h('p', { class: 'zip-res' }, h('span', {}, fmtSize(p.size)), h('span', { 'aria-hidden': 'true' }, '→'), h('strong', {}, fmtSize(out.blob.size))),
    h('p', { class: 'muted' }, t('Sostituisce il PDF salvato nell\'app.'))),
  actions: [{ label: t('Annulla'), value: null }, { label: t('Sostituisci'), value: 'ok', cls: 'primary' }] });
  if (!ok) return;
  try { await replacePdf(p.id, out.blob); toast(direct ? t('PDF compresso: {prima} → {dopo}', { prima: fmtSize(p.size), dopo: fmtSize(out.blob.size) }) : t('PDF compresso'), 'ok', direct ? 4000 : undefined); } catch (e) { toast(e.message, 'error', 6000); }
  after?.();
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
    try { const p = await addPdf(file); toast(t('PDF caricato'), 'ok'); await offerCompress(p); open(p.id); } catch (e) { toast(e.message, 'error', 6000); }
  };
  const body = h('div', { class: 'pdf-pick' },
    items.length ? null : h('p', { class: 'muted' }, t('Nessun PDF caricato: aggiungi manuali, regole della casa o mappe per averli a portata di mano.')),
    h('div', { class: `shelf${items.length ? '' : ' no-pdf'}` },
      ...items.map((p) => h('article', { class: 'book' },
        h('button', { type: 'button', class: 'book-link', onclick: () => open(p.id) }, ...pdfCoverContent(p)),
        floatPdfButton(p, back, () => close()))),
      h('button', { type: 'button', class: items.length ? 'book-add' : 'pdf-add', onclick: upload }, icon('upload'), h('span', {}, t('Carica PDF')))));
  return modal({ title: t('Manuali e PDF'), body, cls: items.length > 2 ? 'wide' : '', actions: [{ label: t('Chiudi'), value: null }], outside: true });
}
