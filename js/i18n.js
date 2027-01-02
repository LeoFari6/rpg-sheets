// Lingua dell'interfaccia (italiano / inglese).
// I testi nel codice sono scritti in italiano e passano da t(): in inglese si cerca la
// traduzione nel dizionario (i18n-en.js), se manca resta l'italiano.
// I dati salvati (es. il nome della classe) restano sempre in italiano, così le formule
// funzionano in entrambe le lingue: si traducono solo quando si mostrano.

import { localMeasures } from './units.js';

// traduzioni inglesi: si scaricano solo quando servono (vedi loadLang)
let EN = {};

const KEY = 'gdr-schede/lang';
export const LANGS = { it: 'Italiano', en: 'English' };

function initialLang() {
  if (typeof localStorage === 'undefined') return 'it'; // fuori dal browser (es. test)
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && saved in LANGS) return saved;
  } catch { /* archivio non disponibile */ }
  return inItaly() ? 'it' : 'en';
}

// Primo avvio: italiano solo se il dispositivo è sul fuso orario italiano, altrimenti inglese.
// Si guarda solo l'impostazione del dispositivo: nessuna posizione, nessuna richiesta in rete.
const IT_ZONES = ['Europe/Rome', 'Europe/San_Marino', 'Europe/Vatican'];
function inItaly() {
  try { return IT_ZONES.includes(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { return false; }
}

const localeOf = (l) => (l === 'en' ? 'en-GB' : 'it-IT');
// chi li importa vede sempre il valore attuale: non vanno copiati in costanti all'avvio di un modulo
export let lang = initialLang();
export let locale = localeOf(lang);

/** Scarica i testi di una lingua. Va aspettata prima di mostrare la pagina o di chiamare setLang. */
export async function loadLang(l = lang) {
  if (l === 'en') ({ EN } = await import('./i18n-en.js'));
}

/** Cambia lingua (già caricata con loadLang) e avvisa l'app, che ridisegna la pagina senza ricaricarla (vedi app.js). */
export function setLang(next) {
  if (!(next in LANGS) || next === lang) return;
  try { localStorage.setItem(KEY, next); } catch { /* resta per questa sessione */ }
  lang = next;
  locale = localeOf(next);
  document.dispatchEvent(new CustomEvent('gdr-lang'));
}

/** Salva la lingua attuale, anche se era stata solo indovinata al primo avvio. */
export function keepLang() {
  try { localStorage.setItem(KEY, lang); } catch { /* si indovina di nuovo la prossima volta */ }
}

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s);

/** Testo dell'interfaccia: t('Aggiungi riga'), t('{n} incantesimi', { n: 3 }). */
export function t(s, vars) {
  if (s === undefined || s === null || s === '') return s ?? '';
  const str = String(s);
  const text = lang === 'en' ? (EN[str] ?? str) : str;
  return fill(/pied/i.test(str) ? text : localMeasures(text), vars); // il convertitore parla di entrambe le misure: resta com'è
}

// Valori salvati che si mostrano tradotti (classi, caratteristiche…) anche dentro frasi
// composte, es. "Privilegi di classe · Mago" → "Class features · Wizard".
const VALUE_WORDS = [
  'Artefice', 'Barbaro', 'Bardo', 'Chierico', 'Druido', 'Guerriero', 'Ladro', 'Mago', 'Monaco', 'Paladino', 'Ranger', 'Stregone', 'Warlock',
  'Intelligenza', 'Saggezza', 'Carisma', 'Forza', 'Destrezza', 'Costituzione',
  '1ª classe', '2ª classe', '3ª classe', '4ª classe', 'condivisi',
];
const wordRe = new RegExp(`(^|[^\\p{L}])(${VALUE_WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=$|[^\\p{L}])`, 'gu');

/** Traduce i valori noti dentro un testo già composto (solo in inglese). */
export function tValues(s) {
  if (lang !== 'en' || !s) return s;
  return String(s).replace(wordRe, (m, pre, w) => pre + (EN[w] ?? w));
}

/** Da un valore scritto nella lingua dell'interfaccia al valore salvato (es. "Wizard" → "Mago"). */
export function toStored(s) {
  if (lang !== 'en' || !s) return s;
  const low = String(s).trim().toLowerCase();
  const hit = VALUE_WORDS.find((w) => (EN[w] ?? w).toLowerCase() === low);
  return hit ?? s;
}
