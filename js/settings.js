// Impostazioni: righe con interruttore usate nella home (impostazioni generali),
// nella scheda (generali + del personaggio) e alla creazione di un personaggio D&D.
import { h, icon, modal, confirmDialog, pickFile, toast } from './ui.js';
import { store } from './store.js';
import { t, lang, setLang, loadLang, LANGS } from './i18n.js';
import { allFields, hasWeight, weightEnabled, NO_AUTO, autoBlocked } from './engine.js';
import { applyTheme, pickAccent, ACCENTS, applyAccent, LOOKS, currentLook, saveLook } from './theme.js';
import { keepAwake, awakeSupported, isPhone } from './device.js';
import { BACKGROUNDS, backgroundById, backgroundUrl, isOwnBackground } from './backgrounds.js';
import { compressImage, newImageId, putImage } from './images.js';
import { storageSection } from './storage.js';
import { conditionIcon, hasConditionIcon } from './conditions.js';
import { formulaHelpButton } from './formula-help.js';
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
  const btns = choices.map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(k === current), onclick: (e) => {
    btns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn(k))));
    onPick(k, e.currentTarget);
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
export const generalDraft = () => ({ lang, theme: store.setting('theme') || 'auto', look: currentLook(), awake: !!store.setting('awake') });


/** Testi non scaricati (es. senza internet): si resta nella lingua di prima. */
export const langError = () => toast(t('Lingua non scaricata: serve internet la prima volta.'), 'error', 5000);

/** Righe delle impostazioni generali: modificano la bozza `draft`. */
export function generalRows(draft) {
  return [
    segRow({
      ico: 'globe', title: t('Lingua'), text: t('Per tutta l\'app, su questo dispositivo.'),
      choices: Object.entries(LANGS), current: draft.lang, app: true,
      // subito, appena pronti i testi: si chiude la finestra (che salva tutto il resto), la pagina si ridisegna tradotta e le impostazioni si riaprono, tutto in un colpo
      onPick: (k, el) => {
        draft.lang = k;
        if (k === lang) return;
        loadLang(k).then(() => { if (draft.lang === k) el.closest('dialog[open]')?.dispatchEvent(new Event('cancel', { cancelable: true })); })
          .catch(() => { draft.lang = lang; langError(); });
      },
    }),
    segRow({
      ico: 'moon', title: t('Tema'),
      choices: [['auto', t('Automatico')], ['light', t('Chiaro')], ['dark', t('Scuro')]], current: draft.theme, app: true,
      // il tema si vede subito (alla chiusura le impostazioni si salvano comunque)
      onPick: (k) => { draft.theme = k; store.setSetting('theme', k); applyTheme(); },
    }),
    segRow({
      ico: 'layout', title: t('Grafica'),
      choices: LOOKS.map(([k, name]) => [k, t(name)]), current: draft.look, app: true,
      onPick: (k) => { draft.look = k; saveLook(k); }, // si vede subito, come il tema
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

// lingua cambiata: ridisegnandosi, la home o la scheda riaprono le impostazioni
let reopen = false;
/** Riapre le impostazioni con `open` se erano aperte prima di cambiare lingua. */
export function reopenSettings(open) {
  if (!reopen) return;
  reopen = false;
  open();
  document.activeElement?.blur(); // niente contorno sul primo pulsante
}

/** Salva la bozza. Se cambia la lingua la pagina si ridisegna con le impostazioni aperte (restituisce true). */
export function saveGeneral(draft) {
  if (draft.theme !== (store.setting('theme') || 'auto')) { store.setSetting('theme', draft.theme); applyTheme(); }
  if (draft.awake !== !!store.setting('awake')) {
    store.setSetting('awake', draft.awake || undefined);
    if (location.hash.startsWith('#/c/')) keepAwake(isPhone() && draft.awake);
  }
  if (draft.lang !== lang) {
    store.flush();
    reopen = true;
    setLang(draft.lang);
    return true;
  }
  return false;
}

// caselle del modello che si scelgono dalle impostazioni (es. seconda classe)
// opzioni del personaggio che stanno nelle impostazioni, non nella scheda: interruttori (checkbox) e scelte tra pochi valori (select)
export const toggleFieldsOf = (sys) => allFields(sys).filter((f) => f.menu && (f.type === 'checkbox' || f.type === 'select'));

// anteprima di uno sfondo (vuota per "Nessuno"); i tematici si vedono con i loro colori
const bgThumb = (b) => {
  const el = h('span', { class: `bg-thumb${b?.fixed ? ' fixed' : ''}` });
  const show = (url) => el.style.setProperty('--bg-art', `url("${url}")`);
  const url = b?.id ? backgroundUrl(b) : null;
  if (url instanceof Promise) url.then(show).catch(() => { /* immagine mancante: miniatura vuota */ });
  else if (url) show(url);
  return el;
};
const BG_NONE = { id: null, name: 'Nessuno' };

// Sfondo caricato dall'utente (uno solo), uguale per tutti i personaggi: [{ background: 'img:ID', nome }] nelle impostazioni.
// Possono essercene altri arrivati con un personaggio importato, che nelle impostazioni non sono scritti.
const ownBackgrounds = () => {
  const list = [...(store.setting('sfondi') || [])];
  for (const c of store.characters()) {
    const id = c.options?.background;
    if (isOwnBackground(id) && !list.some((b) => b.background === id)) list.push({ background: id, nome: '' });
  }
  return list.map((b) => ({ ...backgroundById(b.background), name: b.nome || t('Sfondo caricato') }));
};
const findBackground = (id) => (isOwnBackground(id) ? ownBackgrounds().find((b) => b.id === id) || backgroundById(id) : backgroundById(id));
const bgName = (b) => (b.image ? b.name || t('Sfondo caricato') : t(b.name));

/** Sceglie un'immagine dal dispositivo e la aggiunge agli sfondi: restituisce il suo id, o null. */
async function uploadBackground() {
  const file = await pickFile('image/*');
  if (!file) return null;
  try {
    const blob = await compressImage(file, 2000, 0.82);
    const image = newImageId();
    await putImage(image, blob);
    const background = `img:${image}`;
    store.setSetting('sfondi', [{ background, nome: file.name.replace(/\.[^.]*$/, '').slice(0, 40).trim() }]); // uno solo alla volta
    return background;
  } catch (e) { toast(t('Sfondo non caricato: {err}', { err: e.message }), 'error', 5000); return null; }
}
/** Toglie uno sfondo caricato, anche dai personaggi che lo usano (il file lo elimina la pulizia). */
async function removeBackground(b) {
  const users = store.characters().filter((c) => c.options?.background === b.id);
  const text = users.length ? t('"{nome}" verrà tolto. Lo usano: {chi}. Resteranno senza sfondo.', { nome: bgName(b), chi: users.map((c) => c.name).join(', ') })
    : t('"{nome}" verrà tolto da questo browser.', { nome: bgName(b) });
  if (!(await confirmDialog(t('Eliminare lo sfondo?'), text, t('Elimina'), true))) return false;
  for (const c of users) { const { background, ...options } = c.options; store.updateCharacter(c.id, { options }); }
  store.setSetting('sfondi', (store.setting('sfondi') || []).filter((x) => x.background !== b.id));
  return true;
}

/** Finestra con tutti gli sfondi disponibili: restituisce l'id scelto, null per "Nessuno", undefined se chiusa. */
export function pickBackground(current) {
  let chosen;
  let gone = false; // lo sfondo in uso è stato eliminato: chiudendo si resta senza
  const grid = h('div', { class: 'bg-grid' });
  const choose = (id) => { chosen = id || 'nessuno'; grid.closest('form').requestSubmit(); }; // un tocco sceglie e chiude
  const opt = (b) => h('button', {
    type: 'button', class: 'bg-opt', 'aria-pressed': String(((!gone && current) || null) === b.id), onclick: () => choose(b.id),
  }, bgThumb(b), h('small', {}, bgName(b)));
  const own = (b) => h('div', { class: 'bg-own' }, opt(b),
    h('button', { type: 'button', class: 'bg-del', title: t('Elimina'), 'aria-label': t('Elimina {nome}', { nome: bgName(b) }), onclick: async () => {
      if (!(await removeBackground(b))) return;
      if (b.id === current) gone = true;
      draw();
    } }, icon('x')));
  const upload = () => h('button', { type: 'button', class: 'bg-opt bg-upload', onclick: async () => { const id = await uploadBackground(); if (id && grid.isConnected) choose(id); } },
    h('span', { class: 'bg-thumb' }, icon('upload')), h('small', {}, t('Carica immagine')));
  // al secondo posto lo sfondo caricato, uno solo alla volta: per cambiarlo si toglie con la × e torna la casella per caricarlo
  const draw = () => {
    const mine = ownBackgrounds();
    grid.replaceChildren(opt(BG_NONE), ...(mine.length ? mine.map(own) : [upload()]), ...BACKGROUNDS.map(opt));
  };
  draw();
  return modal({
    title: t('Sfondo'), wide: true, outside: true,
    body: grid,
    actions: [{ label: t('Annulla'), value: undefined }, { label: 'ok', value: () => chosen, cls: 'primary sys-hidden' }],
  }).then((v) => (v === 'nessuno' || (!v && gone) ? null : v || undefined)); // null/undefined dalla finestra = chiusa senza scegliere
}

// Riga dello sfondo nelle impostazioni: mostra quello scelto, un tocco apre la finestra con tutti.
function backgroundRow(current, onPick) {
  let cur = current || null;
  const preview = h('span', { class: 'bg-current' });
  const draw = () => { const b = findBackground(cur) || BG_NONE; preview.replaceChildren(bgThumb(b), h('small', {}, bgName(b))); };
  draw();
  return h('button', { type: 'button', class: 'set-row set-bg', onclick: async () => {
    const id = await pickBackground(cur);
    if (id === undefined) return;
    cur = id; onPick(id); draw();
  } },
    h('span', { class: 'set-ico' }, icon('image')),
    h('span', { class: 'set-txt' }, h('strong', {}, t('Sfondo')), h('small', {}, t('Tocca per scegliere o caricarne uno tuo'))),
    preview);
}

// Riga del colore della scheda, sotto lo sfondo: `onPreview(c)` lo mostra mentre si sceglie, `onPick(c)` lo tiene.
function accentRow(current, onPick, onPreview) {
  let cur = current || null;
  const preview = h('span', { class: 'bg-current' });
  const draw = () => {
    const name = ACCENTS.find(([, c]) => c === cur)?.[0];
    preview.replaceChildren(h('span', { class: `set-dot${cur ? '' : ' swatch-default'}`, style: cur ? { background: cur } : null }), h('small', {}, name ? t(name) : t('Personalizzato')));
  };
  draw();
  return h('button', { type: 'button', class: 'set-row set-bg', onclick: async () => {
    const c = await pickAccent(cur, onPreview);
    if (c === undefined) return;
    cur = c; onPick(c); draw();
  } },
    h('span', { class: 'set-ico' }, conditionIcon('tavolozza')),
    h('span', { class: 'set-txt' }, h('strong', {}, t('Colore della scheda')), h('small', {}, t('Titoli, competenze e caselle.'))),
    preview);
}

/** Aspetto del personaggio: sfondo e colore. Cambia le opzioni di `get()` e avvisa con `onBackground` e `onAccent`. */
function styleRows({ get, onBackground, onAccent }) {
  const set = (k, v) => { const o = get().options; if (v) o[k] = v; else delete o[k]; };
  return [
    backgroundRow(get().options.background, (id) => { set('background', id); onBackground?.(id); }),
    accentRow(get().options.accent, (c) => set('accent', c), (c) => onAccent?.(c)),
  ];
}

// Riga "Altre opzioni": un tocco mostra o nasconde le righe raccolte, subito sotto
function moreRow(rows) {
  rows.forEach((r) => r.classList.add('set-sub'));
  const row = h('button', { type: 'button', class: 'set-row set-more', 'aria-expanded': 'false', onclick: () => {
    const open = row.getAttribute('aria-expanded') !== 'true';
    row.setAttribute('aria-expanded', String(open));
    if (open) { row.after(...rows); rows.at(-1).scrollIntoView({ block: 'nearest' }); } else rows.forEach((r) => r.remove());
  } },
    h('span', { class: 'set-ico' }, icon('gear')),
    h('span', { class: 'set-txt' }, h('strong', {}, t('Altre opzioni'))),
    icon('down'));
  return row;
}

// stacco tra due gruppi di righe
const gap = () => h('div', { class: 'set-gap' });

/**
 * Opzioni facoltative di un personaggio. `get()` = { options, values } attuali,
 * `setOpt(k, on)` e `setValue(k, v)` le salvano. `background`: mostra anche la scelta di sfondo e colore
 * (`onBackground(id)` e `onAccent(colore)` li mostrano subito, prima ancora di chiudere le impostazioni).
 */
export function characterRows(sys, { get, setOpt, setValue, background = false, onBackground, onAccent }) {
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
  const resField = allFields(sys).find((f) => f.type === 'resources');
  const resOff = resField?.actionsOnly ? 'noActions' : 'noResources';
  // opzioni che si toccano di rado: raccolte in una riga sola, che si apre
  const extra = [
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
    hasWeight(sys) ? switchRow({
      ico: 'weight', title: t('Peso e ingombro'),
      text: t('Peso degli oggetti e capacità di carico.'),
      on: weightEnabled(get().options), onChange: (on) => setOpt('noWeight', !on),
    }) : null,
  ].filter(Boolean);
  return [
    ...toggleRows.values(),
    toggles.some((f) => f.menuNeeds) ? gap() : null, // il multiclasse e le sue opzioni stanno insieme
    // un'opzione sola: il riquadro con slot e usi e, dentro, le azioni (dove c'è solo l'elenco delle azioni, quello)
    resField ? switchRow({
      ico: conditionIcon('azione'), title: t(resField.actionsOnly ? 'Azioni disponibili' : 'Risorse e azioni'),
      text: t(resField.settingText || 'Slot, usi e azioni disponibili, in fondo alla tab Principale.'),
      on: !get().options[resOff], onChange: (on) => setOpt(resOff, !on),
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
    sys.sections.some((s) => s.option === 'chargedSpells') ? switchRow({
      ico: conditionIcon('palmo'), title: t('Incantesimi a cariche'),
      text: t('Incantesimi senza slot (oggetti, specie, talenti), in una sezione a parte.'),
      on: !!get().options.chargedSpells, onChange: (on) => setOpt('chargedSpells', on),
    }) : null,
    sys.status ? switchRow({
      ico: conditionIcon(sys.effects?.icon) || conditionIcon('effetto'), title: t('Niente modifiche automatiche'),
      text: t('Condizioni e privilegi non cambiano da soli la scheda.'),
      on: autoBlocked(get().values), onChange: (on) => setValue(NO_AUTO, on || undefined),
    }) : null,
    ...(extra.length > 1 ? [moreRow(extra)] : extra),
    background ? gap() : null, // l'aspetto è un'altra cosa rispetto alle regole
    ...(background ? styleRows({ get, onBackground, onAccent }) : []),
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
} }, typeof ico === 'function' ? ico() : icon(ico), h('span', {}, label), sub ? h('small', {}, sub) : null);

/** Pulsante in fondo alle impostazioni. Fatto, un tocco fuori o Esc chiudono e salvano. */
export const SETTINGS_ACTIONS = () => [{ label: t('Fatto'), value: true, cls: 'primary' }];

/**
 * Finestra delle impostazioni generali (dalla home).
 * `files` = azioni sui file [{ ico, label, fn, now? }] (es. importa ed esporta il backup).
 * `lists` = elenchi da modificare, uno blocco per scheda: [{ name, info, items: [{ ico, label, fn }] }].
 * Le modifiche si salvano alla chiusura (Fatto o un tocco fuori).
 * Restituisce true se la pagina è già stata ridisegnata (lingua cambiata).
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
    h('h3', { class: 'set-h' }, t('Aiuto')),
    h('div', { class: 'set-acts' }, formulaHelpButton()),
    // spazio usato in questo browser e cosa si può liberare
    h('h3', { class: 'set-h' }, t('Archiviazione')), storageSection(),
    // autori del materiale preso da altri (la licenza chiede di citarli)
    h('h3', { class: 'set-h' }, t('Crediti')),
    h('div', { class: 'set-acts' },
      hasCredits() ? h('button', { type: 'button', class: 'set-act', onclick: () => openCredits() },
        h('span', {}, t('Licenze delle icone')), h('small', {}, t('Autori e provenienza'))) : null,
      // privacy, marchi dei giochi e licenze, da leggere dentro l'app
      h('button', { type: 'button', class: 'set-act', onclick: () => openLegal() },
        h('span', {}, t('Note legali e privacy')), h('small', {}, t('Dove stanno i tuoi dati, marchi e licenze')))),
    h('p', { class: 'muted small set-note' }, t('Le opzioni di ogni personaggio (seconda classe, compagni…) sono nelle impostazioni della sua scheda.')));
  await modal({ title: t('Impostazioni'), body, outside: true, cls: 'settings', actions: SETTINGS_ACTIONS() });
  if (saveGeneral(draft)) return true; // lingua cambiata: pagina già ridisegnata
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
  const state = { name: startName, options: {}, values: {} };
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
      ...rows,
      h('h3', { class: 'set-h' }, t('Personalizzazione')),
      // il colore si prova sulla finestra stessa: la home dietro non cambia
      ...styleRows({ get: () => state, onAccent: (c) => applyAccent(head.closest('dialog'), c) })),
    actions: [{ label: t('Annulla'), value: null }, { label: t('Crea'), value: true, cls: 'primary' }],
  });
  name.blur(); // la tastiera si apre solo se tocchi il nome
  const ok = await open;
  state.name = name.value.trim();
  return ok ? state : null;
}
