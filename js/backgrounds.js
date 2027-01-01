// Sfondi delle schede personaggio (si scelgono nelle impostazioni della scheda).
//
// Due tipi di sfondo:
//  - a linee (senza `fixed`): un disegno che si ripete e prende il colore della scheda,
//    leggero, sia col tema chiaro sia con quello scuro. Va disegnato con linee scure su
//    sfondo TRASPARENTE, meglio se si ripete senza giunture ai bordi;
//  - tematici (`fixed: true`): un'immagine a colori che copre tutta la pagina, con i suoi
//    colori a prescindere dal colore del personaggio e dal tema chiaro/scuro.
// Per aggiungerne uno:
//   1. salva il file (PNG, JPG o SVG) nella cartella backgrounds/;
//   2. aggiungi una riga qui sotto: { id, name, file } (+ fixed: true per i tematici;
//      size facoltativo per quelli a linee, es. '300px');
//   3. aggiungi il file anche all'elenco ASSETS di sw.js, così funziona offline.
// Il nome si traduce in i18n-en.js come gli altri testi.
//
// Ci sono poi gli sfondi caricati dall'utente: id "img:ID", dove ID è il file nell'archivio delle
// immagini (images.js). L'elenco sta nelle impostazioni (`sfondi`), si gestisce da settings.js.
import { cachedImageUrl, imageUrl } from './images.js';

export const BACKGROUNDS = [
  { id: 'notte', name: 'Notte stellata', file: 'backgrounds/notte.svg', fixed: true },
  { id: 'foresta', name: 'Foresta di notte', file: 'backgrounds/foresta.svg', fixed: true },
  { id: 'sotterraneo', name: 'Sotterraneo', file: 'backgrounds/sotterraneo.svg', fixed: true },
  { id: 'tramonto', name: 'Montagne al tramonto', file: 'backgrounds/tramonto.svg', fixed: true },
  { id: 'dune', name: 'Dune al crepuscolo', file: 'backgrounds/dune.svg', fixed: true },
  { id: 'mare', name: 'Mare aperto', file: 'backgrounds/mare.svg', fixed: true },
  { id: 'inverno', name: 'Valle innevata', file: 'backgrounds/inverno.svg', fixed: true },
  { id: 'colline', name: 'Colline verdi', file: 'backgrounds/colline.svg', fixed: true },
];

const OWN = /^img:([\w-]+)$/;
export const isOwnBackground = (id) => typeof id === 'string' && OWN.test(id);
export const backgroundById = (id) => BACKGROUNDS.find((b) => b.id === id)
  || (isOwnBackground(id) ? { id, image: OWN.exec(id)[1], fixed: true } : null);

/** Indirizzo dell'immagine di uno sfondo: subito se si può, altrimenti (caricato, da leggere) una promessa. */
export const backgroundUrl = (bg) => (bg.image ? cachedImageUrl(bg.image) || imageUrl(bg.image) : new URL(bg.file, location.href).href);
const wanted = new WeakMap(); // documento → sfondo chiesto per ultimo (se cambia mentre si legge il file)


/** Mostra lo sfondo `id` (o nessuno) nel documento `doc` (pagina o finestra mobile). */
export function applyBackground(doc, id) {
  const bg = backgroundById(id);
  const root = doc.documentElement;
  wanted.set(doc, id);
  if (root.dataset.look === 'lite') { applyNone(root); return; } // grafica essenziale: niente sfondi (la scelta resta salvata)
  const url = bg && backgroundUrl(bg);
  if (url instanceof Promise) {
    applyNone(root);
    url.then(() => { if (wanted.get(doc) === id) applyBackground(doc, id); }).catch(() => { /* immagine mancante: niente sfondo */ });
    return;
  }
  if (!bg) { applyNone(root); return; }
  root.classList.toggle('bg-art', !bg.fixed); // a linee, del colore della scheda
  root.classList.toggle('bg-fixed', !!bg.fixed); // tematico, a colori fissi
  // indirizzo completo: la finestra mobile non ha un indirizzo suo da cui partire
  root.style.setProperty('--bg-art', `url("${url}")`);
  root.style.setProperty('--bg-art-size', bg.size || 'auto');
}
/** Rimette lo sfondo chiesto per ultimo, dopo un cambio di grafica. */
export function refreshBackground(doc) { if (wanted.has(doc)) applyBackground(doc, wanted.get(doc)); }
function applyNone(root) {
  root.classList.remove('bg-art', 'bg-fixed');
  root.style.removeProperty('--bg-art');
  root.style.removeProperty('--bg-art-size');
}
