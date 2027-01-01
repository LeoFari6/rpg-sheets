import { store } from './store.js';
import { toast } from './ui.js';
import { applyTheme, applyAccent } from './theme.js';
import { applyBackground } from './backgrounds.js';
import { renderHome } from './views/home.js';
import { openWelcome } from './welcome.js';
import { renderCharacter, closePip } from './views/sheet.js';
import { renderPdf } from './views/pdf.js';
import { renderParty, renderPartyMember } from './views/party.js';
import { t, lang, loadLang } from './i18n.js';
import { keepAwake, keepData, keepOffline, isInstalled } from './device.js';
import { cleanUnusedFiles } from './images.js';
import { gatherActive } from './effects.js';
import { pickersOn } from './select.js';

document.documentElement.lang = lang;

const root = document.getElementById('app');
applyTheme();
pickersOn(document);
store.onEvent((e) => {
  if (e.type === 'error') toast(e.error, 'error', 6000);
  if (e.type !== 'external') return;
  if (e.party) { if (/^#?\/?(gruppo.*)?$/.test(location.hash)) route(); return; } // gruppo cambiato in un'altra scheda del browser
  // mentre si scrive non si ridisegna, a meno che il personaggio aperto non sia stato eliminato altrove
  const [page, id] = location.hash.replace(/^#\/?/, '').split('/');
  const gone = page === 'c' && id && !store.character(decodeURIComponent(id));
  if (gone || !document.activeElement?.matches('input, textarea, select')) route();
});

function route() {
  store.flush();
  const parts = (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
  root.replaceChildren();
  document.querySelectorAll('dialog, .suggest, .viewer, .emoji-pop, .conc-alert').forEach((d) => d.remove());
  document.dispatchEvent(new CustomEvent('gdr-audio-play', { detail: null })); // cambiando pagina si ferma l'audio
  document.title = t('RPG Sheets');
  applyAccent(document.documentElement, null);
  delete document.documentElement.dataset.sheet;
  applyBackground(document, null); // lo sfondo è del personaggio: la scheda lo rimette
  window.scrollTo(0, 0);
  keepAwake(false); // lo riaccende la scheda, se l'impostazione è attiva
  if (store.characters().length || store.parties().length) keepData(); // c'è qualcosa da proteggere: niente pulizie automatiche
  // personaggi appena creati e lasciati vuoti: non si tengono
  // (un PDF aperto da una scheda conta come la scheda stessa: ci si torna con "indietro")
  const opening = parts[0] === 'c' && parts[1] ? decodeURIComponent(parts[1])
    : parts[0] === 'pdf' && parts[2] === 'c' && parts[3] ? decodeURIComponent(parts[3]) : null;
  closePip(opening && store.character(opening) ? opening : null); // la finestra mobile resta solo se riapri lo stesso personaggio
  if (store.cleanupFresh(opening)) toast(t('Personaggio vuoto non salvato'));
  if (parts[0] === 'c' && parts[1]) renderCharacter(root, decodeURIComponent(parts[1]));
  else if (parts[0] === 'pdf' && parts[1]) renderPdf(root, decodeURIComponent(parts[1]), parts.slice(2).join('/')); // lettore dei PDF (dopo l'id: dove torna "indietro")
  else if (parts[0] === 'gruppo') { const [, gid, cid] = parts.map(decodeURIComponent); if (cid) renderPartyMember(root, gid, cid); else renderParty(root, gid); } // personaggi degli altri
  else { renderHome(root); if (store.needsIntro()) openWelcome(); }
}

// Niente zoom con due dita su telefono: Safari su iPhone ignora user-scalable=no,
// quindi blocchiamo anche i suoi gesti di zoom. Lo scorrimento con un dito resta libero.
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

if (store.characters().length) gatherActive(store.characters());
addEventListener('hashchange', route);
// lingua cambiata: si ridisegna tutto sul posto, tenendo lo scorrimento
document.addEventListener('gdr-lang', () => {
  const y = window.scrollY;
  document.documentElement.lang = lang;
  route();
  window.scrollTo(0, y);
  if (lang === 'en') keepOffline('en');
});
// senza i testi inglesi (mai scaricati e niente internet) si parte comunque, in italiano
loadLang().catch(() => {}).then(route);

// pulizia dei file non più usati, a pagina già pronta. Solo se ci sono personaggi:
// se l'archivio dei personaggi non si fosse caricato, non si tocca niente.
if (store.characters().length && 'indexedDB' in window) {
  const clean = () => cleanUnusedFiles(store.fileOwners()).catch(() => { /* si riprova al prossimo avvio */ });
  if ('requestIdleCallback' in window) requestIdleCallback(clean, { timeout: 5000 }); else setTimeout(clean, 3000);
}

if (lang === 'en') keepOffline('en');
// installata come app: anche il lettore dei PDF si scarica subito, così c'è tutto dall'inizio
if (isInstalled()) keepOffline('pdf');

// Service worker: uso offline e installazione come app (non attivo su file://)
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // versione nuova già scaricata: se si è appena aperta l'app e non si è toccato niente si ricarica da sola, altrimenti avvisa
  const updating = !!navigator.serviceWorker.controller; // alla prima visita non c'è niente da aggiornare
  let touched = false;
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { touched = true; }, { once: true, capture: true });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updating) return;
    if (!touched && performance.now() < 15000) { store.flush(); location.reload(); } else toast(t('Versione nuova pronta: la trovi alla prossima apertura.'), 'info', 5000);
  }, { once: true });
  navigator.serviceWorker.register('./sw.js').catch(() => { /* facoltativo */ });
}
