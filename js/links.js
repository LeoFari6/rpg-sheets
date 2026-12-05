// Collegamenti nei testi formattati (privilegi, note…): [[Nome]] oppure [[testo mostrato|Nome]].
// Un tocco porta a "Nome" nella scheda, con lo stesso meccanismo della ricerca (vedi search.js).
// Se "Nome" è un indirizzo web (http/https), il tocco apre invece la pagina.
// Qui solo la lettura e la scrittura del testo: niente DOM.

export const LINK_SPLIT = /(\[\[[^\[\]\n]+\]\])/;
export const LINK_ONE = /^\[\[([^\[\]\n]+)\]\]$/;
const LINK_ALL = /\[\[([^\[\]\n]+)\]\]/g;

/** "testo|Nome" → { label: 'testo', target: 'Nome' }; "Nome" → entrambi "Nome". */
export function parseLink(inner) {
  const i = inner.indexOf('|');
  const target = (i < 0 ? inner : inner.slice(i + 1)).trim();
  const label = (i < 0 ? inner : inner.slice(0, i)).trim() || target;
  return { label, target };
}

/** Il testo da scrivere per un collegamento a `target` (con `label` se diverso). */
export const linkText = (target, label = '') => (label && label.trim() && label.trim() !== target ? `[[${label.trim()}|${target}]]` : `[[${target}]]`);

/** Il collegamento porta a una pagina web (e non a una parte della scheda)? */
export const isWebLink = (target) => /^https?:\/\//i.test(String(target ?? '').trim());

/**
 * Indirizzo web scritto dall'utente → indirizzo completo, o '' se non va bene.
 * Senza "https://" lo si aggiunge; solo pagine http/https (niente altri tipi di indirizzo).
 * [ ] | si codificano, così non rompono le parentesi del collegamento.
 */
export function webUrl(text) {
  let u = String(text ?? '').trim();
  if (!u || /\s/.test(u)) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = `https://${u}`;
  try {
    const x = new URL(u);
    if (!/^https?:$/.test(x.protocol) || !x.hostname.includes('.')) return '';
    return x.href.replace(/[\[\]|]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  } catch { return ''; }
}

/** Il testo con i collegamenti al posto delle parentesi (per anteprime e ricerche). */
export const stripLinks = (text) => String(text ?? '').replace(LINK_ALL, (_, x) => parseLink(x).label);
