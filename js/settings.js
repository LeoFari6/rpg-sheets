// Impostazioni: righe con interruttore usate nella home (impostazioni generali),
// nella scheda (generali + del personaggio) e alla creazione di un personaggio D&D.
import { h, icon, modal, confirmDialog } from './ui.js';
import { store } from './store.js';
import { t, lang, setLang, LANGS } from './i18n.js';
import { allFields, hasWeight, weightEnabled } from './engine.js';
import { applyTheme } from './theme.js';
import { keepAwake, awakeSupported, isPhone } from './device.js';
import { BACKGROUNDS } from './backgrounds.js';
import { storageSection } from './storage.js';
import { conditionIcon, hasConditionIcon } from './conditions.js';
import { hasCredits, openCredits, openLegal } from './credits.js';

/** Riga con icona, titolo, spiegazione e interruttore. */
export const switchRow = ({ ico, title, text, on, disabled, onChange }) => h('label', { class: `set-row${disabled ? ' off' : ''}` },
  h('span', { class: 'set-ico' }, typeof ico === 'string' ? icon(ico) : ico), // nome dell'icona o elemento già pronto
  h('span', { class: 'set-txt' }, h('strong', {}, title), text ? h('small', {}, text) : null),
  h('input', { type: 'checkbox', class: 'switch', checked: on, disabled, onchange: async (e) => { const el = e.target; if ((await onChange(el.checked)) === false) el.checked = !el.checked; } })); // false = annullato

// icona di un'opzione della scheda: un disegno di icons/condizioni se c'è, altrimenti un'icona dell'app
const fieldIcon = (name) => (hasConditionIcon(name) ? conditionIcon(name) : name);

// riga con una scelta tra pochi valori (pulsanti affiancati)
const segRow = ({ ico, title, text, choices, current, onPick, app = false }) => {
  const btns = choices.map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(k === current), onclick: () => {
    btns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn(k))));
    onPick(k);
  } }, label));
  const btn = (k) => btns[choices.findIndex(([x]) => x === k)];
  return h('div', { class: 'set-row' },
    h('span', { class: 'set-ico' }, typeof ico === 'string' ? icon(ico) : ico),
    h('span', { class: 'set-txt' }, h('strong', {}, title), text ? h('small', {}, text) : null),
    h('div', { class: `set-seg${app ? ' app' : ''}`, role: 'group', 'aria-label': title }, btns));
};

// ---- impostazioni generali (valgono per tutta l'app su questo dispositivo) ------
// Si modificano su una bozza, salvata alla chiusura della finestra (saveGeneral).

/** Bozza delle impostazioni generali attuali. */
export const generalDraft = () => ({ lang, theme: store.setting('theme') || 'auto', awake: !!store.setting('awake') });

/** Righe delle impostazioni generali: modificano la bozza `draft`. */
export function generalRows(draft) {
  return [
    segRow({
      ico: 'globe', title: t('Lingua'), text: t('Per tutta l\'app, su questo dispositivo.'),
      choices: Object.entries(LANGS), current: draft.lang, onPick: (k) => { draft.lang = k; }, app: true,
    }),
    segRow({
      ico: 'moon', title: t('Tema'),
      choices: [['auto', t('Automatico')], ['light', t('Chiaro')], ['dark', t('Scuro')]], current: draft.theme, app: true,
      // il tema si vede subito (alla chiusura le impostazioni si salvano comunque)
      onPick: (k) => { draft.theme = k; store.setSetting('theme', k); applyTheme(); },
    }),
    // schermo sempre acceso: solo su telefono e tablet (al computer non serve)
    isPhone() ? switchRow({
      ico: 'awake', title: t('Schermo sempre acceso'),
      text: awakeSupported() ? t('Mentre una scheda è aperta il telefono non si spegne.') : t('Questo browser non lo permette.'),
      on: awakeSupported() && draft.awake, disabled: !awakeSupported(),
      onChange: (on) => { draft.awake = on; },
    }) : null,
  ].filter(Boolean);
}

/** Salva la bozza. Se cambia la lingua la pagina si ricarica (restituisce true). */
export function saveGeneral(draft) {
  if (draft.theme !== (store.setting('theme') || 'auto')) { store.setSetting('theme', draft.theme); applyTheme(); }
  if (draft.awake !== !!store.setting('awake')) {
    store.setSetting('awake', draft.awake || undefined);
    if (location.hash.startsWith('#/c/')) keepAwake(isPhone() && draft.awake);
  }
  if (draft.lang !== lang) { store.flush(); setLang(draft.lang); return true; }
  return false;
}

// caselle del modello che si scelgono dalle impostazioni (es. seconda classe)
// opzioni del personaggio che stanno nelle impostazioni, non nella scheda: interruttori (checkbox) e scelte tra pochi valori (select)
export const toggleFieldsOf = (sys) => allFields(sys).filter((f) => f.menu && (f.type === 'checkbox' || f.type === 'select'));

// anteprima di uno sfondo (vuota per "Nessuno"); i tematici si vedono con i loro colori
const bgThumb = (b) => {
  const el = h('span', { class: `bg-thumb${b?.fixed ? ' fixed' : ''}` });
  if (b?.file) el.style.setProperty('--bg-art', `url("${new URL(b.file, location.href).href}")`);
  return el;
};
const BG_NONE = { id: null, name: 'Nessuno' };

/** Finestra con tutti gli sfondi disponibili: restituisce l'id scelto, null per "Nessuno", undefined se chiusa. */
export function pickBackground(current) {
  let chosen;
  const opt = (b) => h('button', {
    type: 'button', class: 'bg-opt', 'aria-pressed': String((current || null) === b.id),
    onclick: (e) => { chosen = b.id || 'nessuno'; e.currentTarget.closest('form').requestSubmit(); }, // un tocco sceglie e chiude
  }, bgThumb(b), h('small', {}, t(b.name)));
  return modal({
    title: t('Sfondo'), wide: true, outside: true,
    body: h('div', { class: 'bg-grid' }, [BG_NONE, ...BACKGROUNDS].map(opt)),
    actions: [{ label: t('Annulla'), value: undefined }, { label: 'ok', value: () => chosen, cls: 'primary sys-hidden' }],
  }).then((v) => (v === 'nessuno' ? null : v || undefined)); // null/undefined dalla finestra = chiusa senza scegliere
}

// Riga dello sfondo nelle impostazioni: mostra quello scelto, un tocco apre la finestra con tutti.
function backgroundRow(current, onPick) {
  let cur = current || null;
  const preview = h('span', { class: 'bg-current' });
  const draw = () => { const b = BACKGROUNDS.find((x) => x.id === cur) || BG_NONE; preview.replaceChildren(bgThumb(b), h('small', {}, t(b.name))); };
  draw();
  return h('button', { type: 'button', class: 'set-row set-bg', onclick: async () => {
    const id = await pickBackground(cur);
    if (id === undefined) return;
    cur = id; onPick(id); draw();
  } },
    h('span', { class: 'set-ico' }, icon('image')),
    h('span', { class: 'set-txt' }, h('strong', {}, t('Sfondo')), h('small', {}, t('Tocca per scegliere'))),
    preview);
}

/**
 * Opzioni facoltative di un personaggio. `get()` = { options, values } attuali,
 * `setOpt(k, on)` e `setValue(k, v)` le salvano. `background`: mostra anche la scelta dello sfondo
 * (`onBackground(id)` lo mostra subito, prima ancora di chiudere le impostazioni).
 */
export function characterRows(sys, { get, setOpt, setValue, background = false, onBackground }) {
  // compagni: titolo e testo vengono dalla scheda (es. "Compagni e droni" in Cyberpunk RED)
  const compField = allFields(sys).find((f) => f.type === 'companions' && f.variant !== 'forms' && !f.always);
  const compSec = compField && (sys.sections || []).find((s) => (s.fields || []).includes(compField));
  // opzioni che si possono attivare solo se ne è accesa un'altra (menuNeeds, es. slot separati → multiclasse)
  const toggles = toggleFieldsOf(sys);
  const toggleRows = new Map();
  const isOn = (f) => !!(get().values[f.key] ?? f.default);
  const refreshNeeds = () => {
    for (const f of toggles) {
      if (!f.menuNeeds) continue;
      const row = toggleRows.get(f.key);
      const need = toggles.find((x) => x.key === f.menuNeeds);
      const off = need ? !isOn(need) : false;
      row.classList.toggle('off', off);
      row.querySelectorAll('input, button').forEach((el) => { el.disabled = off; });
      // spegnendo l'opzione da cui dipende, si spegne anche lei (es. senza multiclasse niente slot separati);
      // le scelte (es. numero di classi) restano com'erano, per quando la si riaccende
      const input = row.querySelector('input');
      if (input && off && isOn(f)) { input.checked = false; setValue(f.key, f.default ? false : undefined); }
    }
  };
  for (const f of toggles) {
    // scelta tra pochi valori (es. numero di classi: 2, 3, 4)
    if (f.type === 'select') {
      const cur = String(get().values[f.key] ?? f.default ?? '');
      toggleRows.set(f.key, segRow({
        ico: fieldIcon(f.settingIcon || 'list'), title: t(f.settingLabel || f.label), text: f.settingText ? t(f.settingText) : null,
        choices: (f.options || []).map((o) => [String(o), t(String(o))]), current: cur,
        onPick: (v) => setValue(f.key, v === String(f.default ?? '') ? undefined : v),
      }));
      continue;
    }
    toggleRows.set(f.key, switchRow({
      ico: fieldIcon(f.settingIcon || 'plus'), title: t(f.settingLabel || f.label), text: f.settingText ? t(f.settingText) : null,
      on: isOn(f),
      onChange: (on) => { setValue(f.key, on === !!f.default ? undefined : on); refreshNeeds(); }, // si salva solo se diversa dal predefinito
    }));
  }
  refreshNeeds();
  return [
    ...toggleRows.values(),
    // caselle che possono diventare un contatore (es. ispirazione)
    ...allFields(sys).filter((f) => f.counterOption).map((f) => switchRow({
      ico: fieldIcon(f.settingIcon || 'list'), title: t(f.counterLabel || f.label),
      text: t('Più di una alla volta, con un massimo se vuoi.'),
      on: !!get().options[f.counterOption],
      onChange: (on) => {
        // tornando alla casella: segnata se ce n'era almeno una
        const v = get().values[f.key];
        if (!on && typeof v === 'number') setValue(f.key, v > 0 || undefined);
        if (on && v === true) setValue(f.key, 1);
        setOpt(f.counterOption, on);
      },
    })),
    sys.status && !sys.status.noKO ? switchRow({
      ico: conditionIcon('privo_di_sensi'), title: t('Privo di sensi a 0 PF'),
      text: t('Si attiva da sola a 0 PF, si toglie quando ti curi.'),
      on: !get().options.noAutoKO, onChange: (on) => setOpt('noAutoKO', !on),
    }) : null,
    sys.status ? switchRow({
      ico: conditionIcon(sys.effects?.icon) || conditionIcon('effetto'), title: t('Effetti'),
      text: t(sys.effects?.settingText || 'Cosa fanno, quanto durano, come cambiano le statistiche.'),
      on: !!get().options.effects, onChange: async (on) => {
        // spegnendoli, gli effetti attivi si tolgono (altrimenti cambierebbero le statistiche di nascosto)
        const n = Array.isArray(get().values._effetti) ? get().values._effetti.length : 0;
        if (!on && n && !(await confirmDialog(t('Togliere gli effetti attivi?'), t('Disattivando gli effetti, quelli attivi ({n}) vengono tolti e le statistiche tornano normali.', { n }), t('Togli'), true))) return false;
        if (!on && n) setValue('_effetti', undefined);
        setOpt('effects', on);
      },
    }) : null,
    allFields(sys).some((f) => f.type === 'resources' && !f.actionsOnly) ? switchRow({ // (solo azioni: c'è già la riga sotto)
      ico: 'list', title: t('Riquadro Risorse e azioni'),
      text: t('Slot, usi e contatori in fondo alla tab Principale.'),
      on: !get().options.noResources, onChange: (on) => setOpt('noResources', !on),
    }) : null,
    allFields(sys).some((f) => f.type === 'resources') ? switchRow({
      ico: conditionIcon('azione'), title: t('Azioni disponibili'),
      text: t(allFields(sys).find((f) => f.type === 'resources')?.settingText || 'Nel riquadro: cosa puoi usare, diviso per azione.'),
      on: !get().options.noActions, onChange: (on) => setOpt('noActions', !on),
    }) : null,
    compField ? switchRow({
      ico: fieldIcon(compSec?.settingIcon || 'paw'), title: t(compSec?.title || 'Compagni ed evocazioni'),
      text: t(compField.settingText || 'Una mini-scheda per ognuno, in una tab.'),
      on: !!get().options.companions, onChange: (on) => setOpt('companions', on),
    }) : null,
    allFields(sys).some((f) => f.type === 'companions' && f.variant === 'forms') ? switchRow({
      ico: conditionIcon('forma'), title: t('Forme selvatiche'),
      text: t('Le creature in cui ti trasformi, in una tab.'),
      on: !!get().options.wildShapes, onChange: (on) => setOpt('wildShapes', on),
    }) : null,
    hasWeight(sys) ? switchRow({
      ico: 'weight', title: t('Peso e ingombro'),
      text: t('Peso degli oggetti e capacità di carico.'),
      on: weightEnabled(get().options), onChange: (on) => setOpt('weight', on),
    }) : null,
    allFields(sys).some((f) => f.needs === 'attunement' || f.columns?.some((c) => c.needs === 'attunement')) ? switchRow({
      ico: 'check', title: t('Sintonia degli oggetti magici'),
      text: t('Casella "Sint." nell\'inventario e conteggio degli oggetti in sintonia.'),
      on: !!get().options.attunement, onChange: (on) => setOpt('attunement', on),
    }) : null,
    background ? backgroundRow(get().options.background, (id) => { const o = get().options; if (id) o.background = id; else delete o.background; onBackground?.(id); }) : null,
  ].filter(Boolean);
}

/** Opzioni con un valore da salvare: true = attiva, false = tolta. */
const setFlag = (obj, k, on) => { if (on) obj[k] = true; else delete obj[k]; };

/**
 * Pulsante che chiude la finestra e poi fa l'azione (con `later`).
 * `now`: l'azione parte subito, nel tocco stesso (serve per scegliere un file: Safari lo vuole così).
 */
export const actionButton = (later, ico, label, fn, now = false, sub = '') => h('button', { type: 'button', class: 'set-act', onclick: () => {
  if (now) { fn(); later(null); } else later(fn);
} }, icon(ico), h('span', {}, label), sub ? h('small', {}, sub) : null);

/** Pulsante in fondo alle impostazioni. Fatto, un tocco fuori o Esc chiudono e salvano. */
export const SETTINGS_ACTIONS = () => [{ label: t('Fatto'), value: true, cls: 'primary' }];

/**
 * Finestra delle impostazioni generali (dalla home).
 * `files` = azioni sui file [{ ico, label, fn, now? }] (es. importa ed esporta il backup).
 * `lists` = elenchi da modificare, uno blocco per scheda: [{ name, info, items: [{ ico, label, fn }] }].
 * Le modifiche si salvano alla chiusura (Fatto o un tocco fuori).
 */
export async function openGeneralSettings({ files = [], lists = [] } = {}) {
  let after = null;
  const draft = generalDraft();
  const body = h('div', { class: 'set-list' });
  const later = (fn) => { after = fn; body.closest('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true })); };
  body.append(h('h3', { class: 'set-h' }, t('Questo dispositivo')), ...generalRows(draft),
    lists.length ? h('h3', { class: 'set-h' }, t('Elenchi')) : '',
    // un blocco per edizione: nome, cosa contiene e i pulsanti dei suoi elenchi
    ...lists.map((g) => h('div', { class: 'set-group' },
      h('div', { class: 'set-group-head' }, h('strong', {}, g.name), g.info ? h('small', {}, g.info) : null),
      h('div', { class: 'set-group-btns' }, g.items.map((it) => h('button', { type: 'button', class: 'set-chipbtn', onclick: () => later(it.fn) }, typeof it.ico === 'function' ? it.ico() : icon(it.ico), h('span', {}, it.label)))))),
    files.length ? h('h3', { class: 'set-h' }, t('File e backup')) : '',
    files.length ? h('div', { class: 'set-acts' }, files.map((a) => actionButton(later, a.ico, a.label, a.fn, a.now))) : '',
    // spazio usato in questo browser e cosa si può liberare
    h('h3', { class: 'set-h' }, t('Archiviazione')), storageSection(),
    // autori del materiale preso da altri (la licenza chiede di citarli)
    h('h3', { class: 'set-h' }, t('Crediti')),
    h('div', { class: 'set-acts' },
      hasCredits() ? h('button', { type: 'button', class: 'set-act', onclick: () => openCredits() },
        h('span', {}, t('Icone delle condizioni')), h('small', {}, t('Autori delle icone e licenze'))) : null,
      // privacy, marchi dei giochi e licenze, da leggere dentro l'app
      h('button', { type: 'button', class: 'set-act', onclick: () => openLegal() },
        h('span', {}, t('Note legali e privacy')), h('small', {}, t('Dove stanno i tuoi dati, marchi e licenze')))),
    h('p', { class: 'muted small set-note' }, t('Le opzioni di ogni personaggio (seconda classe, effetti a tempo…) sono nelle impostazioni della sua scheda.')));
  await modal({ title: t('Impostazioni'), body, outside: true, cls: 'settings', actions: SETTINGS_ACTIONS() });
  if (saveGeneral(draft)) return; // lingua cambiata: la pagina si ricarica
  after?.();
}

/**
 * Alla creazione di un personaggio: chiede le opzioni facoltative della scheda.
 * Si può scrivere subito anche il nome.
 * Restituisce { name, options, values } da salvare, null se annulli, {} se la scheda non ne ha.
 */
/**
 * Titolo "Nuovo personaggio" che si può riscrivere: diventa il nome del personaggio.
 * Restituisce { el, input }. `onEnter` = cosa fa Invio (di base invia la finestra).
 */
export function nameTitle(value = '', onEnter) {
  const input = h('input', { class: 'np-name', type: 'text', maxlength: 60, value, placeholder: t('Nuovo personaggio'), 'aria-label': t('Nome del personaggio'), autocomplete: 'off',
    onkeydown: onEnter ? (e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter(e); } } : null });
  return { input, el: h('label', { class: 'np-head', title: t('Tocca per scrivere il nome') }, input, icon('edit')) };
}

export async function askCharacterOptions(sys, startName = '') {
  const state = { name: startName, options: { effects: true }, values: {} }; // gli effetti partono accesi
  const rows = characterRows(sys, {
    get: () => state,
    setOpt: (k, on) => setFlag(state.options, k, on),
    setValue: (k, v) => { if (v === undefined) delete state.values[k]; else state.values[k] = v; },
  });
  if (!rows.length) return { name: startName };
  const { input: name, el: head } = nameTitle(startName); // Invio = Crea
  const open = modal({
    outside: true, cls: 'settings',
    body: h('div', { class: 'set-list' },
      head,
      h('p', { class: 'muted small' }, t('Scegli le opzioni che ti servono. Potrai cambiarle quando vuoi dalle impostazioni della scheda (menu ⋯).')),
      ...rows),
    actions: [{ label: t('Annulla'), value: null }, { label: t('Crea'), value: true, cls: 'primary' }],
  });
  name.blur(); // la tastiera si apre solo se tocchi il nome
  const ok = await open;
  state.name = name.value.trim();
  return ok ? state : null;
}
