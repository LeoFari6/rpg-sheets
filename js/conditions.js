// Elenco delle condizioni: quelle del manuale più quelle personalizzate dal giocatore.
// Ogni scheda ha il suo elenco (D&D 5e e D&D 5.5 sono separati, `sysId`): le condizioni del
// manuale seguono le regole di quell'edizione e le personalizzate valgono per tutti i
// personaggi di quella scheda, salvate su questo dispositivo come l'elenco degli incantesimi.
// Le personalizzate hanno anche durata, icona e modifiche alle statistiche: si creano, si attivano
// e si modificano con effects.js (dove c'è anche la finestra "Elenco condizioni").
// Ogni personaggio tiene una copia (_condizioni_info) di quelle attivate quando erano solo nome e testo.
import { ICON_DATA } from './icon-data.js';
import { h } from './ui.js';
import { t } from './i18n.js';
import { listKey } from './spells.js';
import { BUILTIN_SYSTEMS } from './systems.js';

const KEY = 'gdr-schede/condizioni';
/** Nome della scheda (per i titoli degli elenchi). */
export const sheetName = (sysId) => t(BUILTIN_SYSTEMS.find((s) => s.id === (sysId || 'dnd5e'))?.name || '');

// [id, nome, effetto in breve] (regole 2014)
export const CONDITIONS = [
  ['accecato', 'Accecato', 'Non vedi: fallisci le prove che richiedono la vista. Chi ti attacca ha vantaggio, i tuoi attacchi hanno svantaggio.'],
  ['affascinato', 'Affascinato', 'Non puoi attaccare chi ti ha affascinato né colpirlo con effetti dannosi. Ha vantaggio nelle prove sociali con te.'],
  ['afferrato', 'Afferrato', 'La tua velocità è 0. Finisce se chi ti afferra è incapacitato o vieni allontanato.'],
  ['assordato', 'Assordato', 'Non senti: fallisci le prove che richiedono l\'udito.'],
  ['avvelenato', 'Avvelenato', 'Svantaggio ai tiri per colpire e alle prove di caratteristica.'],
  ['incapacitato', 'Incapacitato', 'Non puoi fare azioni né reazioni.'],
  ['invisibile', 'Invisibile', 'Non ti si vede senza magia o sensi speciali. Chi ti attacca ha svantaggio, i tuoi attacchi hanno vantaggio.'],
  ['paralizzato', 'Paralizzato', 'Incapacitato, non ti muovi e non parli. Fallisci i tiri salvezza di Forza e Destrezza. Gli attacchi contro di te hanno vantaggio e sono critici se l\'attaccante è entro 1,5 m.'],
  ['pietrificato', 'Pietrificato', 'Trasformato in sostanza inanimata: incapacitato, resistenza a tutti i danni, immune a veleno e malattie. Fallisci i tiri salvezza di Forza e Destrezza.'],
  ['prono', 'Prono', 'Puoi solo strisciare (rialzarti costa metà movimento). Svantaggio ai tuoi attacchi. Chi ti attacca entro 1,5 m ha vantaggio, da più lontano svantaggio.'],
  ['spaventato', 'Spaventato', 'Svantaggio alle prove e ai tiri per colpire finché vedi la fonte della paura. Non puoi avvicinarti a lei.'],
  ['stordito', 'Stordito', 'Incapacitato, non ti muovi e parli a fatica. Fallisci i tiri salvezza di Forza e Destrezza. Gli attacchi contro di te hanno vantaggio.'],
  ['privo_di_sensi', 'Privo di sensi', 'Incapacitato, prono, lasci cadere ciò che tieni. Fallisci i tiri salvezza di Forza e Destrezza. Gli attacchi contro di te hanno vantaggio e sono critici entro 1,5 m.'],
  ['trattenuto', 'Trattenuto', 'Velocità 0. Svantaggio ai tuoi attacchi e ai tiri salvezza di Destrezza. Gli attacchi contro di te hanno vantaggio.'],
];

// Regole 2024 (D&D 5.5): solo gli effetti cambiati; le altre condizioni restano come nel 2014.
const CHANGES_2024 = {
  afferrato: 'Velocità 0. Svantaggio ai tiri per colpire contro chiunque non sia chi ti afferra, che può trascinarti con sé (muovendosi più lentamente). Finisce se è incapacitato o vieni allontanato.',
  incapacitato: 'Non puoi fare azioni, azioni bonus né reazioni e non puoi parlare. La concentrazione si interrompe. Svantaggio all\'iniziativa.',
  invisibile: 'Vantaggio all\'iniziativa. Gli effetti che richiedono di vederti non ti colpiscono. Chi ti attacca ha svantaggio, i tuoi attacchi hanno vantaggio (se chi ti affronta non può vederti).',
  paralizzato: 'Incapacitato e velocità 0. Fallisci i tiri salvezza di Forza e Destrezza. Gli attacchi contro di te hanno vantaggio e sono critici se l\'attaccante è entro 1,5 m.',
  pietrificato: 'Trasformato in sostanza inanimata: incapacitato, velocità 0, resistenza a tutti i danni, immune all\'avvelenamento. Fallisci i tiri salvezza di Forza e Destrezza e gli attacchi contro di te hanno vantaggio.',
  stordito: 'Incapacitato. Fallisci i tiri salvezza di Forza e Destrezza. Gli attacchi contro di te hanno vantaggio.',
  privo_di_sensi: 'Incapacitato, prono e velocità 0; lasci cadere ciò che tieni e non ti accorgi di ciò che ti circonda. Fallisci i tiri salvezza di Forza e Destrezza. Gli attacchi contro di te hanno vantaggio e sono critici entro 1,5 m.',
};
export const CONDITIONS_2024 = CONDITIONS.map(([id, name, effect]) => [id, name, CHANGES_2024[id] || effect]);

// Icone delle condizioni del manuale (e di concentrazione e indebolimento): da icons/condizioni/<id>.png (js/icon-data.js),
// disegni neri su fondo trasparente usati come maschera, così prendono il colore del tema.
const COND_ICONS = new Set(['accecato', 'affascinato', 'afferrato', 'assordato', 'avvelenato', 'incapacitato', 'invisibile', 'paralizzato',
  'pietrificato', 'prono', 'spaventato', 'stordito', 'privo_di_sensi', 'trattenuto', 'concentrazione', 'indebolimento', 'effetto', 'clessidra', 'infinito', 'pergamena', 'ispirazione', 'azione', 'privilegio', 'forma', 'compagno', 'drago', 'teschio', 'drone', 'zaino', 'libro', 'note', 'cyberocchio', 'processore', 'cybercuore', 'd4', 'd6', 'd8', 'd10', 'd12', 'd20', 'medicine', 'libri', 'elenco', 'luna', 'alba', 'tavolozza', 'calcolatrice', 'righello', 'palmo', 'vantaggio', 'svantaggio', 'palizzata', 'muro', 'schivata', 'scudo_fede', 'scudo', 'velocita', 'benedizione', 'anatema', 'guida', 'ira', 'attacco', 'lentezza', 'luminescenza', 'aiuto', 'senza_tracce', 'eroismo', 'sfocatura']);
export const hasConditionIcon = (id) => COND_ICONS.has(id);

// i disegni sono già nell'app come dati: niente letture, e si vedono anche nella finestra mobile
/** L'icona della condizione `id` (null se non ce n'è una, es. condizioni personalizzate). */
export function conditionIcon(id) {
  if (!COND_ICONS.has(id)) return null;
  const el = h('span', { class: 'cond-ico', 'aria-hidden': 'true' });
  el.style.setProperty('--ico', `url("data:image/png;base64,${ICON_DATA[id]}")`);
  return el;
}

/** Condizioni del manuale per la scheda `sysId` (D&D: regole 2014 o 2024; le altre schede solo personalizzate). */
const MANUAL = { dnd5e: CONDITIONS, dnd2024: CONDITIONS_2024 };
export const manualConditions = (sysId) => (sysId ? MANUAL[sysId] || [] : CONDITIONS);

/** Condizioni personalizzate della scheda `sysId`, come sono salvate: [{ id, name, effect, … }] (vedi myConditions in effects.js). */
export function loadCustomConditions(sysId) {
  try {
    const v = JSON.parse(localStorage.getItem(listKey(KEY, sysId)) || '[]');
    return Array.isArray(v) ? v.filter((c) => c && c.id && String(c.name || '').trim()) : [];
  } catch { return []; }
}
export function saveCustomConditions(list, sysId) {
  try { localStorage.setItem(listKey(KEY, sysId), JSON.stringify(list)); } catch { throw new Error(t('spazio di archiviazione del browser esaurito')); }
}

/** Tutte le condizioni da scegliere nella scheda `sysId`: { id, name, effect, custom }. Nomi ed effetti già tradotti. */
export function allConditions(sysId) {
  return [
    ...manualConditions(sysId).map(([id, name, effect]) => ({ id, name: t(name), effect: t(effect), custom: false })),
    ...loadCustomConditions(sysId).map((c) => ({ id: c.id, name: c.name, effect: c.effect || '', custom: true })),
  ];
}

/** Dati di una condizione per il personaggio (dall'elenco o, se tolta dall'elenco, dalla sua copia). */
export function conditionInfo(id, values = {}, sysId) {
  const found = allConditions(sysId).find((c) => c.id === id);
  if (found) return found;
  const own = values._condizioni_info?.[id];
  return own ? { id, name: own.name, effect: own.effect || '', custom: true } : null;
}
