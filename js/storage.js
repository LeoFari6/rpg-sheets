// Archiviazione (nelle impostazioni della home): quanto spazio usa l'app in questo browser,
// diviso per tipo, e cosa si può liberare. Le misure sono del browser stesso, nessun calcolo
// di gioco: personaggi ed elenchi (localStorage), immagini e audio, PDF (IndexedDB),
// file dell'app per l'uso senza rete (cache del service worker).
import { h, icon, modal, confirmDialog, toast } from './ui.js';
import { store } from './store.js';
import { t } from './i18n.js';
import { fileSizes, cleanUnusedFiles, unusedFiles, imageIdsIn, clearImages } from './images.js';
import { listPdfs, deletePdf, clearPdfs, fmtSize } from './pdfs.js';

const PREFIX = 'gdr-schede'; // chiavi, archivi e cache dell'app iniziano tutti così
const LOCAL_LIMIT = 5 * 1024 * 1024; // localStorage: i browser concedono circa 5 MB

// ---- misure ---------------------------------------------------------------------
function localUsage() {
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) bytes += k.length + (localStorage.getItem(k) || '').length;
    }
  } catch { /* archivio non disponibile */ }
  return bytes;
}
async function cacheUsage() {
  let bytes = 0;
  let files = 0;
  if (!('caches' in self)) return { bytes, files };
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX)) continue;
    const c = await caches.open(name);
    for (const req of await c.keys()) {
      const res = await c.match(req);
      if (!res) continue;
      const len = Number(res.headers.get('content-length'));
      bytes += len > 0 ? len : (await res.blob()).size;
      files++;
    }
  }
  return { bytes, files };
}
/** Tutte le misure in una volta. */
async function measure() {
  const chars = store.characters();
  const sizes = await fileSizes().catch(() => new Map());
  const pdfs = await listPdfs().catch(() => []);
  const app = await cacheUsage().catch(() => ({ bytes: 0, files: 0 }));
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  // file che nessun personaggio usa (dalle impostazioni si possono togliere tutti, anche i più recenti)
  const unused = unusedFiles([...sizes.keys()], store.fileOwners(), Infinity);
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  return {
    chars,
    sizes,
    pdfs,
    local: localUsage(),
    media: { bytes: sum([...sizes.values()]), files: sizes.size },
    unused: { files: unused.length, bytes: sum(unused.map((k) => sizes.get(k) || 0)) },
    pdf: { bytes: sum(pdfs.map((p) => p.size || 0)), files: pdfs.length },
    app,
    quota: est?.quota || 0,
    persisted: !!persisted,
  };
}

// ---- sezione nelle impostazioni ---------------------------------------------------
/** Blocco "Archiviazione": si riempie da solo quando le misure sono pronte. */
export function storageSection() {
  const box = h('div', { class: 'store-box' }, h('p', { class: 'muted small store-wait' }, t('Misuro lo spazio…')));
  const draw = async () => {
    const m = await measure();
    const total = m.local + m.media.bytes + m.pdf.bytes + m.app.bytes;
    const parts = [
      ['char', m.local], ['media', m.media.bytes], ['pdf', m.pdf.bytes], ['app', m.app.bytes],
    ];
    const bar = h('div', { class: 'store-bar', role: 'img', 'aria-label': t('Spazio usato: {n}', { n: fmtSize(total) }) },
      parts.filter(([, b]) => b > 0).map(([k, b]) => h('span', { class: `store-seg k-${k}`, style: `flex-grow:${b}` })));
    const chip = (ico, label, fn, opts = {}) => h('button', { type: 'button', class: `set-chipbtn${opts.danger ? ' danger' : ''}`, disabled: opts.disabled, onclick: fn }, icon(ico), h('span', {}, label));
    const group = (k, title, info, btn) => h('div', { class: 'set-group' },
      h('span', { class: `store-dot k-${k}`, 'aria-hidden': 'true' }),
      h('div', { class: 'set-group-head' }, h('strong', {}, title), h('small', {}, info)),
      btn ? h('div', { class: 'set-group-btns' }, btn) : null);
    const n = (count, one, many) => (count === 1 ? t(one) : t(many, { n: count }));

    box.replaceChildren(
      h('div', { class: 'store-sum' },
        h('strong', {}, fmtSize(total)),
        h('small', {}, m.quota ? t('usati · il browser concede al sito fino a circa {q}', { q: fmtSize(m.quota) }) : t('usati in questo browser'))),
      bar,
      h('div', { class: 'store-groups' },
        group('char', t('Personaggi ed elenchi'),
          `${n(m.chars.length, '1 personaggio', '{n} personaggi')} · ${fmtSize(m.local)} ${t('di circa {q}', { q: fmtSize(LOCAL_LIMIT) })}`,
          m.chars.length ? chip('list', t('Gestisci'), () => manageCharacters().then(draw)) : null),
        group('media', t('Immagini e audio'),
          `${n(m.media.files, '1 file', '{n} file')} · ${fmtSize(m.media.bytes)}${m.unused.files ? ` · ${t('non usati: {n} ({s})', { n: m.unused.files, s: fmtSize(m.unused.bytes) })}` : ''}`,
          chip('trash', t('Pulisci'), async () => {
            if (!(await confirmDialog(t('Togliere i file non usati?'), t('Immagini e audio che nessun personaggio usa: {n}. Togliendoli liberi {s}.', { n: m.unused.files, s: fmtSize(m.unused.bytes) }), t('Togli')))) return;
            const k = await cleanUnusedFiles(store.fileOwners(), Infinity).catch(() => 0);
            toast(t('File tolti: {n}', { n: k }), 'ok');
            draw();
          }, { disabled: !m.unused.files })),
        group('pdf', t('PDF'),
          `${n(m.pdf.files, '1 file', '{n} file')} · ${fmtSize(m.pdf.bytes)}`,
          m.pdf.files ? chip('list', t('Gestisci'), () => managePdfs().then(draw)) : null),
        group('app', t('File dell\'app'),
          `${t('Per usarla senza rete')} · ${fmtSize(m.app.bytes)}`,
          m.app.bytes ? chip('trash', t('Svuota'), async () => {
            if (!(await confirmDialog(t('Svuotare i file dell\'app?'), t('I tuoi dati restano. L\'app si riscarica alla prossima apertura con la rete: senza rete, fino ad allora, potrebbe non aprirsi.'), t('Svuota')))) return;
            for (const name of await caches.keys()) if (name.startsWith(PREFIX)) await caches.delete(name);
            toast(t('File dell\'app svuotati'), 'ok');
            draw();
          }) : null)),
      h('div', { class: 'store-foot' },
        h('small', { class: 'muted' }, m.persisted
          ? t('Archivio protetto: il browser non lo cancella da solo.')
          : t('Archivio non protetto: se manca spazio il browser potrebbe cancellarlo. Fai un backup ogni tanto.')),
        h('button', { type: 'button', class: 'set-chipbtn danger', onclick: wipeAll }, icon('trash'), h('span', {}, t('Elimina tutti i dati')))));
  };
  draw().catch(() => box.replaceChildren(h('p', { class: 'muted small' }, t('Non riesco a misurare lo spazio in questo browser.'))));
  return box;
}

// ---- finestre di gestione ---------------------------------------------------------
/** Personaggi dal più pesante: dati della scheda + immagini e audio che usa. */
async function manageCharacters() {
  const list = h('div', { class: 'store-list' });
  const fill = async () => {
    const sizes = await fileSizes().catch(() => new Map());
    const rows = store.characters().map((c) => {
      const data = JSON.stringify(c).length;
      const media = [...imageIdsIn([c.values, c.options])].reduce((a, id) => a + (sizes.get(id) || 0), 0);
      return { c, data, media, total: data + media };
    }).sort((a, b) => b.total - a.total);
    list.replaceChildren(...rows.map(({ c, data, media, total }) => h('div', { class: 'store-row' },
      h('div', { class: 'store-row-txt' },
        h('strong', {}, c.name || t('Senza nome')),
        h('small', {}, `${fmtSize(total)} · ${t('scheda {a}, immagini e audio {b}', { a: fmtSize(data), b: fmtSize(media) })}`)),
      h('button', { type: 'button', class: 'btn ghost sq danger', title: t('Elimina'), 'aria-label': t('Elimina {nome}', { nome: c.name }), onclick: async () => {
        if (!(await confirmDialog(t('Eliminare il personaggio?'), t('"{nome}" verrà eliminato da questo dispositivo.', { nome: c.name }), t('Elimina'), true))) return;
        store.deleteCharacter(c.id);
        store.flush();
        await cleanUnusedFiles(store.fileOwners(), Infinity).catch(() => 0); // libera subito le sue immagini
        toast(t('Personaggio eliminato'));
        fill();
      } }, icon('trash')))));
    if (!rows.length) list.replaceChildren(h('p', { class: 'muted small' }, t('Nessun personaggio.')));
  };
  await fill();
  return modal({ title: t('Personaggi'), body: h('div', {}, h('p', { class: 'muted small store-intro' }, t('Dal più pesante. Le immagini e gli audio sono spesso la parte più grande.')), list),
    actions: [{ label: t('Fatto'), value: true, cls: 'primary' }], outside: true });
}

/** PDF dal più pesante, da togliere uno alla volta o tutti insieme. */
async function managePdfs() {
  const list = h('div', { class: 'store-list' });
  const fill = async () => {
    const pdfs = (await listPdfs().catch(() => [])).sort((a, b) => (b.size || 0) - (a.size || 0));
    list.replaceChildren(...pdfs.map((p) => h('div', { class: 'store-row' },
      h('div', { class: 'store-row-txt' },
        h('strong', {}, p.name),
        h('small', {}, `${fmtSize(p.size || 0)} · ${p.pages === 1 ? t('1 pagina') : t('{n} pagine', { n: p.pages || '?' })}`)),
      h('button', { type: 'button', class: 'btn ghost sq danger', title: t('Elimina'), 'aria-label': t('Elimina {nome}', { nome: p.name }), onclick: async () => {
        if (!(await confirmDialog(t('Eliminare il PDF?'), t('"{nome}" verrà tolto da questo browser.', { nome: p.name }), t('Elimina'), true))) return;
        await deletePdf(p.id);
        fill();
      } }, icon('trash')))),
    pdfs.length > 1 ? h('button', { type: 'button', class: 'set-chipbtn danger store-all', onclick: async () => {
      if (!(await confirmDialog(t('Eliminare tutti i PDF?'), t('Tutti i PDF ({n}) verranno tolti da questo browser.', { n: pdfs.length }), t('Elimina tutti'), true))) return;
      await clearPdfs();
      fill();
    } }, icon('trash'), h('span', {}, t('Elimina tutti'))) : '');
    if (!pdfs.length) list.replaceChildren(h('p', { class: 'muted small' }, t('Nessun PDF caricato.')));
  };
  await fill();
  return modal({ title: t('PDF'), body: list, actions: [{ label: t('Fatto'), value: true, cls: 'primary' }], outside: true });
}

/** Elimina tutto ciò che l'app ha salvato in questo browser e riparte da zero. */
async function wipeAll() {
  const ok = await confirmDialog(t('Eliminare tutti i dati?'),
    t('Personaggi, elenchi, impostazioni, immagini, audio e PDF verranno eliminati da questo browser. Non si può annullare: se ti servono, esporta prima un backup.'),
    t('Elimina tutto'), true);
  if (!ok) return;
  store._reset(); // anche la copia in memoria: niente da riscrivere uscendo
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(PREFIX)) keys.push(k); }
    keys.forEach((k) => localStorage.removeItem(k));
    sessionStorage.clear();
  } catch { /* niente */ }
  await Promise.allSettled([clearImages(), clearPdfs()]);
  if ('caches' in self) for (const name of await caches.keys()) if (name.startsWith(PREFIX)) await caches.delete(name);
  location.hash = '#/';
  location.reload();
}
