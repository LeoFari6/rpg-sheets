// Crediti: autori del materiale preso da altri e usato nell'app (per ora le icone delle
// condizioni). La licenza CC BY chiede di citare autore, origine e licenza, e di dire
// se il lavoro è stato modificato: l'elenco si apre dalle impostazioni della home.
import { h, icon, modal } from './ui.js';
import { t } from './i18n.js';
import { CONDITIONS, conditionIcon } from './conditions.js';

const LICENSES = {
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/deed.it',
  'CC0': 'https://creativecommons.org/publicdomain/zero/1.0/deed.it',
  MIT: 'https://github.com/tabler/tabler-icons/blob/main/LICENSE',
  'Apache 2.0': 'https://www.apache.org/licenses/LICENSE-2.0',
};

/**
 * Icone delle condizioni: { id, author, source, license }.
 * `id` = nome del file in icons/condizioni, `source` = pagina da cui viene l'icona.
 */
export const ICON_CREDITS = [
  { id: 'accecato', author: 'Skoll', source: 'https://game-icons.net/1x1/skoll/sight-disabled.html', license: 'CC BY 3.0' },
  { id: 'afferrato', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/grab.html', license: 'CC BY 3.0' },
  { id: 'spaventato', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/screaming.html', license: 'CC BY 3.0' },
  { id: 'assordato', author: 'Skoll', source: 'https://game-icons.net/1x1/skoll/hearing-disabled.html', license: 'CC BY 3.0' },
  { id: 'invisibile', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/invisible.html', license: 'CC BY 3.0' },
  { id: 'affascinato', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/charm.html', license: 'CC BY 3.0' },
  { id: 'avvelenato', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/poison-bottle.html', license: 'CC BY 3.0' },
  { id: 'trattenuto', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/handcuffed.html', license: 'CC BY 3.0' },
  { id: 'indebolimento', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/backstab.html', license: 'CC BY 3.0' },
  { id: 'incapacitato', author: 'Skoll', source: 'https://game-icons.net/1x1/skoll/knockout.html', license: 'CC BY 3.0' },
  { id: 'stordito', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/knocked-out-stars.html', license: 'CC BY 3.0' },
  { id: 'privo_di_sensi', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/coma.html', license: 'CC BY 3.0' },
  { id: 'pietrificato', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/static-guard.html', license: 'CC BY 3.0' },
  { id: 'paralizzato', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/imprisoned.html', license: 'CC BY 3.0' },
  { id: 'effetto', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/deadly-strike.html', license: 'CC BY 3.0' },
  { id: 'clessidra', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/empty-hourglass.html', license: 'CC BY 3.0' },
  { id: 'infinito', author: 'Various artists', source: 'https://game-icons.net/1x1/various-artists/infinity.html', license: 'CC0' },
  { id: 'pergamena', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/scroll-unfurled.html', license: 'CC BY 3.0' },
  { id: 'ispirazione', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/inspiration.html', license: 'CC BY 3.0' },
  { id: 'concentrazione', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/concentric-crescents.html', license: 'CC BY 3.0' },
  { id: 'prono', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/oppression.html', license: 'CC BY 3.0' },
  { id: 'azione', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/slap.html', license: 'CC BY 3.0' },
  { id: 'privilegio', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/mighty-force.html', license: 'CC BY 3.0' },
  { id: 'forma', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/paw-front.html', license: 'CC BY 3.0' },
  { id: 'compagno', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/sitting-dog.html', license: 'CC BY 3.0' },
  { id: 'drago', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/spiked-dragon-head.html', license: 'CC BY 3.0' },
  { id: 'teschio', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/skull-crack.html', license: 'CC BY 3.0' },
  { id: 'drone', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/delivery-drone.html', license: 'CC BY 3.0' },
  { id: 'zaino', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/knapsack.html', license: 'CC BY 3.0' },
  { id: 'libro', author: 'Willdabeast', source: 'https://game-icons.net/1x1/willdabeast/white-book.html', license: 'CC BY 3.0' },
  { id: 'note', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/notebook.html', license: 'CC BY 3.0' },
  { id: 'elenco', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/hamburger-menu.html', license: 'CC BY 3.0' },
  { id: 'lente', author: 'Google (Material Symbols)', source: 'https://github.com/google/material-design-icons', license: 'Apache 2.0' },
  { id: 'finestra', author: 'Tabler Icons', source: 'https://github.com/tabler/tabler-icons', license: 'MIT' },
  { id: 'tavolozza', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/palette.html', license: 'CC BY 3.0' },
  { id: 'alba', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/sunrise.html', license: 'CC BY 3.0' },
  { id: 'luna', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/moon.html', license: 'CC BY 3.0' },
  { id: 'libri', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/book-pile.html', license: 'CC BY 3.0' },
  { id: 'righello', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/pencil-ruler.html', license: 'CC BY 3.0' },
  { id: 'palmo', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/magic-palm.html', license: 'CC BY 3.0' },
  { id: 'palizzata', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/palisade.html', license: 'CC BY 3.0' },
  { id: 'muro', author: 'HeavenlyDog', source: 'https://game-icons.net/1x1/heavenly-dog/defensive-wall.html', license: 'CC BY 3.0' },
  { id: 'schivata', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/dodging.html', license: 'CC BY 3.0' },
  { id: 'scudo_fede', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/surrounded-shield.html', license: 'CC BY 3.0' },
  { id: 'scudo', author: 'sbed', source: 'https://game-icons.net/1x1/sbed/shield.html', license: 'CC BY 3.0' },
  { id: 'velocita', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/sprint.html', license: 'CC BY 3.0' },
  { id: 'benedizione', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/embrassed-energy.html', license: 'CC BY 3.0' },
  { id: 'anatema', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/death-note.html', license: 'CC BY 3.0' },
  { id: 'guida', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/enlightenment.html', license: 'CC BY 3.0' },
  { id: 'ira', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/enrage.html', license: 'CC BY 3.0' },
  { id: 'attacco', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/muscle-up.html', license: 'CC BY 3.0' },
  { id: 'lentezza', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/snail.html', license: 'CC BY 3.0' },
  { id: 'luminescenza', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/beams-aura.html', license: 'CC BY 3.0' },
  { id: 'aiuto', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/shaking-hands.html', license: 'CC BY 3.0' },
  { id: 'senza_tracce', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/robber.html', license: 'CC BY 3.0' },
  { id: 'eroismo', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/weight-lifting-up.html', license: 'CC BY 3.0' },
  { id: 'sfocatura', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/spectacle-lenses.html', license: 'CC BY 3.0' },
  { id: 'lucchetto', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/plain-padlock.html', license: 'CC BY 3.0' },
  { id: 'lucchetto_aperto', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/plain-padlock.html', license: 'CC BY 3.0' },
  { id: 'calcolatrice', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/calculator.html', license: 'CC BY 3.0' },
  { id: 'cyberocchio', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/cyber-eye.html', license: 'CC BY 3.0' },
  { id: 'processore', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/processor.html', license: 'CC BY 3.0' },
  { id: 'cybercuore', author: 'Lorc', source: 'https://game-icons.net/1x1/lorc/techno-heart.html', license: 'CC BY 3.0' },
  { id: 'd4', author: 'Skoll', source: 'https://game-icons.net/1x1/skoll/d4.html', license: 'CC BY 3.0' },
  { id: 'd6', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/dice-six-faces-five.html', license: 'CC BY 3.0' },
  { id: 'd8', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/dice-eight-faces-eight.html', license: 'CC BY 3.0' },
  { id: 'd10', author: 'Skoll', source: 'https://game-icons.net/1x1/skoll/d10.html', license: 'CC BY 3.0' },
  { id: 'd12', author: 'Skoll', source: 'https://game-icons.net/1x1/skoll/d12.html', license: 'CC BY 3.0' },
  { id: 'd20', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/dice-twenty-faces-twenty.html', license: 'CC BY 3.0' },
  { id: 'vantaggio', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/dice-twenty-faces-twenty.html', license: 'CC BY 3.0' },
  { id: 'svantaggio', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/dice-twenty-faces-twenty.html', license: 'CC BY 3.0' },
  { id: 'medicine', author: 'Delapouite', source: 'https://game-icons.net/1x1/delapouite/medicines.html', license: 'CC BY 3.0' },
];

// nome della condizione per l'elenco (le icone che non sono di una condizione: effetti e impostazioni)
const EXTRA = { concentrazione: 'Concentrazione', indebolimento: 'Indebolimento', effetto: 'Effetto', clessidra: 'Effetto a tempo', infinito: 'Effetto senza limite', pergamena: 'Incantesimi e slot separati nel multiclasse', ispirazione: 'Ispirazione', azione: 'Azioni disponibili', privilegio: 'Privilegi', forma: 'Forme selvatiche', compagno: 'Compagni ed evocazioni', drago: 'Schede di D&D', teschio: 'Cyberpunk RED', drone: 'Compagni e droni', zaino: 'Equipaggiamento', libro: 'Storia (D&D)', note: 'Note', cyberocchio: 'Equipaggiamento e cyberware', processore: 'Abilità', cybercuore: 'Storia (Cyberpunk RED)', d4: 'Icona degli effetti: d4', d6: 'Icona degli effetti: d6', d8: 'Icona degli effetti: d8', d10: 'Icona degli effetti: d10', d12: 'Icona degli effetti: d12', d20: 'Icona degli effetti: d20; Abilità (D&D, vista compatta); Point buy', medicine: 'Effetti (Cyberpunk RED)', libri: 'Elenco incantesimi', elenco: 'Elenco condizioni', luna: 'Riposo lungo', alba: 'Riposo breve', tavolozza: 'Colore della scheda', finestra: 'Finestra mobile', lente: 'Cerca nella scheda', calcolatrice: 'Strumenti', righello: 'Convertitore di misure', palmo: 'Incantesimi a cariche', palizzata: 'Mezza copertura', muro: 'Copertura tre quarti', schivata: 'Schivata', scudo_fede: 'Scudo della fede', scudo: 'Scudo (incantesimo)', velocita: 'Velocità (incantesimo)', benedizione: 'Benedizione', anatema: 'Anatema', guida: 'Guida', ira: 'Ira', attacco: 'Attacco sconsiderato (con un elmo aggiunto)', lentezza: 'Lentezza', luminescenza: 'Luminescenza', aiuto: 'Aiuto (incantesimo)', senza_tracce: 'Passare senza tracce', eroismo: 'Eroismo', sfocatura: 'Sfocatura', lucchetto: 'Blocca la scheda', lucchetto_aperto: 'Sblocca la scheda (arco spostato)', vantaggio: 'Vantaggio (d20 con una freccia aggiunta)', svantaggio: 'Svantaggio (d20 con una freccia aggiunta)' };
const nameOf = (id) => t(CONDITIONS.find(([x]) => x === id)?.[1] || EXTRA[id] || id);

const ext = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', class: 'rt-web' }, text);

/** Ci sono crediti da mostrare? */
export const hasCredits = () => ICON_CREDITS.length > 0;

/** Finestra con l'elenco dei crediti. */
export function openCredits() {
  const rows = ICON_CREDITS.map((c) => h('li', { class: 'credit-row' },
    conditionIcon(c.id) || icon('target'),
    h('span', { class: 'credit-txt' },
      h('strong', {}, nameOf(c.id)),
      h('small', {},
        t('di'), ' ', c.source ? ext(c.source, c.author) : c.author, ' · ',
        LICENSES[c.license] ? ext(LICENSES[c.license], c.license) : c.license))));
  const body = h('div', {},
    h('h3', { class: 'set-h' }, t('Icone delle condizioni')),
    h('ul', { class: 'credit-list' }, rows),
    h('p', { class: 'muted small set-note' }, t('Icone modificate: convertite in sagome e ricolorate con i colori della scheda.')));
  return modal({ title: t('Crediti'), body, outside: true, cls: 'settings', actions: [{ label: t('Chiudi'), value: true, cls: 'primary' }] });
}

/** Finestra "Note legali e privacy": dove stanno i dati, marchi dei giochi, licenze. */
export function openLegal() {
  const list = (items) => h('ul', { class: 'legal-list' }, items.map((x) => h('li', {}, x)));
  const body = h('div', { class: 'legal' },
    h('h3', { class: 'set-h' }, t('Privacy')),
    list([
      t('Personaggi, immagini, audio e PDF restano solo in questo browser, su questo dispositivo: l\'app non ha account e non li manda a nessuno.'),
      t('Niente cookie, statistiche, pubblicità o tracciamento.'),
      t('I backup che esporti sono file tuoi: decidi tu dove tenerli e con chi condividerli.'),
      t('Il sito è ospitato su GitHub Pages: come ogni servizio di hosting, registra l\'indirizzo IP di chi lo visita, secondo l\'informativa di GitHub.'),
      t('Per cancellare tutto quello che l\'app ha salvato: Impostazioni → Archiviazione.'),
    ]),
    h('h3', { class: 'set-h' }, t('Marchi')),
    list([
      t('Dungeons & Dragons e D&D sono marchi di Wizards of the Coast; Cyberpunk RED è un marchio di R. Talsorian Games. I nomi servono solo a dire con quale gioco è pensata ogni scheda.'),
      t('Questo progetto è gratuito e non è affiliato, sponsorizzato né approvato da loro.'),
      t('L\'app non contiene testi dei manuali: le regole si leggono sui manuali; incantesimi e descrizioni li scrivi o li importi tu.'),
    ]),
    h('h3', { class: 'set-h' }, t('Licenze')),
    list([
      h('span', {}, t('Il codice dell\'app è open source, con licenza MIT: si usa così com\'è, senza garanzie.'), ' ', ext('https://github.com/LeoFari6/rpg-sheets', t('Codice sorgente'))),
      h('span', {}, t('I PDF si leggono con PDF.js di Mozilla, licenza Apache 2.0.'), ' ', ext('https://www.apache.org/licenses/LICENSE-2.0', 'Apache 2.0')),
      t('Autori e licenze delle icone: Impostazioni → Crediti → Icone delle condizioni.'),
    ]));
  return modal({ title: t('Note legali e privacy'), body, outside: true, cls: 'settings', actions: [{ label: t('Chiudi'), value: true, cls: 'primary' }] });
}
