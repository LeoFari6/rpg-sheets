// Condizioni attive (in ogni scheda con la barra di stato): quelle del manuale (accecato, prono…),
// quelle pronte (benedizione, ira, copertura…) e quelle create dal giocatore. Per chi gioca sono tutte
// "condizioni"; nel codice "effetto" è una condizione con durata, testo e modifiche alle statistiche
// (+2 alla CA…): la scheda le mostra già cambiate, con un segno che dice da dove viene il cambio.
// Attive: quelle del manuale in _condizioni (vedi status.js), le altre in _effetti (vedi engine.js).
// Le durate in round si scrivono solo in round (1 minuto = 10 round si calcola al tavolo), al massimo 600.
import { h, icon, btn, modal, toast, confirmDialog } from './ui.js';
import { libraryHead, libraryFrame, libraryRow, markText, normText } from './library.js';
import { conditionIcon, hasConditionIcon, manualConditions, loadCustomConditions, saveCustomConditions, sheetName } from './conditions.js';
import { BUILTIN_SYSTEMS } from './systems.js';
import { t } from './i18n.js';
import { listKey } from './spells.js';
import { activeEffects, durationOf, effectMods, effectMuls, mulText, modsUnit, numText, MODDABLE, MAX_MOD } from './engine.js';

export const MAX_ROUNDS = 600; // un'ora: il riposo breve li termina comunque

// ---- elenco: le condizioni del manuale, quelle pronte della scheda e le tue --------------
const favName = (n) => String(n || '').trim().toLocaleLowerCase();
/** Condizioni del manuale, come righe del menu: { cond: id, name, testo }. */
const manualRows = (system) => manualConditions(system?.id).map(([id, name, effect]) => ({ cond: id, name: t(name), testo: t(effect) }));
/** Le tue condizioni della scheda. Quelle vecchie (solo nome e testo) durano finché non le togli. */
export function myConditions(system) {
  moveOldFavs(system);
  return loadCustomConditions(system?.id).map(({ effect, ...c }) => ({ ...c, testo: c.testo ?? effect ?? '', durata: c.durata || 'sempre' }));
}
// `effect` è una copia del testo: la legge chi cerca una condizione per id (conditionInfo)
function saveMine(list, system) {
  try { saveCustomConditions(list.map((c) => ({ ...c, effect: c.testo || '' })), system?.id); return true; } catch (e) { toast(e.message, 'error', 5000); return false; }
}
const addMine = (e, system) => {
  const { id, preset, ...tpl } = e;
  return saveMine([...myConditions(system), { ...tpl, id: newId('cp') }], system);
};
/** C'è già una condizione con questo nome (manuale, pronta o tua, tranne `exceptId`)? */
const nameTaken = (name, system, exceptId) => [...manualRows(system), ...presetEffects(system), ...myConditions(system).filter((c) => c.id !== exceptId)]
  .some((c) => favName(c.name) === favName(name));

// ---- preferite: quelle con la stella, in cima al menu (salvate in questo browser, un elenco per scheda) ----
export const MAX_FAVS = 30;
const FAV_KEY = 'gdr-schede/effetti-preferiti';
const favKey = (e) => (e.cond ? `c:${e.cond}` : e.preset ? `p:${e.preset}` : `n:${favName(e.name)}`);
function readFavs(system) {
  try {
    const v = JSON.parse(localStorage.getItem(listKey(FAV_KEY, system?.id)) || '[]');
    return Array.isArray(v) ? v.filter((e) => e && String(e.name || '').trim()).slice(0, MAX_FAVS).map((e) => (e.cond ? e : presetOf(e, system) || e)) : [];
  } catch { return []; }
}
function saveFavs(list, system) {
  try { localStorage.setItem(listKey(FAV_KEY, system?.id), JSON.stringify(list.slice(0, MAX_FAVS))); } catch { toast(t('spazio di archiviazione del browser esaurito'), 'error'); }
}
// i preferiti creati quando non c'era un elenco unico stavano solo lì: si copiano tra le tue condizioni
function moveOldFavs(system) {
  const list = loadCustomConditions(system?.id);
  const has = (e) => list.some((c) => favName(c.name) === favName(e.name));
  const old = readFavs(system).filter((e) => !e.cond && !e.preset && !has(e));
  if (old.length) saveMine([...list.map((c) => ({ ...c, testo: c.testo ?? c.effect ?? '', durata: c.durata || 'sempre' })), ...old.map(({ id, ...e }) => ({ ...e, id: newId('cp') }))], system);
}
/**
 * Una volta sola per scheda: le condizioni create quando si chiamavano effetti e ancora attive su un personaggio
 * entrano nell'elenco, così si possono modificare. Dopo, eliminandole dall'elenco non tornano.
 */
export function gatherActive(characters) {
  for (const system of BUILTIN_SYSTEMS) {
    const flag = listKey('gdr-schede/condizioni-raccolte', system.id);
    try {
      if (localStorage.getItem(flag)) continue;
      const own = characters.filter((c) => c.systemId === system.id).flatMap((c) => activeEffects(c.values)).filter((e) => !presetOf(e, system));
      let ok = true;
      for (const e of own) if (!nameTaken(e.name, system)) ok = addMine(e, system) && ok;
      if (ok) localStorage.setItem(flag, '1');
    } catch { /* archivio non disponibile: si riprova al prossimo avvio */ }
  }
}
const isFav = (e, system) => readFavs(system).some((f) => favKey(f) === favKey(e));
const removeFav = (e, system) => saveFavs(readFavs(system).filter((f) => favKey(f) !== favKey(e)), system);
/** Mette tra le preferite; false (con un avviso) se sono già al massimo. */
function addFav(e, system) {
  const list = readFavs(system);
  if (list.some((f) => favKey(f) === favKey(e))) return true;
  if (list.length >= MAX_FAVS) { toast(t('Al massimo {n} condizioni preferite: togline una per aggiungerne altre.', { n: MAX_FAVS }), 'error', 4000); return false; }
  saveFavs([...list, e.cond ? { cond: e.cond, name: e.name } : (({ id, ...tpl }) => tpl)(e)], system);
  return true;
}

/** Effetti validi del personaggio. */
export const effectList = activeEffects;

/** Durata leggibile: "7 round". */
export const fmtRounds = (n) => t('{n} round', { n: Math.max(0, Math.round(Number(n) || 0)) });

const DUR_LABEL = { round: 'Round', breve: 'Fino al riposo breve', lungo: 'Fino al riposo lungo', sempre: 'Finché non la tolgo' };
const DUR_SHORT = { breve: 'fino al riposo breve', lungo: 'fino al riposo lungo', sempre: 'attiva' };

/** Durata in breve, per l'etichetta: "7 round", "riposo lungo", "attiva". */
export const fmtDuration = (e) => (durationOf(e) === 'round' ? fmtRounds(e.rounds) : t(DUR_SHORT[durationOf(e)]));

/** Passano `n` round: { left (effetti rimasti), ended (nomi finiti) }. Gli effetti senza round restano. */
export function passRounds(list, n = 1) {
  const left = [], ended = [];
  for (const e of list) {
    if (durationOf(e) !== 'round') { left.push(e); continue; }
    const r = Number(e.rounds) - n;
    if (r > 0) left.push({ ...e, rounds: r }); else ended.push(e.name);
  }
  return { left, ended };
}

/** Effetti che restano dopo un riposo: il breve fa passare un'ora, il lungo lascia solo quelli "finché non lo tolgo". */
export function afterRest(list, kind) {
  if (kind === 'lungo') return list.filter((e) => durationOf(e) === 'sempre');
  return passRounds(list.filter((e) => durationOf(e) !== 'breve'), MAX_ROUNDS).left;
}

// la casella del testo cresce con quello che si scrive
const autoGrow = (ta) => { const fit = () => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 2}px`; }; ta.addEventListener('input', fit); requestAnimationFrame(fit); return ta; };
const signed = (n) => (n > 0 ? `+${numText(n)}` : `−${numText(Math.abs(n))}`);
const cleanLabel = (s) => String(t(s || '')).replace(/\{[^{}]*\}/g, '').replace(/\s*·\s*$/, '').trim();

/** Statistiche che un effetto può cambiare, per sezione: [{ label, fields: [{ key, label, decimal }] }]. */
// La scheda dice quali (system.effects: sezioni, campi in più, campi da saltare): solo quelle che
// un effetto cambia davvero al tavolo (caratteristiche, CA, tiri salvezza, abilità…), niente livello o monete.
export function moddableGroups(system) {
  const cfg = system?.effects;
  if (!cfg) return [];
  const skip = new Set(cfg.skip || []);
  const all = new Map((system.sections || []).flatMap((s) => s.fields || []).filter((f) => f.key).map((f) => [f.key, f]));
  return (system.sections || []).filter((s) => (cfg.sections || []).includes(s.id)).map((s) => ({
    id: s.id,
    label: cleanLabel(cfg.labels?.[s.id] || s.title || s.id),
    fields: [
      ...(s.fields || []).filter((f) => f.key && MODDABLE.has(f.type) && !f.hidden && !skip.has(f.key)).map((f) => ({ key: f.key, label: cleanLabel(f.label) || f.key })),
      ...(cfg.extra || []).filter(([sid, key]) => sid === s.id && all.has(key)).map(([, key, label, decimal]) => ({ key, label: cleanLabel(label), ...(decimal ? { decimal } : {}) })),
    ],
  })).filter((g) => g.fields.length);
}

/** Finestra per scegliere la statistica da cambiare (`current` = quella di adesso). Restituisce la chiave, o null. */
async function pickStat(system, current = '') {
  const groups = moddableGroups(system);
  let result = null, first = null;
  const finish = (key) => { result = key; frame.body.closest('form').requestSubmit(); };
  const frame = libraryFrame({
    title: t('Quale statistica cambia?'), placeholder: t('Cerca statistica…'),
    onQuery: (q) => draw(q), onEnter: () => first && finish(first),
  });
  // "Acrobazia (Des)": la caratteristica tra parentesi va a parte, più chiara
  const optText = (label, q) => {
    const [, name, note] = /^(.*?)\s*\(([^()]{2,5})\)$/.exec(label) || [null, label, ''];
    return h('span', { class: 'stat-opt-txt' }, h('span', {}, markText(name, q)), note ? h('small', {}, note) : null);
  };
  const draw = (q = '') => {
    first = null;
    const boxes = groups.map((g) => {
      const list = g.fields.filter((f) => !q || normText(`${f.label} ${g.label}`).includes(q));
      if (!list.length) return null;
      first ||= list[0].key;
      return h('section', { class: 'stat-group' }, h('div', { class: 'lib-group' }, g.label),
        h('div', { class: 'stat-opts' }, list.map((f) => h('button', { type: 'button', class: 'stat-opt', 'aria-pressed': String(f.key === current), onclick: () => finish(f.key) }, optText(f.label, q), f.key === current ? icon('check') : null))));
    }).filter(Boolean);
    frame.list.replaceChildren(...(boxes.length ? boxes : [h('div', { class: 'lib-empty' }, h('p', {}, t('Niente trovato per «{q}».', { q: frame.input.value.trim() })))]));
  };
  draw();
  frame.foot.remove();
  const open = modal({ cls: 'lib-modal stat-menu', wide: true, outside: true, body: frame.body, actions: [{ label: 'ok', value: true, cls: 'primary sys-hidden' }] });
  frame.input.blur(); // la tastiera si apre solo se tocchi la ricerca (telefono)
  frame.list.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'center' });
  await open;
  return result;
}

/** Nome leggibile di una statistica ("Classe armatura"), o la chiave se non c'è più. */
export function statLabel(system, key) {
  for (const g of moddableGroups(system)) {
    const f = g.fields.find((x) => x.key === key);
    const as = system.effects.names?.[g.id]; // es. "Tiro salvezza su Destrezza": da sola sembrerebbe la caratteristica
    if (f) return as ? t(as, { nome: f.label }) : f.label;
  }
  const f = (system?.sections || []).flatMap((s) => s.fields || []).find((x) => x.key === key); // es. la velocità, che è un testo
  return cleanLabel(f?.label) || key;
}

/** Riassunto delle modifiche: "CA +2 · Forza −1". */
export const modsSummary = (e, system) => [...effectMods(e).map((m) => `${statLabel(system, m.key)} ${signed(m.val)}`),
  ...effectMuls(e).map((m) => `${statLabel(system, m.key)} ${mulText(m.mul)}`)].join(' · ');

const newId = (prefix = 'ef') => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ---- effetti pronti: li dà la scheda (effects.presets), nome e testo nella lingua in uso ----
export const presetEffects = (system) => (system?.effects?.presets || []).map(({ id, ...p }) => ({ ...p, preset: id, name: t(p.name), ...(p.testo ? { testo: t(p.testo) } : {}) }));
/**
 * Se `e` è un effetto pronto, quello della scheda (con nome, testo e icona di adesso), altrimenti null.
 * Gli effetti pronti non si modificano: si leggono e si tolgono. Si riconoscono da `preset`
 * (quelli aggiunti prima che ci fosse, da nome e testo uguali).
 */
export const presetOf = (e, system) => presetEffects(system).find((p) => (e?.preset ? e.preset === p.preset
  : p.name === e?.name && p.testo === e?.testo && !effectMods(e).length)) || null;

// cosa si legge sotto il nome: durata, statistiche cambiate, testo
const describe = (e, system, first = null) => [first || (e.cond ? null : durationOf(e) === 'round' ? fmtDuration(e) : t(DUR_LABEL[durationOf(e)])), modsSummary(e, system), e.testo]
  .filter(Boolean).join(' · ');
const badgeOf = (e) => (e.cond ? conditionIcon(e.cond) || icon('list') : effectIcon(e));
const groupHead = (title, count) => h('div', { class: 'lib-group' }, title, h('small', {}, String(count)));

/**
 * Menu per attivare una condizione: preferite, tue, pronte e del manuale, o una nuova.
 * `active` = effetti attivi; `conditions()` = condizioni attive per id [{ id, name, effect, on, custom }];
 * `exhaustion` = riquadro dell'indebolimento (o null).
 * Restituisce { add: effetto } da attivare subito, { edit: modello } da aprire prima nella finestra (anche
 * vuoto: condizione nuova), { open: effetto } già attivo, { cond: { id, name, on } } da attivare o (se `on`) da leggere, o null.
 */
export async function pickEffect(system, active = [], { conditions = () => [], exhaustion = null } = {}) {
  const manual = manualRows(system);
  const presets = presetEffects(system);
  const onIds = conditions().filter((c) => c.on);
  // tue: l'elenco, più quelle attive su questo personaggio che nell'elenco non ci sono più
  // una preferita tolta con la stella resta in cima finché il menu è aperto (per rimetterla)
  let mine = [];
  let favs = [];
  const load = () => {
    mine = myConditions(system);
    for (const c of onIds) if (c.custom && !mine.some((m) => m.id === c.id)) mine.push({ id: c.id, name: c.name, testo: c.effect, durata: 'sempre', gone: true });
    const all = [...manual, ...presets, ...mine];
    favs = readFavs(system).map((f) => all.find((e) => favKey(e) === favKey(f))).filter(Boolean);
  };
  load();
  let result = null;
  let q = '';
  let first = null; // ciò che sceglie Invio
  const finish = (r) => { result = r; frame.body.closest('form').requestSubmit(); };
  const frame = libraryFrame({
    title: t('Aggiungi una condizione'),
    placeholder: t('Cerca condizione…'),
    onQuery: (x) => { q = x; draw(); },
    onEnter: () => first?.(),
  });
  const toggleFav = (e) => {
    if (isFav(e, system)) removeFav(e, system);
    else {
      if (!addFav(e, system)) return;
      if (!favs.includes(e)) favs.push(e);
    }
    redraw();
  };
  const redraw = () => { // senza perdere il punto in cui sei
    const boxes = [frame.list, manualBox, otherBox];
    const tops = boxes.map((b) => b.scrollTop);
    draw();
    boxes.forEach((b, i) => { b.scrollTop = tops[i]; });
  };
  // matita: modifica (o elimina) quella dell'elenco, poi si torna al menu
  const editMine = async (e) => { if (await editEffect(e, system, null, { library: true })) { load(); redraw(); } };
  const row = (e) => {
    const byId = onIds.find((c) => c.id === (e.cond || e.id)); // attiva per id: del manuale, o tua di prima dell'elenco unico
    const eff = e.cond ? null : active.find((x) => favName(x.name) === favName(e.name));
    const on = !!(byId || eff);
    const { id, gone, ...tpl } = e;
    const pick = () => finish(byId || e.cond ? { cond: { id: e.cond || e.id, name: e.name, on } } : eff ? { open: eff } : { add: { ...tpl, id: newId() } });
    first ||= pick;
    const fav = isFav(e, system);
    const starText = fav ? t('Togli «{nome}» dalle preferite', { nome: e.name }) : t('Aggiungi «{nome}» alle preferite', { nome: e.name });
    const editText = t('Modifica «{nome}»', { nome: e.name });
    return h('div', { class: 'lib-row eff-row' },
      h('button', { type: 'button', class: 'eff-pick', title: on ? t('Già attiva') : t('Attiva questa condizione'), onclick: pick },
        h('span', { class: `lib-badge${on ? ' on' : ''}` }, badgeOf(e)),
        h('span', { class: 'lib-txt' },
          h('strong', {}, markText(e.name, q)),
          h('small', { class: 'clamp' }, describe(e, system, on ? t('Già attiva') : null)))),
      e.cond || e.preset || gone ? null : h('button', { type: 'button', class: 'eff-row-btn', title: editText, 'aria-label': editText, onclick: () => editMine(e) }, icon('edit')),
      gone ? null : h('button', { type: 'button', class: 'eff-row-btn eff-star', title: starText, 'aria-label': starText, 'aria-pressed': String(fav), onclick: () => toggleFav(e) }, icon('star')));
  };
  const group = (title, list, count = list.length) => (list.length ? [groupHead(title, count), ...list.map(row)] : []);
  // due colonne, ognuna scorre per conto suo: a sinistra quelle del manuale, a destra preferite, tue e pronte;
  // se una è vuota l'altra prende tutta la larghezza. Dove non ci stanno (telefono) è un elenco solo, con le preferite in cima.
  const manualBox = h('div', { class: 'eff-col' });
  const favBox = h('div', { class: 'eff-part eff-favs' });
  const mineBox = h('div', { class: 'eff-part' });
  const readyBox = h('div', { class: 'eff-part' });
  const otherBox = h('div', { class: 'eff-col eff-col-eff' }, favBox, mineBox, readyBox);
  const total = () => manual.length + presets.length + mine.length;
  function draw() {
    first = null;
    frame.setCount(total() ? String(total()) : '');
    const hit = (e) => !q || normText(`${e.name} ${e.testo || ''}`).includes(q);
    const exh = exhaustion && (!q || normText(t('Indebolimento')).includes(q)) ? [exhaustion] : [];
    favBox.replaceChildren(...group(t('Preferite'), favs.filter(hit), `${readFavs(system).length}/${MAX_FAVS}`));
    manualBox.replaceChildren(...exh, ...group(t('Dal manuale'), manual.filter(hit)));
    mineBox.replaceChildren(...group(t('Le tue'), mine.filter(hit)));
    readyBox.replaceChildren(...group(t('Effetti'), presets.filter(hit)));
    const other = [favBox, mineBox, readyBox].some((b) => b.firstChild);
    const cols = [manualBox.firstChild ? manualBox : null, other ? otherBox : null].filter(Boolean);
    frame.list.classList.toggle('one', cols.length === 1);
    frame.list.classList.toggle('eff-cols', cols.length > 0);
    if (cols.length) { frame.list.replaceChildren(...cols); return; }
    const typed = frame.input.value.trim().slice(0, 60);
    if (typed) {
      first = () => finish({ edit: { name: typed, durata: 'round' } });
      frame.list.replaceChildren(libraryRow({ badge: icon('plus'), badgeCls: 'mine', name: typed, sub: t('Crea una condizione con questo nome'), onClick: first, end: h('span', {}) }));
    } else {
      frame.list.replaceChildren(h('div', { class: 'lib-empty' }, h('span', { class: 'lib-empty-ico' }, conditionIcon(system?.effects?.icon) || conditionIcon('effetto')),
        h('p', {}, t('Ancora nessuna condizione: creane una e la ritrovi qui, per tutti i personaggi con questa scheda.'))));
    }
  }
  draw();
  frame.foot.append(
    h('button', { type: 'button', class: 'btn small', onclick: async () => { await openConditionList(system?.id); load(); draw(); } }, conditionIcon('elenco'), h('span', {}, t('Elenco condizioni'))),
    h('span', { class: 'lib-sp' }),
    h('button', { type: 'button', class: 'btn small primary', onclick: () => finish({ edit: null }) }, icon('plus'), h('span', {}, t('Nuova condizione'))));
  const open = modal({ cls: `lib-modal eff-menu${total() > 7 ? '' : ' eff-few'}`, wide: true, outside: true, body: frame.body, actions: [{ label: 'ok', value: true, cls: 'primary sys-hidden' }] });
  frame.input.blur(); // la tastiera si apre solo se tocchi la ricerca (telefono)
  await open;
  return result;
}

// ---- condizione collegata a un privilegio a usi: si accende consumando un uso ----------------
/** Cosa si salva nel privilegio: { cond, name } del manuale, { preset, name } pronta, o una copia di una delle tue (vale anche se la elimini o esporti il personaggio). */
export const conditionRef = (e) => (e.cond ? { cond: e.cond, name: e.name } : e.preset ? { preset: e.preset, name: e.name } : { ...e });
/** La condizione collegata com'è adesso nell'elenco; se non c'è più, la copia. Null se non si trova. */
export function resolveRef(ref, system) {
  if (!ref) return null;
  if (ref.cond) return manualRows(system).find((c) => c.cond === ref.cond) || null;
  if (ref.preset) return presetEffects(system).find((p) => p.preset === ref.preset) || null;
  const mine = myConditions(system);
  return mine.find((c) => c.id === ref.id) || mine.find((c) => favName(c.name) === favName(ref.name)) || ref;
}
/**
 * Valori da cambiare per accendere la condizione collegata: { name, already, changes: { chiave: valore } }.
 * Se è già attiva non si aggiunge un'altra volta: ricomincia la sua durata.
 */
export function activateRef(values, ref, system) {
  const e = resolveRef(ref, system);
  if (!e) return null;
  const ids = Array.isArray(values._condizioni) ? values._condizioni : [];
  const byId = e.cond || e.id;
  if (byId && ids.includes(byId)) return { name: e.name, already: true, changes: {} };
  if (e.cond) return { name: e.name, already: false, changes: { _condizioni: [...ids, e.cond] } };
  const list = Array.isArray(values._effetti) ? values._effetti : [];
  const old = activeEffects(values).find((x) => (e.preset && x.preset === e.preset) || favName(x.name) === favName(e.name));
  const next = { ...e, id: old?.id || newId() };
  return { name: e.name, already: !!old, changes: { _effetti: old ? list.map((x) => (x === old ? next : x)) : [...list, next] } };
}
/** Finestra per scegliere la condizione da collegare. Restituisce il riferimento, '' (nessuna) o null (annulla). */
export async function chooseCondition(system, current = null) {
  let result = null, first = null, q = '';
  const finish = (r) => { result = r; frame.body.closest('form').requestSubmit(); };
  const now = resolveRef(current, system);
  const frame = libraryFrame({
    title: t('Quale condizione si attiva?'), subtitle: t('Si accende da sola quando consumi un uso del privilegio.'), placeholder: t('Cerca condizione…'),
    onQuery: (x) => { q = x; draw(); }, onEnter: () => first?.(),
  });
  const draw = () => {
    first = null;
    const row = (e) => {
      const pick = () => finish(conditionRef(e));
      first ||= pick;
      const on = !!now && favKey(now) === favKey(e);
      return libraryRow({ badge: badgeOf(e), badgeCls: on ? 'on' : '', name: e.name, q, sub: describe(e, system), clamp: true, onClick: pick, end: h('span', { class: 'lib-go' }, on ? icon('check') : null) });
    };
    const hit = (e) => !q || normText(`${e.name} ${e.testo || ''}`).includes(q);
    const group = (title, list) => { const l = list.filter(hit); return l.length ? [groupHead(title, l.length), ...l.map(row)] : []; };
    const rows = [...group(t('Le tue'), myConditions(system)), ...group(t('Effetti'), presetEffects(system)), ...group(t('Dal manuale'), manualRows(system))];
    frame.list.replaceChildren(...(rows.length ? rows : [h('div', { class: 'lib-empty' }, h('p', {}, q ? t('Niente trovato per «{q}».', { q: frame.input.value.trim() }) : t('Ancora nessuna condizione: creane una e la ritrovi qui, per tutti i personaggi con questa scheda.')))]));
  };
  draw();
  frame.foot.append(...[
    current ? h('button', { type: 'button', class: 'btn small', onclick: () => finish('') }, h('span', {}, t('Nessuna'))) : null,
    h('span', { class: 'lib-sp' }),
    h('button', { type: 'button', class: 'btn small primary', onclick: async () => {
      const v = await editEffect(null, system, null, { library: true });
      const made = v && v !== 'remove' && myConditions(system).find((c) => favName(c.name) === favName(v.name));
      if (made) finish(conditionRef(made));
    } }, icon('plus'), h('span', {}, t('Nuova condizione')))].filter(Boolean));
  const open = modal({ cls: 'lib-modal lib-tall', wide: true, outside: true, body: frame.body, actions: [{ label: 'ok', value: true, cls: 'primary sys-hidden' }] });
  frame.input.blur(); // la tastiera si apre solo se tocchi la ricerca (telefono)
  await open;
  return result;
}

/** Finestra "Elenco condizioni" della scheda `sysId`: le tue (da creare, modificare, eliminare), quelle pronte e quelle del manuale. */
export async function openConditionList(sysId) {
  const system = BUILTIN_SYSTEMS.find((s) => s.id === sysId);
  let q = '';
  let show = 'tutte';
  const manual = manualRows(system), presets = presetEffects(system);
  const chips = [['tutte', t('Tutte')], ['tue', t('Le tue')], presets.length ? ['pronte', t('Effetti')] : null, manual.length ? ['manuale', t('Dal manuale')] : null].filter(Boolean);
  const frame = libraryFrame({
    title: t('Elenco condizioni'), subtitle: sheetName(sysId), placeholder: t('Cerca condizione…'),
    onQuery: (x) => { q = x; draw(); },
    chips: chips.length > 2 ? { items: chips, current: 'tutte', onPick: (v) => { show = v; draw(); } } : null,
  });
  const edit = async (c) => { if (await editEffect(c, system, null, { library: true })) draw(); };
  const draw = () => {
    const hit = (e) => !q || normText(`${e.name} ${e.testo || ''}`).includes(q);
    const pick = (kind, list) => (show === 'tutte' || show === kind ? list.filter(hit) : []);
    const mine = pick('tue', myConditions(system)), ready = pick('pronte', presets), book = pick('manuale', manual);
    const n = mine.length + ready.length + book.length;
    const tot = myConditions(system).length + presets.length + manual.length;
    frame.setCount(!tot ? '' : n === tot ? String(n) : t('{n} di {tot}', { n, tot }));
    const row = (e) => libraryRow({
      badge: badgeOf(e), badgeCls: e.cond || e.preset ? '' : 'mine', name: e.name, q, sub: describe(e, system), clamp: true,
      onClick: e.cond || e.preset ? null : () => edit(e),
      end: e.cond || e.preset ? null : h('span', { class: 'lib-go lib-edit' }, icon('edit')), // sempre in vista: le tue si modificano
    });
    const group = (title, list) => (list.length ? [groupHead(title, list.length), ...list.map(row)] : []);
    const rows = [];
    if (mine.length) rows.push(...group(t('Le tue'), mine));
    else if (!q && !tot) {
      rows.push(h('div', { class: 'lib-empty' }, h('span', { class: 'lib-empty-ico' }, conditionIcon(system?.effects?.icon) || conditionIcon('effetto')),
        h('p', {}, t('Ancora nessuna condizione: creane una e la ritrovi qui, per tutti i personaggi con questa scheda.'))));
    } else if (!q && (show === 'tutte' || show === 'tue')) {
      rows.push(groupHead(t('Le tue'), 0), h('div', { class: 'lib-empty small' }, h('p', {}, t('Ancora nessuna: aggiungi quelle della tua campagna (es. Maledetto, Benedetto, Sanguinante).'))));
    }
    rows.push(...group(t('Effetti'), ready), ...group(t('Dal manuale'), book));
    if (!rows.length) rows.push(h('div', { class: 'lib-empty' }, h('p', {}, t('Niente trovato per «{q}».', { q: frame.input.value.trim() }))));
    frame.list.replaceChildren(...rows);
  };
  draw();
  frame.foot.append(
    h('p', { class: 'lib-note' }, t('Le condizioni che aggiungi si possono scegliere in tutti i personaggi con la scheda {scheda}. Restano salvate su questo dispositivo.', { scheda: sheetName(sysId) })),
    h('span', { class: 'lib-sp' }),
    btn(t('Nuova condizione'), () => edit(null), { iconName: 'plus', cls: 'small primary' }));
  await modal({ cls: `lib-modal${manual.length + presets.length + myConditions(system).length > 7 ? ' lib-tall' : ''}`, wide: true, outside: true, body: frame.body, actions: [{ label: 'ok', value: true, cls: 'primary sys-hidden' }] });
}

/**
 * Finestra per creare o modificare una condizione. `system` serve per scegliere le statistiche;
 * `tpl` = modello con cui riempirne una nuova. Una condizione nuova si salva anche nell'elenco.
 * `library`: si modifica quella dell'elenco (`orig` = una delle tue, o null), senza attivarla su nessuno.
 * Restituisce la condizione, 'remove' se la togli (o la elimini dall'elenco), null se annulli.
 */
export async function editEffect(orig, system = null, tpl = null, { library = false } = {}) {
  let result = null;
  const cfg = system?.effects || {}; // testi ed esempi propri della scheda (es. droghe e programmi in Cyberpunk)
  let dur = orig ? durationOf(orig) : 'round';
  const name = h('input', { class: 'eff-name', type: 'text', value: orig?.name || '', placeholder: t(cfg.namePh || 'es. Ispirazione bardica, Ira, Benedizione'), 'aria-label': t('Nome della condizione'), maxlength: 60 });
  const amount = h('input', { class: 'eff-amount', type: 'number', inputmode: 'numeric', min: 1, max: MAX_ROUNDS, value: orig && durationOf(orig) === 'round' ? Number(orig.rounds) : 10, 'aria-label': t('Round') });
  const step = (d) => { amount.value = String(Math.max(1, Math.min(MAX_ROUNDS, (Number(amount.value) || 0) + d))); };
  const testo = autoGrow(h('textarea', { class: 'input eff-text', rows: 2, value: orig?.testo || '', placeholder: t(cfg.textPh || 'es. Un dado d6 da aggiungere a una prova, un attacco o un tiro salvezza entro 10 minuti') }));
  const stepBtn = (label, d, aria) => h('button', { type: 'button', class: 'eff-step', 'aria-label': aria, onclick: () => step(d) }, label);

  // durata: quattro scelte; con "Round" compare il contatore
  const roundsBox = h('div', { class: 'eff-field' }, h('span', { class: 'lbl' }, orig && durationOf(orig) === 'round' ? t('Round rimasti') : t('Durata in round')),
    h('div', { class: 'eff-stepper' }, stepBtn('−', -1, t('Un round in meno')), amount, stepBtn('+', 1, t('Un round in più'))),
    h('p', { class: 'eff-hint' }, conditionIcon('clessidra'), h('span', {}, t(cfg.roundHint || '1 minuto = 10 round. "Fine round" toglie un round; il riposo breve fa passare un\'ora.'))));
  // durate offerte: tutte, o quelle della scheda (senza riposi niente "fino al riposo"); quella già scelta resta
  const durKeys = Object.keys(DUR_LABEL).filter((k) => !cfg.durations || cfg.durations.includes(k) || k === dur);
  const durBtns = durKeys.map((k) => h('button', { type: 'button', class: 'eff-dur', dataset: { d: k }, onclick: () => { dur = k; drawDur(); } }, t(DUR_LABEL[k])));
  const drawDur = () => {
    durBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.d === dur)));
    roundsBox.hidden = dur !== 'round';
  };
  drawDur();

  // icona (solo se la scheda ne offre, es. i dadi in D&D): "secondo la durata" o una delle icone
  // (più quella che l'effetto ha già, es. da un effetto pronto)
  const own = (orig || tpl)?.icon;
  const icons = [...new Set([...(own ? [own] : []), ...(system?.effects?.icons || [])])].filter(hasConditionIcon);
  let ico = icons.includes(orig?.icon) ? orig.icon : '';
  const icoBtns = icons.length ? ['', ...icons].map((id) => h('button', {
    type: 'button', class: 'eff-ico', dataset: { i: id },
    title: id ? t('Icona: {nome}', { nome: id }) : t('Icona secondo la durata'), 'aria-label': id ? t('Icona: {nome}', { nome: id }) : t('Icona secondo la durata'),
    onclick: () => { ico = id; drawIco(); },
  }, id ? conditionIcon(id) : h('span', { class: 'eff-ico-auto' }, t('Auto')))) : [];
  const drawIco = () => icoBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.i === ico)));
  drawIco();

  // modifiche alle statistiche: [statistica] [− valore +] [✕]
  const groups = moddableGroups(system);
  const mods = effectMods(orig).map((m) => ({ ...m }));
  const modsBox = h('div', { class: 'eff-mods' });
  const decimal = (key) => !!groups.flatMap((g) => g.fields).find((f) => f.key === key)?.decimal;
  const fit = (m, v) => { // numeri interi, tranne dove serve la virgola (velocità: 1,5 m scritto a mano)
    const n = Number(String(v).replace(',', '.')) || 0;
    return Math.max(-MAX_MOD, Math.min(MAX_MOD, decimal(m.key) ? Math.round(n * 100) / 100 : Math.round(n)));
  };
  const drawMods = () => modsBox.replaceChildren(
    ...mods.map((m, i) => {
      const val = h('input', { class: 'input eff-mod-val', type: 'number', step: 'any', inputmode: decimal(m.key) ? 'decimal' : 'numeric', value: m.val, 'aria-label': t('Di quanto'),
        oninput: () => { m.val = fit(m, val.value); } });
      const bump = (d) => { m.val = fit(m, (Number(m.val) || 0) + d); val.value = String(m.val); };
      const change = async () => {
        const key = await pickStat(system, m.key);
        if (!key || key === m.key) return;
        m.key = key;
        m.val = fit(m, m.val);
        drawMods();
      };
      return h('div', { class: 'eff-mod' },
        h('button', { type: 'button', class: 'input eff-stat', title: t('Cambia statistica'), onclick: change }, h('span', {}, statLabel(system, m.key)), icon('down')),
        h('div', { class: 'eff-mod-step' },
          h('button', { type: 'button', class: 'eff-mini', 'aria-label': t('Diminuisci'), onclick: () => bump(-1) }, '−'),
          val,
          h('button', { type: 'button', class: 'eff-mini', 'aria-label': t('Aumenta'), onclick: () => bump(1) }, '+')),
        h('button', { type: 'button', class: 'btn ghost sq small danger', title: t('Togli la modifica'), 'aria-label': t('Togli la modifica'), onclick: () => { mods.splice(i, 1); drawMods(); } }, icon('x')));
    }),
    groups.length ? h('button', { type: 'button', class: 'btn ghost small eff-add-mod', onclick: async () => {
      const key = await pickStat(system);
      if (key) { mods.push({ key, val: 1 }); drawMods(); }
    } }, icon('plus'), h('span', {}, t('Cambia una statistica'))) : null);
  drawMods();

  // la stella in fondo la mette tra le preferite (al momento di "Salva"): sono in cima al menu
  let fav = !!orig && isFav(orig, system);
  const favBtn = h('button', { type: 'button', class: 'btn small ghost eff-fav-btn', onclick: () => { fav = !fav; drawFav(); } });
  const drawFav = () => {
    favBtn.setAttribute('aria-pressed', String(fav));
    favBtn.title = fav ? t('Tra le preferite') : t('Aggiungi alle preferite');
    favBtn.replaceChildren(icon('star'), h('span', {}, fav ? t('Tra le preferite') : t('Aggiungi alle preferite')));
  };
  drawFav();
  const fill = (f) => {
    name.value = f.name || '';
    dur = durKeys.includes(f.durata) ? f.durata : 'round';
    if (dur === 'round') amount.value = String(Math.max(1, Math.min(MAX_ROUNDS, Number(f.rounds) || 10)));
    drawDur();
    testo.value = f.testo || '';
    testo.dispatchEvent(new Event('input'));
    mods.splice(0, mods.length, ...effectMods(f).map((m) => ({ ...m })));
    drawMods();
    ico = icons.includes(f.icon) ? f.icon : '';
    drawIco();
    fav = isFav(f, system); drawFav();
  };
  if (!orig && tpl) fill(tpl);
  const read = () => {
    const n = name.value.trim();
    if (!n) return null;
    const r = Math.min(MAX_ROUNDS, Math.round(Number(amount.value) || 0));
    if (dur === 'round' && r <= 0) return null;
    const out = { id: orig?.id || newId(), name: n, durata: dur };
    if (dur === 'round') out.rounds = r;
    if (testo.value.trim()) out.testo = testo.value.trim();
    if (ico) out.icon = ico;
    const ok = effectMods({ mods, ...modsUnit(mods) });
    if (ok.length) Object.assign(out, { mods: ok }, modsUnit(ok));
    return out;
  };
  const finish = (e, value) => { result = value; e.currentTarget.closest('form').requestSubmit(); };
  const save = (e) => {
    const v = read();
    if (!v) { (name.value.trim() ? amount : name).focus(); return; }
    const taken = nameTaken(v.name, system, library ? orig?.id : null);
    // un nome già usato va bene solo per quella attiva sul personaggio o partendo da un modello (l'elenco non cambia)
    if (taken && (library || (!orig && !tpl))) { toast(t('Esiste già una condizione con questo nome'), 'error'); name.focus(); return; }
    if (library && orig) {
      if (!saveMine(myConditions(system).map((c) => (c.id === orig.id ? v : c)), system)) return;
      if (favName(orig.name) !== favName(v.name)) removeFav(orig, system); // rinominata: la stella segue il nuovo nome
    } else if (!taken && !addMine(v, system)) return;
    if (myConditions(system).some((c) => favName(c.name) === favName(v.name))) { if (fav) addFav(v, system); else removeFav(v, system); }
    if (library) toast(orig ? t('Modifiche salvate') : t('Condizione aggiunta'), 'ok');
    finish(e, v);
  };
  const remove = async (e) => {
    const at = { currentTarget: e.currentTarget };
    if (library) {
      if (!(await confirmDialog(t('Eliminare la condizione?'), t('"{nome}" verrà tolta dall\'elenco. Chi la ha già attiva la tiene finché non la togli.', { nome: orig.name }), t('Elimina'), true))) return;
      removeFav(orig, system); // prima la stella: una preferita fuori dall'elenco ci tornerebbe
      if (!saveMine(myConditions(system).filter((c) => c.id !== orig.id), system)) return;
      toast(t('Condizione eliminata'));
    }
    finish(at, 'remove');
  };
  const body = h('div', { class: 'lib eff' },
    libraryHead(orig ? t('Modifica: {nome}', { nome: orig.name }) : t('Nuova condizione'), t('Cosa fa, quanto dura e quali statistiche cambia.')),
    h('div', { class: 'eff-body' },
      h('label', { class: 'eff-field' }, h('span', { class: 'lbl' }, t('Nome')), name),
      h('div', { class: 'eff-field' }, h('span', { class: 'lbl' }, t('Quanto dura')), h('div', { class: 'eff-durs' }, durBtns)),
      roundsBox,
      icoBtns.length ? h('div', { class: 'eff-field' }, h('span', { class: 'lbl' }, t('Icona')), h('div', { class: 'eff-icos' }, icoBtns)) : null,
      h('label', { class: 'eff-field' }, h('span', { class: 'lbl' }, t('Cosa fa')), testo),
      groups.length ? h('div', { class: 'eff-field' }, h('span', { class: 'lbl' }, t('Cambia le statistiche')), modsBox) : null),
    h('div', { class: 'lib-foot' },
      orig ? h('button', { type: 'button', class: 'btn small ghost danger', onclick: remove }, icon('trash'), h('span', {}, library ? t('Elimina') : t('Togli'))) : null,
      favBtn,
      h('span', { class: 'lib-sp' }),
      h('button', { type: 'button', class: 'btn small primary', onclick: save }, icon('check'), h('span', {}, t('Salva')))));
  // Invio dal nome o dalla durata: salva
  for (const el of [name, amount]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (read()) save({ currentTarget: el }); } });
  await modal({ cls: 'lib-modal lib-narrow', wide: true, outside: true, body, actions: [{ label: 'ok', value: true, cls: 'primary sys-hidden' }] });
  return result;
}

/** Icona di un effetto: quella scelta (es. un dado), altrimenti secondo la durata. */
export const effectIcon = (e) => (e.icon && hasConditionIcon(e.icon) ? conditionIcon(e.icon)
  : durationOf(e) === 'round' ? conditionIcon('clessidra') : durationOf(e) === 'sempre' ? conditionIcon('infinito') : icon('spark'));

/** Un effetto attivo con nome, testo e icona di adesso del suo effetto pronto; durata e round restano i suoi (scalano). */
export const withPreset = (e, ready) => (ready ? { ...e, name: ready.name, testo: ready.testo, icon: ready.icon } : e);

/** Etichetta di un effetto nella barra di stato (il testo e le modifiche nel suggerimento). */
export const effectChip = (eff, onClick, system = null) => {
  const ready = presetOf(eff, system);
  const e = withPreset(eff, ready);
  const tip = [e.testo, modsSummary(ready || e, system)].filter(Boolean).join('\n');
  return h('button', { type: 'button', class: `st-chip st-eff${durationOf(e) === 'round' ? '' : ' st-eff-long'}`, title: tip || (ready ? '' : t('Tocca per modificare')), onclick: onClick },
    effectIcon(e), h('span', {}, e.name), h('b', {}, fmtDuration(e)));
};
