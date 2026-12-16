// Effetti (in ogni scheda con la barra di stato): incantesimi, ire,
// ispirazioni ricevute da un compagno, benedizioni, oggetti indossati…
// Ognuno ha una durata (round, fino a un riposo o finché non lo togli), un testo con cosa fa
// e, se serve, di quanto cambia alcune statistiche (+2 alla CA…): la scheda le mostra già
// cambiate, con un segno che dice da quale effetto. Si salvano in _effetti (vedi engine.js).
// Le durate in round si scrivono solo in round (1 minuto = 10 round si calcola al tavolo), al massimo 600.
import { h, icon, modal, toast } from './ui.js';
import { libraryHead, libraryFrame, libraryRow, markText, normText } from './library.js';
import { conditionIcon, hasConditionIcon } from './conditions.js';
import { t } from './i18n.js';
import { listKey } from './spells.js';
import { activeEffects, durationOf, effectMods, effectMuls, mulText, MODDABLE, MAX_MOD } from './engine.js';

export const MAX_ROUNDS = 600; // un'ora: il riposo breve li termina comunque

// ---- preferiti: effetti da riusare (salvati in questo browser, un elenco per scheda) ----
export const MAX_FAVS = 30;
const FAV_KEY = 'gdr-schede/effetti-preferiti';
const favName = (n) => String(n || '').trim().toLocaleLowerCase();
/** Effetti preferiti della scheda `sysId` (modelli senza id). */
export function loadFavEffects(sysId) {
  try {
    const v = JSON.parse(localStorage.getItem(listKey(FAV_KEY, sysId)) || '[]');
    return Array.isArray(v) ? v.filter((e) => e && String(e.name || '').trim()).slice(0, MAX_FAVS) : [];
  } catch { return []; }
}
function saveFavEffects(list, sysId) {
  try { localStorage.setItem(listKey(FAV_KEY, sysId), JSON.stringify(list.slice(0, MAX_FAVS))); } catch { toast(t('spazio di archiviazione del browser esaurito'), 'error'); }
}
const isFav = (name, sysId) => loadFavEffects(sysId).some((f) => favName(f.name) === favName(name));
/** Mette (o aggiorna, per nome) un effetto nei preferiti; false se sono già al massimo. */
function addFav(e, sysId) {
  const list = loadFavEffects(sysId);
  const { id, ...tpl } = e;
  const i = list.findIndex((f) => favName(f.name) === favName(e.name));
  if (i >= 0) list[i] = tpl;
  else if (list.length >= MAX_FAVS) return false;
  else list.push(tpl);
  saveFavEffects(list, sysId);
  return true;
}
const removeFav = (name, sysId) => saveFavEffects(loadFavEffects(sysId).filter((f) => favName(f.name) !== favName(name)), sysId);

/** Effetti validi del personaggio. */
export const effectList = activeEffects;

/** Durata leggibile: "7 round". */
export const fmtRounds = (n) => t('{n} round', { n: Math.max(0, Math.round(Number(n) || 0)) });

const DUR_LABEL = { round: 'Round', breve: 'Fino al riposo breve', lungo: 'Fino al riposo lungo', sempre: 'Finché non lo tolgo' };
const DUR_SHORT = { breve: 'fino al riposo breve', lungo: 'fino al riposo lungo', sempre: 'attivo' };

/** Durata in breve, per l'etichetta: "7 round", "riposo lungo", "attivo". */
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
const signed = (n) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
const cleanLabel = (s) => String(t(s || '')).replace(/\{[^{}]*\}/g, '').replace(/\s*·\s*$/, '').trim();

/** Statistiche che un effetto può cambiare, per sezione: [{ label, fields: [{ key, label }] }]. */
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
      ...(cfg.extra || []).filter(([sid, key]) => sid === s.id && MODDABLE.has(all.get(key)?.type)).map(([, key, label]) => ({ key, label: cleanLabel(label) })),
    ],
  })).filter((g) => g.fields.length);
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

const newId = () => `ef_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ---- effetti pronti: li dà la scheda (effects.presets), nome e testo nella lingua in uso ----
export const presetEffects = (system) => (system?.effects?.presets || []).map(({ id, ...p }) => ({ ...p, preset: id, name: t(p.name), ...(p.testo ? { testo: t(p.testo) } : {}) }));
/**
 * Se `e` è un effetto pronto, quello della scheda (con nome, testo e icona di adesso), altrimenti null.
 * Gli effetti pronti non si modificano: si leggono e si tolgono. Si riconoscono da `preset`
 * (quelli aggiunti prima che ci fosse, da nome e testo uguali).
 */
export const presetOf = (e, system) => presetEffects(system).find((p) => (e?.preset ? e.preset === p.preset
  : p.name === e?.name && p.testo === e?.testo && !effectMods(e).length)) || null;

/**
 * Menu per scegliere un effetto: i preferiti, quelli pronti della scheda, o uno nuovo.
 * `active` = effetti già attivi. Restituisce { add: effetto } da attivare subito, { edit: modello }
 * da aprire prima nella finestra (anche vuoto: effetto nuovo), { open: effetto } già attivo, o null.
 */
export async function pickEffect(system, active = []) {
  const sysId = system?.id;
  const presets = presetEffects(system);
  // un preferito tolto con la stella resta in elenco finché il menu è aperto (per rimetterlo)
  const favs = loadFavEffects(sysId).map((f) => presetOf(f, system) || f);
  const same = (a) => (b) => favName(a.name) === favName(b.name);
  let result = null;
  let q = '';
  let first = null; // ciò che sceglie Invio
  const finish = (r) => { result = r; frame.body.closest('form').requestSubmit(); };
  const frame = libraryFrame({
    title: t('Aggiungi un effetto'), subtitle: t('Scegline uno pronto, un tuo preferito o creane uno nuovo.'),
    placeholder: t('Cerca un effetto…'),
    onQuery: (x) => { q = x; draw(); },
    onEnter: () => first?.(),
  });
  const toggleFav = (e) => {
    if (isFav(e.name, sysId)) removeFav(e.name, sysId);
    else {
      const known = favs.find(same(e)); // il tuo, se lo avevi personalizzato
      if (!addFav(known || e, sysId)) { toast(t('Al massimo {n} effetti preferiti: togline uno per aggiungerne altri.', { n: MAX_FAVS }), 'error', 4000); return; }
      if (!known) favs.push(e);
    }
    const top = frame.list.scrollTop;
    draw();
    frame.list.scrollTop = top;
  };
  const row = (e) => {
    const on = active.find(same(e));
    const fav = isFav(e.name, sysId);
    const pick = () => finish(on ? { open: on } : { add: { ...e, id: newId() } });
    first ||= pick;
    const starText = fav ? t('Togli «{nome}» dai preferiti', { nome: e.name }) : t('Aggiungi «{nome}» ai preferiti', { nome: e.name });
    const ready = !!presetOf(e, system); // pronto: niente matita
    const editText = t('Cambia «{nome}» prima di aggiungerlo', { nome: e.name });
    return h('div', { class: 'lib-row eff-row' },
      h('button', { type: 'button', class: 'eff-pick', title: on ? (presetOf(on, system) ? t('Già attivo') : t('Già attivo: tocca per modificarlo')) : t('Usa questo effetto'), onclick: pick },
        h('span', { class: `lib-badge${on ? ' on' : ''}` }, effectIcon(e)),
        h('span', { class: 'lib-txt' },
          h('strong', {}, markText(e.name, q)),
          h('small', { class: 'clamp' }, [on ? t('Già attivo') : durationOf(e) === 'round' ? fmtDuration(e) : t(DUR_LABEL[durationOf(e)]), modsSummary(e, system), e.testo].filter(Boolean).join(' · ')))),
      ready ? null : h('button', { type: 'button', class: 'eff-row-btn', title: editText, 'aria-label': editText, onclick: () => finish({ edit: e }) }, icon('edit')),
      h('button', { type: 'button', class: 'eff-row-btn eff-star', title: starText, 'aria-label': starText, 'aria-pressed': String(fav), onclick: () => toggleFav(e) }, icon('star')));
  };
  const group = (title, list, count) => (list.length ? [h('div', { class: 'lib-group' }, title, h('small', {}, count)), ...list.map(row)] : []);
  function draw() {
    first = null;
    const hit = (e) => !q || normText(`${e.name} ${e.testo || ''}`).includes(q);
    const mine = favs.filter(hit), ready = presets.filter(hit);
    const rows = [...group(t('Preferiti'), mine, `${loadFavEffects(sysId).length}/${MAX_FAVS}`), ...group(t('Pronti'), ready, String(ready.length))];
    const typed = frame.input.value.trim().slice(0, 60);
    if (!rows.length && typed) {
      const create = () => finish({ edit: { name: typed, durata: 'round' } });
      first = create;
      rows.push(libraryRow({ badge: icon('plus'), badgeCls: 'mine', name: typed, sub: t('Crea un effetto con questo nome'), onClick: create, end: h('span', {}) }));
    } else if (!rows.length) {
      rows.push(h('div', { class: 'lib-empty' }, h('span', { class: 'lib-empty-ico' }, conditionIcon(system?.effects?.icon) || conditionIcon('effetto')),
        h('p', {}, t('Qui trovi i tuoi effetti preferiti: creane uno e tocca la stella per ritrovarlo.'))));
    }
    frame.list.replaceChildren(...rows);
  }
  draw();
  frame.foot.append(h('span', { class: 'lib-sp' }),
    h('button', { type: 'button', class: 'btn small primary', onclick: () => finish({ edit: null }) }, icon('plus'), h('span', {}, t('Nuovo effetto'))));
  const open = modal({ cls: 'lib-modal lib-narrow', wide: true, outside: true, body: frame.body, actions: [{ label: 'ok', value: true, cls: 'primary sys-hidden' }] });
  frame.input.blur(); // la tastiera si apre solo se tocchi la ricerca (telefono)
  await open;
  return result;
}

/**
 * Finestra per creare o modificare un effetto. `system` serve per scegliere le statistiche;
 * `tpl` = modello (pronto o preferito) con cui riempire un effetto nuovo.
 * Restituisce l'effetto, 'remove' se lo togli, null se annulli.
 */
export async function editEffect(orig, system = null, tpl = null) {
  let result = null;
  const cfg = system?.effects || {}; // testi ed esempi propri della scheda (es. droghe e programmi in Cyberpunk)
  let dur = orig ? durationOf(orig) : 'round';
  const name = h('input', { class: 'eff-name', type: 'text', value: orig?.name || '', placeholder: t(cfg.namePh || 'es. Ispirazione bardica, Ira, Benedizione'), 'aria-label': t('Nome dell\'effetto'), maxlength: 60 });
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
  const statSelect = (m) => {
    const sel = h('select', { class: 'input eff-stat', 'aria-label': t('Statistica'), onchange: () => { m.key = sel.value; } },
      h('option', { value: '' }, t('Scegli la statistica…')),
      groups.map((g) => h('optgroup', { label: g.label }, g.fields.map((f) => h('option', { value: f.key }, f.label)))));
    if (m.key && !groups.some((g) => g.fields.some((f) => f.key === m.key))) sel.append(h('option', { value: m.key }, m.key));
    sel.value = m.key || '';
    return sel;
  };
  const drawMods = () => modsBox.replaceChildren(
    ...mods.map((m, i) => {
      const val = h('input', { class: 'input eff-mod-val', type: 'number', inputmode: 'numeric', value: m.val, 'aria-label': t('Di quanto'),
        oninput: () => { m.val = Math.max(-MAX_MOD, Math.min(MAX_MOD, Math.round(Number(val.value) || 0))); } });
      const bump = (d) => { m.val = Math.max(-MAX_MOD, Math.min(MAX_MOD, (Number(m.val) || 0) + d)); val.value = String(m.val); };
      return h('div', { class: 'eff-mod' },
        statSelect(m),
        h('div', { class: 'eff-mod-step' },
          h('button', { type: 'button', class: 'eff-mini', 'aria-label': t('Uno in meno'), onclick: () => bump(-1) }, '−'),
          val,
          h('button', { type: 'button', class: 'eff-mini', 'aria-label': t('Uno in più'), onclick: () => bump(1) }, '+')),
        h('button', { type: 'button', class: 'btn ghost sq small danger', title: t('Togli la modifica'), 'aria-label': t('Togli la modifica'), onclick: () => { mods.splice(i, 1); drawMods(); } }, icon('x')));
    }),
    groups.length ? h('button', { type: 'button', class: 'btn ghost small eff-add-mod', onclick: () => { mods.push({ key: '', val: 1 }); drawMods(); modsBox.querySelector('.eff-mod:last-of-type select')?.focus(); } },
      icon('plus'), h('span', {}, t('Cambia una statistica'))) : null);
  drawMods();

  // preferiti: la stella in fondo lo salva (al momento di "Salva"); si ritrovano nel menu (pickEffect)
  const sysId = system?.id;
  let fav = !!orig && isFav(orig.name, sysId);
  const favBtn = h('button', { type: 'button', class: 'btn small ghost eff-fav-btn', onclick: () => {
    if (!fav && !isFav(name.value, sysId) && loadFavEffects(sysId).length >= MAX_FAVS) {
      toast(t('Al massimo {n} effetti preferiti: togline uno per aggiungerne altri.', { n: MAX_FAVS }), 'error', 4000);
      return;
    }
    fav = !fav; drawFav();
  } });
  const drawFav = () => {
    favBtn.setAttribute('aria-pressed', String(fav));
    favBtn.title = fav ? t('Nei preferiti') : t('Aggiungi ai preferiti');
    favBtn.replaceChildren(icon('star'), h('span', {}, fav ? t('Nei preferiti') : t('Aggiungi ai preferiti')));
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
    fav = isFav(f.name, sysId); drawFav();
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
    const ok = effectMods({ mods });
    if (ok.length) out.mods = ok;
    return out;
  };
  const finish = (e, value) => { result = value; e.currentTarget.closest('form').requestSubmit(); };
  const save = (e) => {
    const v = read();
    if (!v) { (name.value.trim() ? amount : name).focus(); return; }
    if (fav && orig && favName(orig.name) !== favName(v.name) && isFav(orig.name, sysId)) removeFav(orig.name, sysId); // rinominato: il preferito segue il nuovo nome
    if (fav && !addFav(v, sysId)) toast(t('Al massimo {n} effetti preferiti: togline uno per aggiungerne altri.', { n: MAX_FAVS }), 'error', 4000);
    if (!fav) { removeFav(v.name, sysId); if (orig && favName(orig.name) !== favName(v.name)) removeFav(orig.name, sysId); }
    finish(e, v);
  };
  const body = h('div', { class: 'lib eff' },
    libraryHead(orig ? t('Effetto') : t('Nuovo effetto'), t('Cosa fa, quanto dura e quali statistiche cambia.')),
    h('div', { class: 'eff-body' },
      h('label', { class: 'eff-field' }, h('span', { class: 'lbl' }, t('Nome')), name),
      h('div', { class: 'eff-field' }, h('span', { class: 'lbl' }, t('Quanto dura')), h('div', { class: 'eff-durs' }, durBtns)),
      roundsBox,
      icoBtns.length ? h('div', { class: 'eff-field' }, h('span', { class: 'lbl' }, t('Icona')), h('div', { class: 'eff-icos' }, icoBtns)) : null,
      h('label', { class: 'eff-field' }, h('span', { class: 'lbl' }, t('Cosa fa')), testo),
      groups.length ? h('div', { class: 'eff-field' }, h('span', { class: 'lbl' }, t('Cambia le statistiche')), modsBox) : null),
    h('div', { class: 'lib-foot' },
      orig ? h('button', { type: 'button', class: 'btn small ghost danger', onclick: (e) => finish(e, 'remove') }, icon('trash'), h('span', {}, t('Togli'))) : null,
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
