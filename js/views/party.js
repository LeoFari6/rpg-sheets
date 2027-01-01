// Gruppi di chi conduce il gioco: i personaggi degli altri, caricati dai file che i giocatori inviano,
// da confrontare tutti insieme. Ogni gruppo è di un solo gioco. Restano separati dai propri e si aprono in sola lettura.
import { h, icon, toast, modal, confirmDialog, pickFiles, menuButton, relativeTime, holdRepeat, uid } from '../ui.js';
import { store } from '../store.js';
import { renderSheet } from '../sheet-render.js';
import { guardLock } from './sheet.js';
import { openGeneralSettings, reopenSettings } from '../settings.js';
import { applyAccent } from '../theme.js';
import { applyBackground } from '../backgrounds.js';
import { importImages } from '../images.js';
import { plainText, openPortrait } from '../richtext.js';
import { openSheetSearch } from '../search.js';
import { conditionIcon } from '../conditions.js';
import { allFields, Engine } from '../engine.js';
import { startCombat, addMember, addFoes, setEntry, moveTurn, dropEntry, canGoFirst, goFirst } from '../combat.js';
import { partySummary, bestOf } from '../party.js';
import { t } from '../i18n.js';

const GAMES = [['fantasy', 'D&D', 'drago'], ['cyber', 'Cyberpunk RED', 'teschio']]; // theme delle schede, nome, icona
const gameName = (id) => GAMES.find(([k]) => k === id)?.[1] || '';
const hrefOf = (g, c) => `#/gruppo/${[g.id, c?.id].filter(Boolean).map(encodeURIComponent).join('/')}`;
const imageOf = (c) => { const f = allFields(store.system(c.systemId)).find((x) => x.type === 'image'); return f ? c.values[f.key] : null; };
function avatar(c) {
  const src = imageOf(c);
  if (src) return h('img', { class: 'avatar', src, alt: '' });
  return h('span', { class: 'avatar avatar-ph', 'aria-hidden': 'true' }, c.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?');
}

/** Sceglie i file (anche più di uno) e li aggiunge al gruppo. Restituisce true se è cambiato qualcosa. */
async function loadPartyFiles(gid) {
  const files = await pickFiles();
  if (!files.length) return false;
  const tot = { added: 0, updated: 0, older: [], other: [] };
  const problems = [];
  for (const file of files) {
    try {
      const data = JSON.parse(await file.text());
      const r = store.addToParty(gid, data);
      tot.added += r.added; tot.updated += r.updated; tot.older.push(...r.older); tot.other.push(...r.other);
      if (data.images && r.added + r.updated) await importImages(data.images).catch((e) => problems.push(`${file.name}: ${t('Immagini non importate: {err}', { err: e.message })}`));
    } catch (e) { problems.push(`${file.name}: ${e instanceof SyntaxError ? t('File non valido') : e.message}`); }
  }
  for (const nome of tot.older) problems.push(t('"{nome}": hai già una versione più recente, è rimasta quella.', { nome }));
  for (const nome of tot.other) problems.push(t('"{nome}": è di un altro gioco, questo gruppo è di {gioco}.', { nome, gioco: gameName(store.party(gid).game) }));
  const parts = [tot.added ? (tot.added === 1 ? t('1 aggiunto') : t('{n} aggiunti', { n: tot.added })) : '', tot.updated ? (tot.updated === 1 ? t('1 aggiornato') : t('{n} aggiornati', { n: tot.updated })) : ''].filter(Boolean);
  if (parts.length) toast(t('Gruppo: {cosa}', { cosa: parts.join(', ') }), 'ok');
  if (problems.length) modal({ title: t('Alcuni personaggi non sono stati caricati'), body: h('ul', {}, problems.map((p) => h('li', {}, p))), outside: true });
  return !!parts.length;
}

// Nuovo gruppo: il nome (facoltativo) e il gioco, che si sceglie con un tocco e poi non cambia.
async function newParty() {
  let game = null;
  const name = h('input', { class: 'input', type: 'text', maxlength: 60, placeholder: t('es. La campagna del venerdì'), 'aria-label': t('Nome del gruppo'), autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } });
  const ok = await modal({
    title: t('Nuovo gruppo'),
    body: h('div', { class: 'stack gap' },
      h('label', { class: 'party-field' }, h('span', { class: 'lbl' }, t('Nome')), name),
      h('p', { class: 'muted small' }, t('Con quale gioco?')),
      h('div', { class: 'sys-opts' }, GAMES.map(([id, label, ico]) => h('button', { type: 'button', class: `sys-opt ${id}`, onclick: (e) => { game = id; e.currentTarget.closest('form').requestSubmit(); } },
        h('span', { class: 'sys-opt-txt' }, h('strong', { class: 'sys-opt-name pick-h-ico' }, conditionIcon(ico), label), id === 'fantasy' ? h('small', {}, t('5ª edizione e 5.5 insieme')) : null),
        h('span', { class: 'sys-opt-go' }, icon('plus')))))),
    outside: true,
    actions: [{ label: t('Annulla'), value: null }, { label: 'ok', value: () => !!game, cls: 'primary sys-hidden' }],
  });
  if (!ok) return;
  try { location.hash = hrefOf(store.createParty(name.value.trim() || t('Gruppo {gioco}', { gioco: gameName(game) }), game)); } catch (e) { toast(e.message, 'err'); }
}

async function renameParty(g) {
  const name = h('input', { class: 'input', type: 'text', maxlength: 60, value: g.name, 'aria-label': t('Nome del gruppo'), autocomplete: 'off' });
  const v = await modal({ title: t('Rinomina il gruppo'), body: name, outside: true, actions: [{ label: t('Annulla'), value: null }, { label: t('Salva'), value: () => name.value.trim(), cls: 'primary' }] });
  if (v) store.renameParty(g.id, v);
  return !!v;
}

/** Sezione nella home: un riquadro per gruppo, o come iniziare. */
export function partySection() {
  const list = store.parties();
  return h('section', { class: 'home-sec' },
    h('div', { class: 'home-sec-head' }, h('h2', {}, t('Gruppi')), h('span', { class: 'count' }, list.length || '')),
    list.length ? null : h('p', { class: 'muted intro' }, t('Conduci tu la partita? Crea un gruppo e carica i file dei personaggi dei tuoi giocatori per confrontarli tutti insieme. Restano separati dai tuoi.')),
    list.map((g) => h('a', { class: 'party-link', href: hrefOf(g) },
      h('span', { class: 'party-names' }, h('strong', {}, g.name), h('small', {}, `${gameName(g.game)} · ${g.characters.length === 1 ? t('1 personaggio') : t('{n} personaggi', { n: g.characters.length })}`)),
      h('span', { class: 'party-faces', 'aria-hidden': 'true' }, g.characters.slice(0, 6).map(avatar)),
      icon('down'))),
    h('button', { type: 'button', class: 'pdf-add party-add', onclick: newParty }, icon('plus'), h('span', {}, t('Nuovo gruppo'))));
}

// Salva una modifica al gruppo; se non c'è spazio lo dice e restituisce false.
function save(gid, patch) {
  try { store.updateParty(gid, patch); return true; } catch (e) { toast(e.message, 'error', 6000); return false; }
}

/** Pulsante delle note di chi conduce su un personaggio: restano anche quando si carica il file aggiornato. */
function noteButton(gid, c) {
  const text = () => store.party(gid)?.notes?.[c.id] || '';
  const b = h('button', { type: 'button', class: 'note-btn' }, icon('note'));
  const draw = () => {
    b.classList.toggle('has', !!text());
    b.title = text() ? text().slice(0, 200) : t('Le tue note');
    b.setAttribute('aria-label', t('Le tue note su {nome}', { nome: c.name }));
  };
  b.addEventListener('click', async () => {
    const ta = h('textarea', { class: 'input party-note', rows: 8, maxlength: 20000, placeholder: t('Segreti, agganci per la storia, cose da ricordare…'), 'aria-label': t('Le tue note su {nome}', { nome: c.name }) });
    ta.value = text();
    const persistNote = () => { const notes = { ...store.party(gid)?.notes }; if (ta.value.trim()) notes[c.id] = ta.value; else delete notes[c.id]; if (ta.value !== text()) save(gid, { notes }); };
    ta.addEventListener('change', persistNote); // anche se si cambia pagina con la finestra aperta
    await modal({ title: t('Le tue note su {nome}', { nome: c.name }), wide: true, outside: true,
      body: h('div', { class: 'stack gap' }, ta, h('p', { class: 'muted small' }, t('Il giocatore non le vede: restano in questo browser e nel tuo backup completo.'))),
      actions: [{ label: t('Fatto'), value: true, cls: 'primary' }] });
    persistNote(); draw();
  });
  draw();
  return b;
}

/** Scontro: iniziativa, turno, round e PF. Si ridisegna da solo, senza toccare il resto della pagina. */
function combatSection(gid) {
  const box = h('section', { class: 'combat' });
  const group = () => store.party(gid);
  const hpOf = (c) => { // PF segnati nell'ultimo scontro, oppure quelli del file
    const e = new Engine(store.system(c.systemId), c.values);
    const num = (k) => { const r = e.safe(() => e.resolve(k)); return r.ok && Number.isFinite(Number(r.value)) ? Number(r.value) : null; };
    return { cid: c.id, pf: group().pf?.[c.id] ?? num('pf'), max: num('pf_max') };
  };
  const put = (combat) => { if (save(gid, { combat })) draw(); };
  const num = (v) => { const s = String(v).trim().replace(',', '.'); return s !== '' && Number.isFinite(Number(s)) ? Number(s) : null; };

  async function askFoe() {
    const field = (label, attrs) => { const el = h('input', { class: 'input', autocomplete: 'off', ...attrs }); return [el, h('label', { class: 'party-field' }, h('span', { class: 'lbl' }, label), el)]; };
    const [name, f1] = field(t('Nome'), { type: 'text', maxlength: 60 });
    const [init, f2] = field(t('Iniziativa'), { type: 'number', inputmode: 'numeric', step: 'any' });
    const [pf, f3] = field(t('Punti ferita'), { type: 'number', inputmode: 'numeric', min: 0 });
    const [count, f4] = field(t('Quanti'), { type: 'number', inputmode: 'numeric', min: 1, max: 20, value: 1 });
    const ok = await modal({ title: t('Aggiungi allo scontro'), body: h('div', { class: 'stack gap' }, f1, h('div', { class: 'combat-form' }, f2, f3, f4)), outside: true,
      actions: [{ label: t('Annulla'), value: null }, { label: t('Aggiungi'), value: true, cls: 'primary' }] });
    if (!ok || !group()?.combat) return;
    put(addFoes(group().combat, { name: name.value.trim() || t('Avversario'), init: num(init.value), pf: num(pf.value), count: Math.min(20, Math.max(1, Math.round(num(count.value)) || 1)) }, uid));
  }

  function row(x, cb) {
    const c = x.cid && group().characters.find((k) => k.id === x.cid);
    const name = c ? c.name : x.name;
    const now = () => group().combat.order.find((k) => k.id === x.id);
    const pf = h('input', { class: 'input combat-pf', type: 'number', inputmode: 'numeric', min: 0, value: x.pf ?? '', placeholder: '—', 'aria-label': t('{nome}: punti ferita', { nome: name }),
      onchange: () => { const n = num(pf.value); setPf(n === null ? null : Math.max(0, Math.round(n))); } });
    const el = h('li', { dataset: { id: x.id }, class: `combat-row${cb.turn === x.id ? ' now' : ''}${x.pf === 0 ? ' down' : ''}`, 'aria-current': cb.turn === x.id ? 'true' : null });
    // il numero cambia sul posto, senza ridisegnare la riga sotto il dito o il cursore
    const setPf = (n) => { if (!save(gid, { combat: setEntry(group().combat, x.id, { pf: n }) })) return false; pf.value = n ?? ''; el.classList.toggle('down', n === 0); return true; };
    const step = (d) => { const e = now(); if (!e) return false; const n = Math.max(0, Math.min(e.max ?? 9999, (e.pf ?? 0) + d)); return n !== e.pf && setPf(n); };
    const btn = (d, label, title) => { const b = h('button', { type: 'button', class: 'btn ghost sq', 'aria-label': `${title}: ${name}`, title }, label); holdRepeat(b, () => step(d)); return b; };
    el.append(
      h('input', { class: 'input combat-init', type: 'number', inputmode: 'numeric', step: 'any', value: x.init ?? '', placeholder: '–', title: t('Iniziativa'), 'aria-label': t('{nome}: iniziativa', { nome: name }),
        onchange: (e) => save(gid, { combat: setEntry(group().combat, x.id, { init: num(e.target.value) }) }),
        onblur: () => setTimeout(resort),
        // Invio passa all'iniziativa successiva, così si scrivono tutte di fila
        onkeydown: (e) => { if (e.key !== 'Enter') return; e.preventDefault(); const all = [...box.querySelectorAll('.combat-init')]; const next = all[all.indexOf(e.target) + 1]; if (next) { next.focus(); next.select(); } else e.target.blur(); } }),
      h('span', { class: 'combat-name' }, c ? h('a', { href: hrefOf(group(), c) }, name) : name),
      h('button', { type: 'button', class: 'btn ghost sq small combat-first', hidden: !canGoFirst(cb, x.id), title: t('Stessa iniziativa: fai agire prima'), 'aria-label': t('Fai agire prima {nome}', { nome: name }),
        onclick: () => put(goFirst(group().combat, x.id)) }, icon('up')),
      h('span', { class: 'combat-hp' }, btn(-1, '−', t('Togli un punto ferita')), pf, x.max != null ? h('span', { class: 'combat-max' }, `/ ${x.max}`) : null, btn(1, '+', t('Aggiungi un punto ferita'))),
      h('button', { type: 'button', class: 'btn ghost sq small combat-del', title: t('Togli dallo scontro'), 'aria-label': `${t('Togli dallo scontro')}: ${name}`, onclick: () => { keep([now()]); put(dropEntry(group().combat, x.id)); } }, icon('x')));
    return el;
  }
  // finito di scrivere le iniziative le righe si mettono in ordine (non prima: si sposterebbero mentre scrivi)
  function resort() {
    const list = box.querySelector('.combat-list');
    if (!list || box.ownerDocument.activeElement?.matches('.combat-init')) return;
    const ids = group()?.combat?.order.map((x) => x.id) || [];
    const rows = [...list.children];
    if (ids.join() !== rows.map((r) => r.dataset.id).join()) list.append(...ids.map((id) => rows.find((r) => r.dataset.id === id)).filter(Boolean));
    for (const r of rows) r.querySelector('.combat-first').hidden = !canGoFirst(group().combat, r.dataset.id);
  }
  // i PF dei personaggi restano segnati per il prossimo scontro
  const keep = (entries) => { const pf = { ...group().pf }; for (const x of entries) if (x?.cid && x.pf !== null) pf[x.cid] = x.pf; save(gid, { pf }); };

  function draw() {
    const g = group();
    if (!g) return;
    const cb = g.combat;
    if (!cb) {
      box.replaceChildren(h('button', { type: 'button', class: 'btn small', onclick: () => put(startCombat(g.characters.map(hpOf))) }, icon('play'), h('span', {}, t('Inizia uno scontro'))));
      return;
    }
    const out = g.characters.filter((c) => !cb.order.some((x) => x.cid === c.id));
    box.replaceChildren(h('div', { class: 'party-box' },
      h('div', { class: 'combat-head' }, h('h2', {}, t('Scontro')), h('span', { class: 'combat-round' }, cb.turn ? t('Round {n}', { n: cb.round }) : t('Scrivi le iniziative, poi comincia')),
        menuButton([{ label: t('Termina lo scontro'), icon: 'x', danger: true, onClick: async () => {
          if (!(await confirmDialog(t('Terminare lo scontro?'), t('Ordine di iniziativa e avversari si cancellano. I punti ferita dei personaggi restano segnati per il prossimo.'), t('Termina')))) return;
          keep(group().combat.order); put(null);
        } }], { title: t('Altre azioni') })),
      cb.order.length ? h('ol', { class: 'combat-list' }, cb.order.map((x) => row(x, cb))) : h('p', { class: 'muted' }, t('Nessuno nello scontro.')),
      h('div', { class: 'combat-foot' },
        h('button', { type: 'button', class: 'btn small ghost', onclick: askFoe }, icon('plus'), h('span', {}, t('Avversario'))),
        out.map((c) => h('button', { type: 'button', class: 'btn small ghost', onclick: () => put(addMember(group().combat, hpOf(c))) }, icon('plus'), h('span', {}, c.name))),
        h('span', { class: 'combat-turns' },
          cb.turn ? h('button', { type: 'button', class: 'btn small ghost', onclick: () => put(moveTurn(group().combat, -1)) }, t('Indietro')) : null,
          h('button', { type: 'button', class: 'btn small primary', disabled: !cb.order.length, onclick: () => { put(moveTurn(group().combat)); box.querySelector('.combat-turns .primary')?.focus({ preventScroll: true }); } }, cb.turn ? t('Prossimo turno') : t('Comincia'))))));
  }
  draw();
  return box;
}

const redraw = (root, gid) => { const y = window.scrollY; root.replaceChildren(); renderParty(root, gid); window.scrollTo(0, y); };

export function renderParty(root, gid) {
  const g = store.party(gid);
  if (!g) { location.replace('#/'); return; }
  const list = g.characters;
  document.title = `${g.name} · ${t('RPG Sheets')}`;
  const load = async () => { if (await loadPartyFiles(gid)) redraw(root, gid); };
  // le stesse della home, senza elenchi e backup (riguardano i propri personaggi)
  const openSettings = async () => { if (!(await openGeneralSettings())) redraw(root, gid); };
  const header = h('header', { class: 'topbar' },
    h('a', { href: '#/', class: 'btn ghost sq', 'aria-label': t('Indietro'), title: t('Indietro') }, icon('back')),
    h('h1', { class: 'party-title' }, g.name, h('small', {}, gameName(g.game))),
    h('div', { class: 'topbar-actions' },
      h('button', { type: 'button', class: 'btn small', onclick: load }, icon('upload'), h('span', {}, t('Carica'))),
      menuButton([
        { label: t('Rinomina'), icon: 'edit', onClick: async () => { if (await renameParty(g)) redraw(root, gid); } },
        { label: t('Impostazioni'), icon: 'gear', onClick: openSettings },
        { label: t('Elimina il gruppo'), icon: 'trash', danger: true, onClick: async () => {
          if (!(await confirmDialog(t('Eliminare il gruppo?'), t('"{nome}", i suoi personaggi e le tue note verranno tolti da questo browser. I tuoi personaggi restano.', { nome: g.name }), t('Elimina'), true))) return;
          store.deleteParty(gid); location.replace('#/');
        } },
      ], { title: t('Altre azioni') })));

  const main = h('main', { class: 'home party' });
  root.append(header, main);
  reopenSettings(openSettings); // dopo un cambio di lingua
  if (!list.length) {
    main.append(h('p', { class: 'muted intro' }, t('Chiedi ai giocatori di inviarti il personaggio (impostazioni della scheda, "Esporta (.json)"), poi carica qui tutti i file insieme.')),
      h('button', { type: 'button', class: 'pdf-add party-add', onclick: load }, icon('upload'), h('span', {}, t('Carica i personaggi'))));
    return;
  }
  main.append(h('p', { class: 'muted intro' }, t('Valori di quando il giocatore ha inviato il file. Per aggiornarli, carica quello nuovo: sostituisce il vecchio.')), combatSection(gid));

  const rows = list.map((c) => ({ c, s: partySummary(store.system(c.systemId), c.values, plainText) }));
  const who = ({ c, s }, full) => h('div', { class: 'party-who' }, avatar(c),
    h('div', { class: 'party-who-txt' },
      h('a', { href: hrefOf(g, c) }, c.name),
      full ? h('small', {}, s.sub) : null,
      full && c.updatedAt ? h('small', { class: 'muted', title: new Date(c.updatedAt).toLocaleString() }, t('Aggiornato: {quando}', { quando: relativeTime(c.updatedAt) })) : null));
  const remove = (c) => menuButton([
    { label: t('Togli dal gruppo'), icon: 'trash', danger: true, onClick: async () => {
      if (!(await confirmDialog(t('Togliere dal gruppo?'), t('"{nome}" e le tue note su questo personaggio verranno tolti da questo browser.', { nome: c.name }), t('Togli'), true))) return;
      store.removeFromParty(gid, c.id); redraw(root, gid);
    } },
  ], { title: t('Azioni per {nome}', { nome: c.name }) });
  const best = rows[0].s.groups.map((gr, i) => gr.items.map((_, j) => bestOf(rows.map((r) => r.s.groups[i].items[j]))));
  const isBest = (i, j, it) => it.num !== null && it.num === best[i][j];

  main.append(h('section', { class: 'home-sec party-game' },
    // computer: una tabella per argomento, una riga per personaggio
    h('div', { class: 'party-wide' },
      rows[0].s.groups.map((gr, i) => h('div', { class: 'party-box' },
        h('table', { class: 'party-tab' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'party-h' }, gr.title), gr.items.map((it) => h('th', { scope: 'col' }, it.label)), i ? null : h('th', { class: 'party-m' }))),
          h('tbody', {}, rows.map((r) => h('tr', {},
            h('th', { scope: 'row' }, who(r, !i)),
            r.s.groups[i].items.map((it, j) => h('td', { class: isBest(i, j, it) ? 'best' : null }, it.text)),
            i ? null : h('td', { class: 'party-m' }, h('span', { class: 'party-acts' }, noteButton(gid, r.c), remove(r.c))))))))),
      h('div', { class: 'party-box' },
        h('table', { class: 'party-tab texts' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'party-h' }, rows[0].s.texts.length > 1 ? t('Competenze') : rows[0].s.texts[0].label), rows[0].s.texts.map((x, _, all) => h('th', { scope: 'col' }, all.length > 1 ? x.label : '')))),
          h('tbody', {}, rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, who(r)), r.s.texts.map((x) => h('td', {}, x.text || '—')))))))),
    // telefono: un riquadro per personaggio
    h('div', { class: 'party-cards' }, rows.map((r) => h('article', { class: 'party-box' },
      h('div', { class: 'party-card-head' }, who(r, true), h('span', { class: 'party-acts' }, noteButton(gid, r.c), remove(r.c))),
      r.s.groups.map((gr, i) => h('div', { class: 'party-g' }, h('h3', {}, gr.title),
        h('dl', { class: gr.items.length > 8 ? 'five' : null }, gr.items.map((it, j) => h('div', { class: isBest(i, j, it) ? 'best' : null }, h('dt', {}, it.label), h('dd', {}, it.text)))))),
      r.s.texts.filter((x) => x.text).map((x) => h('p', { class: 'party-t' }, h('strong', {}, x.label), ' ', x.text)))))));
}

/** Scheda completa di un personaggio del gruppo: si sfoglia, non si modifica. */
export function renderPartyMember(root, gid, id) {
  const g = store.party(gid);
  const c = g?.characters.find((x) => x.id === id);
  if (!c) { location.replace(g ? hrefOf(g) : '#/'); return; }
  const sys = store.system(c.systemId);
  document.title = `${c.name} · ${t('RPG Sheets')}`;
  applyAccent(document.documentElement, c.options?.accent);
  applyBackground(document, c.options?.background);
  if (sys.theme) document.documentElement.dataset.sheet = sys.theme;
  const sheet = renderSheet({ system: sys, values: structuredClone(c.values), options: c.options || {} }); // una copia: niente si salva
  const src = imageOf(c);
  const main = h('main', { class: 'sheet-main locked readonly' }, sheet.el);
  guardLock(main, { free: READ_FREE, text: t('Sola lettura: è il personaggio di un giocatore') });
  root.append(h('header', { class: `topbar sheet-top locked${sys.theme ? ` ${sys.theme}` : ''}` },
    h('a', { href: hrefOf(g), class: 'btn ghost sq', 'aria-label': t('Indietro'), title: g.name }, icon('back')),
    h('div', { class: 'title-wrap' },
      src ? h('button', { type: 'button', class: 'title-avatar', style: 'pointer-events:auto', 'aria-label': t('Ritratto'), onclick: () => openPortrait(src, null, c.name) }, h('img', { src, alt: '' })) : null,
      h('strong', { class: 'party-name' }, c.name), h('span', { class: 'chip' }, t('Sola lettura'))),
    h('div', { class: 'topbar-actions' }, noteButton(gid, c),
      h('button', { type: 'button', class: 'btn ghost sq search-btn', title: t('Cerca nella scheda'), 'aria-label': t('Cerca nella scheda'), onclick: () => openSheetSearch(sheet.el) }, icon('search')))), main);
}
// ciò che si può toccare in sola lettura: solo per muoversi e leggere
const READ_FREE = '.sec-head, .lgroup-head, .tabs, .feat-toggle, .comp-toggle, .note-btn, .zoomable, .rt-link';
