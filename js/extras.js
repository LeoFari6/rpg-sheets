// Due campi "liberi" della scheda, scelti dal giocatore:
//  - counters: contatori con nome e + / − (frecce, munizioni, cariche, punti di una regola della casa);
//  - companions: compagni ed evocazioni (famigli, cavalcature, forme animali, droni), ognuno con una
//    mini-scheda: foto, valori a scelta della scheda (es. CA e velocità), punti ferita con barra e, sotto,
//    voci richiudibili con descrizione come i privilegi (sensi, linguaggi, azioni…).
//    Più creature uguali (es. tre lupi evocati) stanno nella stessa mini-scheda, con i PF di ognuna.
// Nessun calcolo: si segnano i numeri, il resto si decide al tavolo.
import { h, icon, holdRepeat, modal, confirmDialog, pickFile, toast } from './ui.js';
import { richText, replaceTable, openPortrait, zoomable } from './richtext.js';
import { setImageSize } from './images.js';
import { editFeature, shieldIcon, usesControl, tallyControl } from './sheet-render.js';
import { compressImage, putImage, getImage, newImageId } from './images.js';
import { cropImage } from './cropper.js';
import { t as tr } from './i18n.js';
import { conditionIcon } from './conditions.js';

const MAX_VAL = 9999;
const MAX_COPIES = 30;
const MAX_USES = 99; // usi di una voce // creature uguali nella stessa mini-scheda
const int = (v, fb = 0) => { const n = Math.floor(Number(String(v ?? '').replace(',', '.'))); return Number.isFinite(n) ? n : fb; };
const clampVal = (v, max) => Math.max(0, Math.min(max ?? MAX_VAL, int(v)));
const field = (text, el, hint) => h('label', { class: 'stack' }, h('span', { class: 'lbl' }, text), el, hint ? h('small', { class: 'hint' }, hint) : null);

/** Un contatore salvato: { nome, val, max } (max null = senza massimo). */
export function normalizeTally(c = {}) {
  const max = c.max === '' || c.max == null ? null : Math.max(1, Math.min(MAX_VAL, int(c.max, 1)));
  return { nome: String(c.nome ?? '').trim() || tr('Contatore'), val: clampVal(c.val, max), max };
}

// compagni delle prime versioni: "attacchi" e "note" erano due testi fissi, ora diventano due voci
const oldEntries = (c) => [['attacchi', 'Attacchi'], ['note', 'Note']]
  .filter(([k]) => typeof c[k] === 'string' && c[k].trim())
  .map(([k, n]) => ({ nome: tr(n), testo: c[k], aperto: true }));

/** Un compagno salvato. `stats` = chiavi dei valori liberi della scheda (es. ca, vel). */
export function normalizeCompanion(c = {}, stats = []) {
  const pfMax = c.pf_max === '' || c.pf_max == null ? null : Math.max(0, Math.min(MAX_VAL, int(c.pf_max)));
  const out = {
    nome: String(c.nome ?? '').trim() || tr('Senza nome'),
    tipo: String(c.tipo ?? '').trim(),
    pf_max: pfMax,
    pf: c.pf == null || c.pf === '' ? null : clampVal(c.pf, pfMax ?? MAX_VAL), // null = al massimo
    // voci come i privilegi: { nome, testo, aperto }
    voci: (Array.isArray(c.voci) ? c.voci : oldEntries(c)).map((v) => {
      // usi della voce, come nei privilegi (es. Soffio 1/1, si recupera con un riposo breve)
      const usi = Math.max(0, Math.min(MAX_USES, int(v?.usi)));
      return {
        nome: String(v?.nome ?? '').trim() || tr('Senza nome'), testo: String(v?.testo ?? ''), aperto: !!v?.aperto,
        usi, usati: Math.max(0, Math.min(usi, int(v?.usati))), ricarica: usi ? String(v?.ricarica ?? '') : '',
        dado: usi && /^d(4|6|8|10|12|20)$/.test(v?.dado) ? v.dado : '',
        // contatore senza massimo (al posto degli usi)
        ...(!usi && v?.conta != null && v.conta !== '' ? { conta: Math.max(0, Math.min(MAX_VAL, int(v.conta))) } : {}),
      };
    }),
    aperto: c.aperto !== false,
  };
  if (c.attiva) out.attiva = true; // forma selvatica assunta in questo momento
  // più creature uguali: i PF di ognuna (null = al massimo). Con una sola si usa "pf".
  if (Array.isArray(c.gruppo) && c.gruppo.length > 1) {
    out.gruppo = c.gruppo.slice(0, MAX_COPIES).map((g) => ({ pf: g?.pf == null || g.pf === '' ? null : clampVal(g.pf, pfMax ?? MAX_VAL) }));
  }
  // foto: piccola immagine ritagliata (data URL); "foto__orig" = ID dell'originale nell'archivio
  // immagini, per ritagliarla di nuovo (il nome in "__orig" la tiene al riparo dalla pulizia dei file)
  if (typeof c.foto === 'string' && c.foto.startsWith('data:image/')) out.foto = c.foto;
  if (out.foto && typeof c.foto__orig === 'string' && /^[\w-]+$/.test(c.foto__orig)) out.foto__orig = c.foto__orig;
  for (const s of stats) out[s.key] = String(c[s.key] ?? '').trim();
  return out;
}

// pulsanti − e + che si ripetono tenendo premuto
const stepBtns = (cls, onStep, name) => [
  holdRepeat(h('button', { type: 'button', class: `btn sq hold ${cls}`, 'aria-label': tr('Diminuisci {nome}', { nome: name }) }, '−'), () => onStep(-1)),
  holdRepeat(h('button', { type: 'button', class: `btn sq hold ${cls}`, 'aria-label': tr('Aumenta {nome}', { nome: name }) }, '+'), () => onStep(1)),
];

// ---- contatori liberi -------------------------------------------------------------
async function editTally(c, isNew) {
  const nome = h('input', { class: 'input', type: 'text', value: isNew ? '' : c.nome, placeholder: tr('es. Frecce, cariche della bacchetta') });
  const val = h('input', { class: 'input num', type: 'number', inputmode: 'numeric', min: 0, value: c.val ?? 0 });
  const max = h('input', { class: 'input num', type: 'number', inputmode: 'numeric', min: 1, value: c.max ?? '', placeholder: '—' });
  const r = await modal({
    title: isNew ? tr('Nuovo contatore') : tr('Modifica: {nome}', { nome: c.nome }),
    body: h('div', { class: 'stack gap' },
      field(tr('Nome'), nome),
      h('div', { class: 'feat-form-row' }, field(tr('Valore'), val), field(tr('Massimo (facoltativo)'), max))),
    actions: [
      isNew ? null : { label: tr('Elimina'), value: 'delete', cls: 'danger' },
      { label: tr('Annulla'), value: null },
      { label: isNew ? tr('Aggiungi') : tr('Salva'), value: 'save', cls: 'primary' },
    ].filter(Boolean),
  });
  if (r === 'delete') return (await confirmDialog(tr('Eliminare il contatore?'), tr('"{nome}" verrà eliminato.', { nome: c.nome }), tr('Elimina'), true)) ? 'delete' : null;
  if (r !== 'save') return null;
  return normalizeTally({ nome: nome.value, val: val.value, max: max.value });
}

// un contatore: nome (tocca per modificare), − valore / massimo +.
// get() = il contatore aggiornato; apply(fn) lo cambia e salva; apply('delete') lo toglie.
function tallyEl(c, get, apply) {
  const input = h('input', {
    type: 'number', inputmode: 'numeric', min: 0, class: 'input ctr-val', value: c.val, 'aria-label': c.nome,
    // largo quanto le cifre: il numero resta al centro, anche con il massimo accanto
    onchange: (e) => apply((x) => { x.val = clampVal(e.target.value, x.max); }),
  });
  const step = (d) => {
    const cur = get();
    if (!cur) return false;
    const n = clampVal(cur.val + d, cur.max);
    if (n === cur.val) return false;
    apply((x) => { x.val = n; });
    return true;
  };
  input.style.setProperty('--d', String(Math.max(1, String(c.val).length)));
  const [minus, plus] = stepBtns('ctr-btn', step, c.nome);
  const full = c.max != null && c.val >= c.max;
  return h('div', { class: `ctr${c.max != null && c.val === 0 ? ' ctr-zero' : ''}${full ? ' ctr-full' : ''}` },
    h('button', {
      type: 'button', class: 'ctr-name', title: tr('Tocca per modificare'),
      onclick: async () => {
        const r = await editTally(get(), false);
        if (r === 'delete') apply('delete');
        else if (r) apply((x) => Object.assign(x, r));
      },
    }, c.nome),
    h('div', { class: 'ctr-row' }, minus,
      h('span', { class: 'ctr-num' }, input, c.max != null ? h('span', { class: 'ctr-max' }, `/ ${c.max}`) : null), plus));
}

export function renderCounters(f, ctx, wrap) {
  const list = () => (Array.isArray(ctx.values[f.key]) ? ctx.values[f.key] : []).map((c) => normalizeTally(c));
  const box = h('div', { class: 'ctrs' });
  const commit = (next) => ctx.set(f.key, next.length ? next : undefined);
  const change = (i, fn) => { const next = list(); fn(next[i], next, i); commit(next); };
  const add = async () => { const c = await editTally({ val: 0, max: null }, true); if (c) commit([...list(), c]); };

  const draw = () => {
    const items = list();
    wrap.hidden = ctx.print && !items.length;
    const sec = wrap.hidden ? wrap.closest('.sec') : null;
    if (sec && ![...sec.querySelectorAll('.f')].some((x) => x !== wrap)) sec.hidden = true; // riquadro tutto suo: vuoto non si stampa
    if (box.ownerDocument.activeElement?.matches?.('.ctr-val') && box.contains(box.ownerDocument.activeElement)) return; // si sta scrivendo un valore
    box.replaceChildren(...items.map((c, i) => tallyEl(c, () => list()[i],
      (fn) => change(i, (x, l, j) => (fn === 'delete' ? l.splice(j, 1) : fn(x))))),
    ctx.print ? '' : h('button', { type: 'button', class: 'ctr-add', onclick: add }, icon('plus'), h('span', {}, tr('Contatore'))));
  };
  ctx.updaters.push(draw);
  wrap.append(box);
}

// ---- compagni ed evocazioni -------------------------------------------------------
// la foto si salva piccola (basta per un tondo): pesa poco nei dati del personaggio
const PHOTO = 200;
const PHOTO_HINT = () => tr('Trascina per spostarla, usa il cursore (o due dita) per lo zoom. Il cerchio mostra come si vedrà accanto al nome del compagno.');
async function shrink(dataUrl) {
  const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = dataUrl; });
  const cv = document.createElement('canvas');
  cv.width = cv.height = PHOTO;
  cv.getContext('2d').drawImage(img, 0, 0, PHOTO, PHOTO);
  return cv.toDataURL('image/jpeg', 0.85);
}
// sceglie un'immagine e la ritaglia: { foto, orig } oppure null
async function choosePhoto() {
  const file = await pickFile('image/*');
  if (!file) return null;
  let url = '';
  try {
    const blob = await compressImage(file, 1600, 0.9);
    url = URL.createObjectURL(blob);
    const cut = await cropImage(url, { hint: PHOTO_HINT() });
    if (!cut) return null;
    let orig = newImageId();
    try { await putImage(orig, blob); } catch { orig = null; /* senza archivio: si ritaglia solo la foto salvata */ }
    return { foto: await shrink(cut), orig };
  } catch (e) { toast(e.message, 'error'); return null; } finally { if (url) URL.revokeObjectURL(url); }
}
async function recropPhoto(foto, orig) {
  let url = '';
  try {
    const blob = orig ? await getImage(orig).catch(() => null) : null;
    url = blob ? URL.createObjectURL(blob) : '';
    const cut = await cropImage(url || foto, { hint: PHOTO_HINT() });
    return cut ? await shrink(cut) : null;
  } catch (e) { toast(e.message, 'error'); return null; } finally { if (url) URL.revokeObjectURL(url); }
}
// tondo con la foto, o con l'iniziale del nome (senza nome: il disegno della sezione, `ico`)
const avatar = (c, cls = 'comp-avatar', ico = 'compagno') => (c.foto
  ? h('img', { class: cls, src: c.foto, alt: '' })
  : h('span', { class: `${cls} comp-avatar-ph`, 'aria-hidden': 'true' }, (c.nome || '').trim().charAt(0).toUpperCase() || conditionIcon(ico) || icon(ico === 'compagno' ? 'paw' : ico))); // (un'icona della libreria, se non c'è il disegno)

// una voce del compagno: stessa finestra dei privilegi (titolo e testo, con tabelle e immagini)
async function editEntry(v, isNew) {
  const r = await editFeature({ nome: v.nome, testo: v.testo, usi: v.usi || 0, usati: v.usati || 0, ricarica: v.ricarica || '', dado: v.dado || '', azione: '', contatori: [], ...(v.conta != null ? { conta: v.conta } : {}) },
    { isNew, simple: true, uses: true, ph: { name: tr('es. Sensi, Linguaggi, Azioni'), text: tr('es. Scurovisione 18 m, Percezione passiva 13…') } });
  if (r === 'delete' || !r) return r;
  return { nome: r.nome, testo: r.testo, usi: r.usi, usati: r.usati, ricarica: r.usi ? r.ricarica : '', dado: r.dado || '', conta: r.conta };
}

// testi della mini-scheda: compagni (normale) o forme selvatiche del druido (variant: 'forms')
const TEXTS = {
  companions: {
    new: 'Nuovo compagno', namePh: 'es. Corvo, Cavallo da guerra', tipoPh: 'es. Famiglio, cavalcatura, evocazione',
    del: 'Eliminare il compagno?', empty: 'Famigli, cavalcature, evocazioni: ognuno con la sua mini-scheda.', add: 'Aggiungi compagno',
  },
  forms: {
    new: 'Nuova forma', namePh: 'es. Lupo, Orso bruno, Ragno gigante', tipoPh: 'es. Bestia media',
    del: 'Eliminare la forma?', empty: 'Le creature in cui ti trasformi: ognuna con la sua mini-scheda. Segna quella che hai assunto.', add: 'Aggiungi forma',
  },
};

async function editCompanion(c, stats, isNew, txt = TEXTS.companions) {
  // foto: si cambia subito nella finestra, si salva con "Salva"
  let foto = c.foto || '';
  let orig = c.foto__orig || '';
  const photoBox = h('div', { class: 'comp-photo-edit' });
  const drawPhoto = () => photoBox.replaceChildren(
    avatar({ foto, nome: nome.value }, 'comp-avatar comp-avatar-lg', txt.ico),
    h('div', { class: 'comp-photo-btns' },
      h('button', { type: 'button', class: 'btn small', onclick: async () => { const r = await choosePhoto(); if (r) { foto = r.foto; orig = r.orig || ''; drawPhoto(); } } },
        icon('image'), h('span', {}, foto ? tr('Cambia foto') : tr('Scegli foto'))),
      foto ? h('button', { type: 'button', class: 'btn ghost sq small', title: tr('Ritaglia'), 'aria-label': tr('Ritaglia'), onclick: async () => { const r = await recropPhoto(foto, orig); if (r) { foto = r; drawPhoto(); } } }, icon('crop')) : null,
      foto ? h('button', { type: 'button', class: 'btn ghost sq small danger', title: tr('Rimuovi foto'), 'aria-label': tr('Rimuovi foto'), onclick: () => { foto = ''; orig = ''; drawPhoto(); } }, icon('trash')) : null));
  const nome = h('input', { class: 'input', type: 'text', value: isNew ? '' : c.nome, placeholder: tr(txt.namePh) });
  const tipo = h('input', { class: 'input', type: 'text', value: c.tipo || '', placeholder: tr(txt.tipoPh) });
  const statInputs = stats.map((s) => [s, h('input', { class: 'input', type: 'text', value: c[s.key] || '', placeholder: s.placeholder ? tr(s.placeholder) : '' })]);
  const pfMax = h('input', { class: 'input num', type: 'number', inputmode: 'numeric', min: 0, value: c.pf_max ?? '', placeholder: '—' });
  // quante creature uguali (solo compagni: una forma è sempre una)
  const many = !txt.forms && !txt.single; // (txt è unito ai testi della scheda: si guarda il segno, non l'oggetto)
  const quanti = many ? h('input', { class: 'input num', type: 'number', inputmode: 'numeric', min: 1, max: MAX_COPIES, value: c.gruppo?.length || 1 }) : null;
  drawPhoto();
  nome.addEventListener('input', () => { if (!foto) drawPhoto(); }); // l'iniziale segue il nome
  const r = await modal({
    title: isNew ? tr(txt.new) : tr('Modifica: {nome}', { nome: c.nome }),
    wide: true,
    body: h('div', { class: 'stack gap' },
      photoBox,
      h('div', { class: 'feat-form-row' }, field(tr('Nome'), nome), field(tr('Tipo'), tipo)),
      h('div', { class: 'feat-form-row' }, ...statInputs.map(([s, el]) => field(tr(s.label), el)), field(tr(txt.hpMax || 'Punti ferita massimi'), pfMax)),
      many ? h('div', { class: 'feat-form-row' }, field(tr('Quante creature'), quanti, tr('Più creature uguali, ognuna con i suoi punti ferita (es. tre lupi evocati).'))) : null,
      h('small', { class: 'hint' }, tr(txt.hint || 'Sensi, linguaggi, azioni e il resto si aggiungono come voci, sotto la mini-scheda.'))),
    actions: [
      isNew ? null : { label: tr('Elimina'), value: 'delete', cls: 'danger' },
      { label: tr('Annulla'), value: null },
      { label: isNew ? tr('Aggiungi') : tr('Salva'), value: 'save', cls: 'primary' },
    ].filter(Boolean),
  });
  if (r === 'delete') return (await confirmDialog(tr(txt.del), tr('"{nome}" verrà eliminato.', { nome: c.nome }), tr('Elimina'), true)) ? 'delete' : null;
  if (r !== 'save') return null;
  const out = { ...c, nome: nome.value, tipo: tipo.value, pf_max: pfMax.value, foto, foto__orig: orig };
  for (const [s, el] of statInputs) out[s.key] = el.value;
  if (many) {
    // le creature che restano tengono i loro PF; quelle nuove arrivano al massimo
    const n = Math.max(1, Math.min(MAX_COPIES, int(quanti.value, 1)));
    const old = c.gruppo || [{ pf: c.pf }];
    if (n > 1) out.gruppo = Array.from({ length: n }, (_, k) => ({ pf: old[k]?.pf ?? null }));
    else { delete out.gruppo; out.pf = old[0].pf; }
  }
  // massimo cambiato: i PF attuali restano dove erano, ma non oltre il nuovo massimo
  return normalizeCompanion(out, stats);
}

export function renderCompanions(f, ctx, wrap) {
  const stats = f.stats || [];
  const forms = f.variant === 'forms';
  // `phIcon` del campo: il disegno nel tondo della foto quando manca (es. il drone in Cyberpunk RED)
  // `texts` del campo: testi propri della scheda (es. esempi di Cyberpunk RED al posto di quelli di D&D)
  const txt = { ...(forms ? TEXTS.forms : TEXTS.companions), ...(f.texts || {}), ico: f.phIcon || (forms ? 'forma' : 'compagno'), forms, single: !!f.single };
  // sezione facoltativa: si attiva dalle impostazioni del personaggio
  // always: mini-schede sempre presenti, senza interruttore (es. i veicoli del Nomad)
  if (!f.always && !ctx.options?.[forms ? 'wildShapes' : 'companions']) { ctx.updaters.push(() => { wrap.closest('.sec')?.remove(); }); return; }
  const list = () => (Array.isArray(ctx.values[f.key]) ? ctx.values[f.key] : []).map((c) => normalizeCompanion(c, stats));
  const box = h('div', { class: 'comps' });
  const commit = (next) => ctx.set(f.key, next.length ? next : undefined);
  const change = (i, fn) => { const next = list(); fn(next[i], next, i); commit(next); };
  const add = async () => { const c = await editCompanion(normalizeCompanion({}, stats), stats, true, txt); if (c) commit([...list(), c]); };

  // PF di una creatura: k = null per la sola, oppure la sua posizione nel gruppo
  const pfOf = (x, k) => { const pf = k == null ? x.pf : x.gruppo?.[k]?.pf; return pf ?? x.pf_max ?? 0; };
  const setPf = (y, k, n) => {
    const v = y.pf_max != null && n >= y.pf_max ? null : n;
    if (k == null) y.pf = v; else if (y.gruppo?.[k]) y.gruppo[k].pf = v;
  };
  // pillola − numero + con la striscia della salute sotto
  const hpPill = (c, i, k, label) => {
    const cur = pfOf(c, k);
    const step = (d) => {
      const x = list()[i];
      if (!x || (k != null && !x.gruppo?.[k])) return false;
      const now = pfOf(x, k);
      const n = Math.max(0, Math.min(x.pf_max ?? MAX_VAL, now + d));
      if (n === now) return false;
      change(i, (y) => setPf(y, k, n));
      return true;
    };
    const [minus, plus] = stepBtns('comp-step', step, tr(txt.hpLong || 'Punti ferita'));
    const pfInput = h('input', {
      // largo quanto le cifre del massimo: la pillola resta uguale con 1, 2 o 3 cifre (righe del gruppo allineate)
      style: { width: `calc(${Math.max(1, String(cur).length, String(c.pf_max ?? '').length)} * .7em + .3rem)` },
      type: 'number', inputmode: 'numeric', min: 0, class: 'input comp-pf-cur', value: cur, 'aria-label': tr('{nome}: punti ferita', { nome: label }),
      onchange: (e) => change(i, (y) => setPf(y, k, clampVal(e.target.value, y.pf_max ?? MAX_VAL))),
    });
    const pct = c.pf_max ? Math.max(0, Math.min(100, (cur / c.pf_max) * 100)) : 0;
    const level = pct <= 25 ? 'low' : pct <= 50 ? 'mid' : 'ok';
    return h('div', { class: 'comp-hp-wrap' },
      h('div', { class: 'comp-hp' },
        minus,
        h('span', { class: 'comp-hp-num' }, pfInput, c.pf_max != null ? h('span', { class: 'comp-pf-max' }, `/ ${c.pf_max}`) : null),
        plus),
      c.pf_max ? h('div', { class: 'bar comp-hp-bar', dataset: { level } }, h('div', { class: 'bar-fill', style: { width: `${pct}%` } })) : null);
  };
  // un'altra creatura uguale, al massimo dei PF
  const addCopy = (i) => change(i, (y) => {
    if (!y.gruppo) y.gruppo = [{ pf: y.pf }];
    if (y.gruppo.length < MAX_COPIES) y.gruppo.push({ pf: null });
  });
  // via una creatura del gruppo (es. sconfitta o congedata): con una sola si torna alla mini-scheda normale
  const removeCopy = (i, k) => change(i, (y) => {
    if (!y.gruppo) return;
    y.gruppo.splice(k, 1);
    if (y.gruppo.length === 1) { y.pf = y.gruppo[0].pf; delete y.gruppo; }
  });

  // tutte le creature del gruppo di nuovo al massimo dei PF
  const healAll = (i) => change(i, (y) => { y.gruppo?.forEach((g) => { g.pf = null; }); });

  const card = (c, i) => {
    const group = c.gruppo;
    const cur = pfOf(c, null);
    // in piedi: con il massimo segnato, chi ha ancora PF
    const up = group ? group.filter((g, k) => c.pf_max == null || pfOf(c, k) > 0).length : 0;
    const down = group ? c.pf_max != null && up === 0 : c.pf_max && cur === 0;
    const open = c.aperto || ctx.print;
    // "+" sotto i PF dell'ultima creatura: ne aggiunge un'altra uguale
    const moreBtn = !forms && !f.single && !ctx.print && (group?.length || 1) < MAX_COPIES ? h('button', { // (single: es. i veicoli, uno per mini-scheda)
      type: 'button', class: 'btn ghost sq small comp-more', title: tr('Un\'altra creatura uguale, con i suoi punti ferita'),
      'aria-label': tr('Un\'altra creatura uguale, con i suoi punti ferita'), onclick: () => addCopy(i),
    }, icon('plus')) : null;
    // voci richiudibili (stessa grafica dei sotto-privilegi): nome, matita, descrizione formattata
    const changeEntry = (k, fn) => change(i, (y) => fn(y.voci[k], y.voci, k));
    const entry = (v, k) => h('div', { class: `feat-child comp-voce${v.aperto || ctx.print ? ' open' : ''}` },
      h('div', { class: 'feat-child-head' },
        h('button', { type: 'button', class: 'feat-toggle feat-toggle-child', 'aria-expanded': String(v.aperto || ctx.print), onclick: () => changeEntry(k, (x) => { x.aperto = !x.aperto; }) },
          icon('down'), h('span', {}, v.nome)),
        v.usi ? usesControl({
          max: v.usi, used: v.usati, recharge: v.ricarica, die: v.dado, label: v.nome,
          getUsed: () => list()[i]?.voci[k]?.usati ?? 0,
          onChange: (used) => changeEntry(k, (x) => { x.usati = used; }),
        }) : v.conta != null ? tallyControl({
          value: v.conta, label: v.nome,
          getValue: () => list()[i]?.voci[k]?.conta ?? 0,
          onChange: (n) => changeEntry(k, (x) => { x.conta = n; }),
        }) : null,
        ctx.print ? null : h('button', {
          type: 'button', class: 'btn ghost sq small feat-edit', title: tr('Modifica'), 'aria-label': tr('Modifica {nome}', { nome: v.nome }),
          onclick: async () => {
            const r = await editEntry(v, false);
            if (r === 'delete') changeEntry(k, (x, l, j) => l.splice(j, 1));
            else if (r) changeEntry(k, (x) => Object.assign(x, r));
          },
        }, icon('edit'))),
      (v.aperto || ctx.print) && v.testo.trim() ? h('div', { class: 'feat-child-body' }, h('div', { class: 'feat-text' }, richText(v.testo, ctx.print ? {} : {
        onImageSize: (id, pct) => changeEntry(k, (x) => { x.testo = setImageSize(x.testo, id, pct); }),
        onTableEdit: (n, table) => changeEntry(k, (x) => { x.testo = replaceTable(x.testo, n, table); }),
      }))) : null);
    const addEntry = async () => {
      const r = await editEntry({ nome: '', testo: '' }, true);
      if (r) change(i, (y) => { y.voci.push({ ...r, aperto: true }); });
    };
    const editBtn = ctx.print ? null : h('button', {
      type: 'button', class: 'btn ghost sq small comp-edit', title: tr('Modifica'), 'aria-label': tr('Modifica {nome}', { nome: c.nome }),
      onclick: async () => {
        const r = await editCompanion(list()[i], stats, false, txt);
        if (r === 'delete') change(i, (x, l, j) => l.splice(j, 1));
        else if (r) change(i, (x, l, j) => { l[j] = r; }); // intero: una foto tolta non resta
      },
    }, icon('edit'));
    // forme selvatiche: una sola alla volta è quella assunta (si segna, non cambia nulla nella scheda)
    const shapeBtn = forms && !ctx.print ? h('button', {
      type: 'button', class: `btn small comp-shape${c.attiva ? ' on' : ''}`, 'aria-pressed': String(!!c.attiva),
      onclick: () => change(i, (y, l) => { const on = !y.attiva; l.forEach((x) => delete x.attiva); if (on) y.attiva = true; }),
    }, conditionIcon('forma'), h('span', {}, c.attiva ? tr('Torna normale') : tr('Assumi la forma'))) : null;
    // in alto: foto grande a sinistra; a destra nome e tipo, i valori in pillole e i punti ferita
    return h('article', { class: `comp${open ? ' open' : ''}${down ? ' down' : ''}${c.attiva ? ' active' : ''}` },
      h('div', { class: 'comp-top' },
        c.foto && !ctx.print ? zoomable(avatar(c, 'comp-avatar comp-photo', txt.ico), () => openPortrait(c.foto, c.foto__orig, c.nome)) : avatar(c, 'comp-avatar comp-photo', txt.ico),
        h('div', { class: 'comp-main' },
          h('div', { class: 'comp-head' },
            h('button', {
              type: 'button', class: 'comp-toggle', 'aria-expanded': String(open),
              onclick: () => change(i, (y) => { y.aperto = !y.aperto; }),
            }, h('span', { class: 'comp-title' }, h('strong', {}, c.nome, group ? h('span', { class: 'comp-count' }, `×${group.length}`) : null), c.tipo ? h('small', {}, c.tipo) : null),
              // chiuso: si vedono comunque i PF (o, per un gruppo, quante creature restano in piedi)
              !open && group && c.pf_max != null ? h('span', { class: 'comp-mini' }, tr('{a} su {n} in piedi', { a: up, n: group.length })) : null,
              !open && !group && c.pf_max != null ? h('span', { class: 'comp-mini' }, `${cur} / ${c.pf_max}`) : null,
              icon('down')),
            editBtn),
          open ? h('div', { class: 'comp-stats' },
            stats.filter((s) => c[s.key]).map((s) => (s.shield && c[s.key].length <= 3
              // valore corto (es. la CA): dentro lo scudo, come nella scheda del personaggio
              ? h('span', { class: 'comp-chip comp-chip-shield' }, h('span', { class: 'comp-chip-lbl' }, tr(s.short || s.label)), h('span', { class: 'comp-shield' }, shieldIcon(), h('strong', {}, c[s.key])))
              : h('span', { class: 'comp-chip' }, h('span', { class: 'comp-chip-lbl' }, tr(s.short || s.label)), h('strong', {}, c[s.key] || '—'))))) : null,
          // PF: pillola con − numero + e, sotto, una striscia sottile col colore della salute
          open && !group ? h('div', { class: 'comp-group' },
            h('div', { class: 'comp-pf comp-copy' },
              h('span', { class: 'comp-chip-lbl' }, tr(txt.hp || 'PF')),
              hpPill(c, i, null, c.nome)),
            moreBtn ? h('div', { class: 'comp-group-btns' }, moreBtn) : null) : null,
          // gruppo: una riga per creatura, numerata, con i suoi PF
          open && group ? h('div', { class: 'comp-group' },
            group.map((g, k) => {
              const label = `${c.nome} ${k + 1}`;
              return h('div', { class: `comp-pf comp-copy${c.pf_max != null && pfOf(c, k) === 0 ? ' down' : ''}` },
                h('span', { class: 'comp-copy-n', title: label }, String(k + 1)),
                hpPill(c, i, k, label),
                ctx.print ? null : h('button', {
                  type: 'button', class: 'btn ghost sq small comp-copy-del', title: tr('Togli questa creatura'), 'aria-label': tr('Togli {nome}', { nome: label }),
                  onclick: () => removeCopy(i, k),
                }, icon('x')));
            }),
            // sotto l'ultima creatura: il "+" e, accanto, l'icona per riportare tutti al massimo (solo se qualcuno è ferito), centrati insieme
            ctx.print ? null : h('div', { class: 'comp-group-btns' },
              moreBtn,
              c.pf_max != null && group.some((g) => g.pf != null) ? h('button', {
                type: 'button', class: 'btn ghost sq small comp-heal', title: tr('Riporta tutte le creature al massimo dei punti ferita'), 'aria-label': tr('Riporta tutte le creature al massimo dei punti ferita'), onclick: () => healAll(i),
              }, icon('undo')) : null)) : null)),
      open ? h('div', { class: 'comp-body' },
        c.voci.length || !ctx.print ? h('div', { class: 'comp-voci' },
          c.voci.map(entry),
          ctx.print ? null : h('div', { class: 'comp-foot' },
            h('button', { type: 'button', class: 'btn ghost small comp-add-voce', onclick: addEntry }, icon('plus'), h('span', {}, tr('Aggiungi voce'))),
            shapeBtn)) : null) : null);
  };

  const draw = () => {
    const act = box.ownerDocument.activeElement;
    if (act && box.contains(act) && act.matches('input')) return; // si sta scrivendo un valore
    const items = list();
    if (ctx.print && !items.length) { wrap.closest('.sec')?.remove(); return; }
    box.replaceChildren(
      ...items.map(card),
      items.length || ctx.print ? '' : h('p', { class: 'muted small comp-empty' }, tr(txt.empty)),
      ctx.print ? '' : h('button', { type: 'button', class: 'btn small add-row comp-add', onclick: add }, icon('plus'), h('span', {}, tr(txt.add))));
  };
  ctx.updaters.push(draw);
  wrap.append(box);
}
