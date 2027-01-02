import { h, icon, modal, toast, confirmDialog, download, pickFile, menuButton, relativeTime, slugify } from '../ui.js';
import { store, MAX_PINNED } from '../store.js';
import { allFields, defaultValue, Engine, convertMeasures } from '../engine.js';
import { setFeet, usesFeet } from '../units.js';
import { applyAccent } from '../theme.js';
import { withImages, importImages } from '../images.js';
import { t, tValues, lang } from '../i18n.js';
import { openSpellList } from './spell-list.js';
import { classCount } from '../systems.js';
import { conditionIcon } from '../conditions.js';
import { openConditionList, myConditions } from '../effects.js';
import { openTools } from '../tools.js';
import { loadSpells } from '../spells.js';
import { openGeneralSettings, reopenSettings, askCharacterOptions, nameTitle } from '../settings.js';
import { backupDue } from '../backup.js';
import { libraryFrame, markText, normText } from '../library.js';
import { isPhone } from '../device.js';
import { listPdfs, addPdf, updatePdf, deletePdf, getPdfFile } from '../pdfs.js';
import { pdfHref, pdfCoverContent, compressDialog, offerCompress, floatPdfButton } from './pdf.js';

async function exportBackup() {
  download(`rpg-sheets-backup-${new Date().toISOString().slice(0, 10)}.json`, await withImages(store.exportAll()));
  store.setSetting('backup', Date.now());
  toast(t('Backup esportato'));
}
// Una riga in cima alla home, solo se il backup manca da 15 giorni e qualcosa è cambiato: × la toglie per altri 15.
function backupReminder(root) {
  const due = backupDue({ items: store.characters(), last: store.setting('backup'), seen: store.setting('backupVisto') });
  if (!due) return null;
  const when = due.days === null ? t('Nessun backup recente') : due.days === 0 ? t('Ultimo backup: oggi') : due.days === 1 ? t('Ultimo backup: ieri') : t('Ultimo backup: {n} giorni fa', { n: due.days });
  return h('aside', { class: 'backup-note', 'aria-label': t('Promemoria del backup') },
    icon('download'),
    h('p', { class: 'backup-txt' }, h('strong', {}, when), h('span', {}, t('I tuoi dati stanno solo in questo browser.'))),
    h('button', { type: 'button', class: 'btn small backup-do', onclick: async () => { await exportBackup(); rerender(root); } }, t('Fai un backup')),
    h('button', { type: 'button', class: 'backup-x', title: t('Ricordamelo tra 15 giorni'), 'aria-label': t('Ricordamelo tra 15 giorni'), onclick: () => { store.setSetting('backupVisto', Date.now()); rerender(root); } }, icon('x')));
}

// personaggi visibili nella home (i fissati, poi gli ultimi modificati): gli altri sono nell'elenco completo
// sul telefono se ne vedono 3: i due in più li nasconde lo stile (`.extra`), così segue anche la rotazione
const MAX_VISIBLE = 5;
const MAX_PHONE = 3;

export function renderHome(root) {
  setFeet(false); // le misure sono una scelta di ogni personaggio
  const chars = store.characters();
  const builtins = store.systems();
  // l'ordine è quello delle schede incluse: D&D 5e, D&D 5.5, Cyberpunk RED

  const openSettings = async () => {
    const redrawn = await openGeneralSettings({ lists: builtins.map(listGroup).filter(Boolean), files: [
      { ico: 'upload', label: t('Importa personaggio o backup (.json)'), fn: () => importFile(root), now: true },
      { ico: 'download', label: t('Esporta backup completo'), fn: exportBackup },
    ] });
    if (!redrawn) rerender(root);
  };
  const header = h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, h('img', { class: 'brand-logo', src: 'icons/logo.png', alt: '' }), h('h1', {}, t('RPG Sheets'))),
    h('div', { class: 'topbar-actions' },
      // impostazioni generali (lingua, tema…), elenchi di ogni scheda, importa ed esporta del backup
      h('button', { type: 'button', class: 'btn ghost sq', title: t('Impostazioni'), 'aria-label': t('Impostazioni'), onclick: openSettings }, icon('gear'))));

  const charGrid = h('div', { class: 'cards' },
    h('button', { type: 'button', class: 'card card-new', onclick: () => newCharacter(null, root) }, icon('plus'), h('span', {}, t('Nuovo personaggio'))),
    chars.slice(0, MAX_VISIBLE).map((c, i) => { const card = characterCard(c, root); if (i >= MAX_PHONE) card.classList.add('extra'); return card; }));
  const more = chars.length > MAX_PHONE
    ? h('button', { type: 'button', class: `btn small ghost show-all${chars.length > MAX_VISIBLE ? '' : ' phone-only'}`, onclick: () => openCharacterList(root) },
      icon('list'), h('span', {}, t('Mostra tutti ({n})', { n: chars.length })))
    : null;

  root.append(header, h('main', { class: 'home' },
    backupReminder(root),
    h('section', { class: 'home-sec' },
      h('div', { class: 'home-sec-head' }, h('h2', {}, t('Personaggi')), h('span', { class: 'count' }, chars.length || '')),
      chars.length ? null : h('p', { class: 'muted intro' }, t('Crea il tuo primo personaggio: scheda di D&D (5ª edizione o 5.5) oppure di Cyberpunk RED. Tutto resta salvato in questo browser.')),
      chars.length ? null : h('button', { type: 'button', class: 'btn intro-example', onclick: openExample }, icon('eye'), h('span', {}, t('Prova con un personaggio di esempio'))),
      charGrid, more),

    pdfSection(root),

    h('section', { class: 'home-sec' },
      h('div', { class: 'home-sec-head' }, h('h2', {}, t('Schede'))),
      h('div', { class: 'picks' }, pickCards(builtins)))));
  reopenSettings(openSettings); // dopo un cambio di lingua
}

// ---- PDF: manuali, regole della casa, mappe… da sfogliare (lettore in views/pdf.js) ----
function pdfSection(root) {
  const list = h('div', { class: 'shelf' });
  const count = h('span', { class: 'count' });
  const intro = h('p', { class: 'muted intro' }, t('Carica manuali, regole della casa o mappe in PDF per sfogliarli al tavolo. Restano salvati in questo browser.'));
  const upload = async () => {
    const file = await pickFile('application/pdf,.pdf');
    if (!file) return;
    toast(t('Carico «{nome}»…', { nome: file.name }));
    let p;
    try { p = await addPdf(file); toast(t('PDF caricato'), 'ok'); } catch (e) { toast(e.message, 'error', 6000); }
    draw();
    if (p) { await offerCompress(p); draw(); }
  };
  const book = (p) => h('article', { class: 'book' },
    h('a', { href: pdfHref(p.id), class: 'book-link' }, ...pdfCoverContent(p)),
    floatPdfButton(p),
    menuButton([
      { label: t('Rinomina'), icon: 'edit', onClick: async () => {
        const input = h('input', { class: 'input', type: 'text', maxlength: 80, value: p.name });
        const r = await modal({ title: t('Rinomina'), body: h('label', { class: 'stack' }, h('span', { class: 'lbl' }, t('Nome')), input),
          actions: [{ label: t('Annulla'), value: null }, { label: t('Salva'), value: 'save', cls: 'primary' }] });
        if (r === 'save' && input.value.trim()) { await updatePdf(p.id, { name: input.value.trim().slice(0, 80) }); draw(); }
      } },
      { label: t('Scarica'), icon: 'download', onClick: async () => {
        const file = await getPdfFile(p.id).catch(() => null);
        if (file) download(`${p.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'PDF'}.pdf`, file, 'application/pdf');
        else toast(t('Il file del PDF non c\'è più in questo browser.'), 'error', 5000);
      } },
      p.zip ? null : { label: t('Comprimi'), icon: 'compress', onClick: () => compressDialog(p, draw) }, // una volta sola: rifarlo toglierebbe solo qualità
      { label: t('Elimina'), icon: 'trash', danger: true, onClick: async () => {
        if (!(await confirmDialog(t('Eliminare il PDF?'), t('"{nome}" verrà tolto da questo browser.', { nome: p.name }), t('Elimina'), true))) return;
        await deletePdf(p.id); draw();
      } },
    ], { title: t('Azioni per {nome}', { nome: p.name }) }));
  const draw = async () => {
    let items = [];
    try { items = await listPdfs(); } catch { /* archivio non disponibile (es. navigazione privata) */ }
    count.textContent = items.length || '';
    intro.hidden = !!items.length;
    list.replaceChildren(
      ...items.map(book),
      h('button', { type: 'button', class: items.length ? 'book-add' : 'pdf-add', onclick: upload }, icon('upload'), h('span', {}, t('Carica PDF'))));
    list.classList.toggle('no-pdf', !items.length);
  };
  const sec = h('section', { class: 'home-sec' },
    h('div', { class: 'home-sec-head' }, h('h2', {}, t('Manuali e PDF')), count),
    intro, list);
  draw();
  return sec;
}

// Scheda inclusa da scegliere: un tocco crea un nuovo personaggio con quella scheda.
// Voci del menu ⋯ di una scheda (valgono per tutti i personaggi che la usano).
// D&D: l'elenco degli incantesimi importati.
function sheetMenu(s) {
  const out = [];
  if (allFields(s).some((f) => (f.columns || []).some((c) => c.lookup?.source === 'incantesimi'))) {
    out.push({ label: t('Elenco incantesimi'), short: t('Incantesimi'), icon: () => conditionIcon('libri'), onClick: () => openSpellList(s.id) });
  }
  // condizioni (anche personalizzate) da scegliere nei personaggi
  if (s.status) out.push({ label: t('Elenco condizioni'), short: t('Condizioni'), icon: () => conditionIcon('elenco'), onClick: () => openConditionList(s.id) });
  if (s.converter) out.push({ label: t('Strumenti'), tool: true, icon: () => conditionIcon('calcolatrice'), onClick: () => openTools({ sysId: s.id }) });
  return out;
}

// Blocco di una scheda nelle impostazioni: i suoi elenchi, con quanti elementi contengono.
function listGroup(s) {
  const hasSpells = allFields(s).some((f) => (f.columns || []).some((c) => c.lookup?.source === 'incantesimi')); // Cyberpunk RED non ne ha
  const items = sheetMenu(s).filter((it) => !it.tool); // solo gli elenchi, non gli strumenti
  if (!items.length) return null;
  const spells = loadSpells(s.id)?.length || 0;
  const conds = s.status ? myConditions(s).length : 0;
  return {
    name: t(s.name),
    info: [!hasSpells ? null : spells === 1 ? t('1 incantesimo') : t('{n} incantesimi', { n: spells }), s.status ? (conds === 1 ? t('1 condizione personalizzata') : t('{n} condizioni personalizzate', { n: conds })) : null].filter(Boolean).join(' · '),
    items: items.map((it) => ({ ico: it.icon, label: it.short || it.label, fn: it.onClick })),
  };
}

// Le schede incluse, una sotto l'altra; ⋯ apre il loro menu. Le edizioni dello stesso gioco (`family`)
// stanno in un riquadro solo: il nome del gioco in alto e una riga per edizione.
function byFamily(systems) {
  const groups = [];
  for (const s of systems) {
    const g = s.family && groups.find((x) => x[0].family === s.family);
    if (g) g.push(s); else groups.push([s]);
  }
  return groups;
}

function pickCards(systems) {
  const title = (s, name) => h('h3', { class: s.icon ? 'pick-h-ico' : null }, s.icon ? conditionIcon(s.icon) : null, t(name));
  return byFamily(systems).map((g) => h('article', { class: `pick${g.length > 1 ? ' pick-group' : ''}${g[0].theme ? ` ${g[0].theme}` : ''}` },
    g.length > 1
      ? [title(g[0], g[0].family), g.map((s) => h('div', { class: 'pick-ed' }, pickRow(s, h('span', { class: 'pick-ed-name' }, t(s.edition)))))]
      : pickRow(g[0], title(g[0], g[0].name))));
}

function pickRow(s, name) {
  const items = sheetMenu(s);
  return [
    h('button', { type: 'button', class: 'pick-body', 'aria-label': `${t('Nuovo personaggio')}: ${t(s.name)}`, onclick: () => newCharacter(s.id) },
      name,
      h('span', { class: 'pick-cta' }, icon('plus'), t('Nuovo personaggio'))),
    items.length
      ? menuButton(items, { title: t('Azioni per {nome}', { nome: t(s.name) }) })
      : h('span', { class: 'pick-gear-sp', 'aria-hidden': 'true' })]; // spazio vuoto: le schede restano allineate
}

function subtitle(c, sys) {
  if (!sys) return t('Modello mancante');
  // multiclasse: le classi e il livello totale (es. "Stregone / Warlock · Livello 7")
  const has = (k) => allFields(sys).some((f) => f.key === k);
  if (has('multiclasse') && has('livello_tot') && c.values.multiclasse) {
    const e = new Engine(sys, c.values);
    const classes = Array.from({ length: classCount(c.values) }, (_, i) => c.values[i ? `classe_${i + 1}` : 'classe']).map((x) => String(x ?? '').trim()).filter(Boolean).map((x) => tValues(x));
    const tot = e.safe(() => e.resolve('livello_tot'));
    return [classes.join(' / '), tot.ok && tot.value ? `${t('Livello')} ${tot.value}` : ''].filter(Boolean).join(' · ');
  }
  const parts = [];
  const eng = new Engine(sys, c.values);
  for (const f of allFields(sys)) {
    if (!['text', 'select', 'number'].includes(f.type) || f.hidden) continue;
    if (f.showIf && !eng.visible(f.showIf)) continue; // es. il livello della seconda classe senza multiclasse
    const v = c.values[f.key] ?? defaultValue(f);
    if (v === '' || v == null) continue;
    parts.push(f.type === 'number' ? `${t(f.label)} ${v}` : tValues(String(v)));
    if (parts.length >= 2) break;
  }
  return parts.join(' · ');
}

function portrait(c, sys) {
  const img = sys && allFields(sys).find((f) => f.type === 'image' && c.values[f.key]);
  if (img) return h('img', { class: 'avatar', src: c.values[img.key], alt: '' });
  const initials = c.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return h('span', { class: 'avatar avatar-ph', 'aria-hidden': 'true' }, initials || '?');
}

// Menu ⋯ di un personaggio, nella home e nell'elenco. `after` ridisegna dove serve.
const characterMenu = (c, after) => menuButton([
  { label: c.pinned ? t('Togli dalla cima') : t('Fissa in cima'), icon: 'pin', onClick: () => {
    if (store.setPinned(c.id, !c.pinned)) after();
    else toast(t('Puoi fissare al massimo {n} personaggi: prima togline uno.', { n: MAX_PINNED }));
  } },
  { label: t('Duplica'), icon: 'copy', onClick: () => { store.duplicateCharacter(c.id); after(); } },
  { label: t('Esporta (.json)'), icon: 'download', onClick: async () => download(`${slugify(c.name)}.json`, await withImages(store.exportCharacter(c.id))) },
  { label: t('Elimina'), icon: 'trash', danger: true, onClick: async () => {
    if (await confirmDialog(t('Eliminare il personaggio?'), t('"{nome}" verrà eliminato da questo dispositivo. L\'operazione non si può annullare.', { nome: c.name }), t('Elimina'), true)) {
      store.deleteCharacter(c.id); after(); toast(t('Personaggio eliminato'));
    }
  } },
], { title: t('Azioni per {nome}', { nome: c.name }) });
const pinMark = (c) => (c.pinned ? h('span', { class: 'pin-mark', title: t('Fissato in cima'), 'aria-label': t('Fissato in cima') }, icon('pin')) : null);

/** Tutti i personaggi in un elenco: si cercano per nome, classe o scheda, si filtrano per gioco e si ordinano. */
function openCharacterList(root) {
  let q = '';
  let show = 'tutti';
  const used = store.systems().filter((s) => store.characters().some((c) => c.systemId === s.id));
  const frame = libraryFrame({
    title: t('Personaggi'), placeholder: t('Cerca personaggio…'),
    onQuery: (v) => { q = v; draw(); frame.list.scrollTop = 0; },
    chips: used.length > 1 ? { items: [['tutti', t('Tutti')], ...used.map((s) => [s.id, t(s.name)])], current: show, onPick: (v) => { show = v; draw(); } } : null,
    onEnter: () => frame.list.querySelector('a')?.click(), // Invio apre il primo
  });
  const row = ({ c, sys, sub }) => {
    const menu = characterMenu(c, () => { rerender(root); draw(); });
    menu.firstElementChild.addEventListener('click', () => menu.classList.contains('open') && menu.querySelector('.menu-list').scrollIntoView({ block: 'nearest' })); // le ultime righe
    const el = h('div', { class: 'char-row' },
      h('a', { href: `#/c/${c.id}` }, portrait(c, sys),
        h('span', { class: 'lib-txt' }, h('strong', {}, markText(c.name, q), pinMark(c)),
          h('small', {}, [sub, show === 'tutti' && used.length > 1 ? t(sys?.name) : ''].filter(Boolean).join(' · '))),
        h('small', { class: 'char-when' }, relativeTime(c.updatedAt))),
      menu);
    applyAccent(el, c.options?.accent); // contorno del ritratto, come nella home
    return el;
  };
  const draw = () => {
    const byName = store.setting('ordine') === 'nome';
    let all = store.characters(); // fissati in cima, poi i più recenti
    if (byName) all = all.sort((a, b) => (!!b.pinned - !!a.pinned) || a.name.localeCompare(b.name));
    const words = q.split(/\s+/).filter(Boolean);
    const rows = all.filter((c) => show === 'tutti' || c.systemId === show)
      .map((c) => { const sys = store.system(c.systemId); return { c, sys, sub: subtitle(c, sys) }; })
      .filter(({ c, sys, sub }) => { const text = normText(`${c.name} ${sub} ${t(sys?.name) || ''}`); return words.every((w) => text.includes(w)); });
    frame.setCount(rows.length === all.length ? String(all.length) : t('{n} di {tot}', { n: rows.length, tot: all.length }));
    frame.list.replaceChildren(...(rows.length ? rows.map(row) : [h('div', { class: 'lib-empty' }, h('strong', {}, t('Nessun personaggio trovato')))]));
  };
  // l'ordine sta accanto alla ricerca, niente barra in fondo
  const sort = h('select', { class: 'char-sort', 'aria-label': t('Ordina per'), onchange: (e) => { store.setSetting('ordine', e.target.value || undefined); draw(); frame.list.scrollTop = 0; } },
    [['', t('Più recenti')], ['nome', t('Nome')]].map(([v, label]) => h('option', { value: v, selected: (v === 'nome') === (store.setting('ordine') === 'nome') }, label)));
  const bar = frame.body.querySelector('.lib-bar');
  bar.append(sort);
  frame.foot.remove();
  draw();
  modal({ cls: 'lib-modal lib-tall char-list', wide: true, outside: true, body: frame.body, actions: [{ label: 'ok', value: true, cls: 'primary sys-hidden' }] });
  if (isPhone()) frame.input.blur(); // la tastiera si apre solo toccando la ricerca
}

function characterCard(c, root) {
  const sys = store.system(c.systemId);
  const card = h('article', { class: `card card-char${sys?.theme ? ` ${sys.theme}` : ''}` },
    h('a', { href: `#/c/${c.id}`, class: 'card-link' },
      portrait(c, sys),
      h('div', { class: 'card-body' },
        h('h3', {}, pinMark(c), c.name),
        h('p', { class: 'card-sub' }, subtitle(c, sys)),
        h('p', { class: 'card-meta' }, h('span', { class: 'chip' }, t(sys?.name) || '?'), h('span', { class: 'muted' }, relativeTime(c.updatedAt))))),
    characterMenu(c, () => rerender(root)));
  applyAccent(card, c.options?.accent);
  return card;
}

// Nuovo personaggio: si crea subito (il nome si scrive poi nella scheda, già selezionato).
// Dalla card "Nuovo personaggio" si sceglie solo la scheda; dalle schede in basso nemmeno quella.
async function newCharacter(preselected, root) {
  let sysId = preselected && store.system(preselected) ? preselected : null;
  let name = '';
  if (!sysId) {
    const ordered = store.systems();
    const picked = ordered.length === 1 ? { id: ordered[0].id } : await pickSystem(ordered, root);
    if (!picked?.id) return;
    sysId = picked.id;
    name = picked.name || '';
  }
  // D&D: prima si scelgono le opzioni facoltative (seconda classe, compagni…), col nome già scritto
  const sys = store.system(sysId);
  const pre = sys?.status ? await askCharacterOptions(sys, name) : { name };
  if (!pre) return; // annullato
  store.setSetting('lastSystem', sysId);
  const c = store.createCharacter(sysId, pre.name || t('Nuovo personaggio'));
  if (pre.options && Object.keys(pre.options).length) store.updateCharacter(c.id, { options: pre.options });
  for (const [k, v] of Object.entries(pre.values || {})) store.setValue(c.id, k, v);
  if (usesFeet(pre.values)) for (const [k, v] of Object.entries(convertMeasures(sys, {}, true))) store.setValue(c.id, k, v); // es. velocità 30 ft
  // nome non ancora scritto: nella scheda è già selezionato, basta scrivere.
  // Se esci senza cambiare niente, il personaggio non viene tenuto (vedi store.markFresh).
  if (!pre.name) {
    store.markFresh(c.id);
    try { sessionStorage.setItem('gdr-schede/nuovo', c.id); } catch { /* il nome resta solo da cambiare a mano */ }
  }
  location.hash = `#/c/${c.id}`;
}

// Scelta della scheda per un nuovo personaggio: una riga per scheda, con il suo carattere
// (lo stesso della home) e una riga di descrizione. Un tocco la sceglie.
// Il titolo "Nuovo personaggio" si può riscrivere: diventa il nome. Restituisce { id, name } o null.
// In fondo si può invece importare un file, come dalle impostazioni.
function pickSystem(systems, root) {
  let chosen = null;
  // Invio: chiude la tastiera, la scheda si sceglie toccandola
  const { input: nameInput, el: nameHead } = nameTitle('', (e) => e.target.blur());
  const title = (s, name) => h('strong', { class: `sys-opt-name${s.icon ? ' pick-h-ico' : ''}` }, s.icon ? conditionIcon(s.icon) : null, t(name));
  const row = (s, name) => h('button', { type: 'button', class: `sys-opt${s.theme ? ` ${s.theme}` : ''}`, 'aria-label': t(s.name), onclick: (e) => { chosen = s.id; e.currentTarget.closest('form').requestSubmit(); } },
    h('span', { class: 'sys-opt-txt' }, name),
    h('span', { class: 'sys-opt-go' }, icon('plus')));
  const open = modal({
    body: h('div', { class: 'stack gap' },
      nameHead,
      h('div', { class: 'sys-opts' }, byFamily(systems).map((g) => (g.length > 1
        ? h('div', { class: `sys-group${g[0].theme ? ` ${g[0].theme}` : ''}` }, title(g[0], g[0].family), g.map((s) => row(s, h('span', { class: 'sys-ed-name' }, t(s.edition)))))
        : row(g[0], title(g[0], g[0].name)))))),
    outside: true,
    actions: [
      // il file si sceglie durante il tocco: dopo la chiusura alcuni browser non aprirebbero la scelta
      { label: [icon('upload'), t('Importa (.json)')], cls: 'ghost sys-import', value: () => { importFile(root); return null; } },
      { label: t('Annulla'), value: null }, { label: 'ok', value: () => (chosen ? { id: chosen, name: nameInput.value.trim() } : null), cls: 'primary sys-hidden' }],
  });
  nameInput.blur(); // la tastiera si apre solo se tocchi il nome
  return open;
}

/** Crea il personaggio di esempio, già compilato, e lo apre. */
async function openExample() {
  const { exampleCharacter } = await import('../example.js');
  const ex = exampleCharacter(lang === 'en');
  const c = store.createCharacter(ex.systemId, ex.name);
  store.updateCharacter(c.id, { values: ex.values });
  location.hash = `#/c/${c.id}`;
}

async function importFile(root) {
  const file = await pickFile();
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const r = store.importData(data);
    // immagini incluse nel file (appunti, diario, privilegi…)
    if (data && data.images) {
      try { r.images = await importImages(data.images); } catch (e) { r.warnings.push(t('Immagini non importate: {err}', { err: e.message })); }
    }
    const parts = [];
    if (r.characters) parts.push(r.characters === 1 ? t('Importato: 1 personaggio') : t('Importati: {cosa}', { cosa: t('{n} personaggi', { n: r.characters }) }));
    toast(parts.length ? parts[0] : t('Niente di nuovo da importare'), 'ok');
    if (r.warnings.length) {
      await modal({ title: t('Importazione completata con avvisi'), body: h('ul', {}, r.warnings.map((w) => h('li', {}, w))) });
    }
    rerender(root);
  } catch (e) {
    toast(t('Importazione non riuscita: {err}', { err: e.message }), 'error', 5000);
  }
}

function rerender(root) {
  root.replaceChildren();
  renderHome(root);
}
