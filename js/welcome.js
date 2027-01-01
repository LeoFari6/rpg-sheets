// Introduzione del primo avvio: lingua, tema, grafica e come installare l'app. Poi non compare più
// (le stesse scelte restano nelle impostazioni).
import { h, icon, modal } from './ui.js';
import { store } from './store.js';
import { t, lang, setLang, loadLang, keepLang, LANGS } from './i18n.js';
import { applyTheme, LOOKS, currentLook, saveLook } from './theme.js';
import { langError } from './settings.js';
import { isInstalled, installWay } from './device.js';

/** Un gruppo di pulsanti tra cui sceglierne uno. `choices` = [[valore, contenuto…]]. */
function choose(cls, label, choices, current, onPick) {
  const btns = choices.map(([k, ...content]) => h('button', { type: 'button', 'aria-pressed': String(k === current), onclick: (e) => {
    btns.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
    onPick(k);
  } }, ...content));
  return h('div', { class: cls, role: 'group', 'aria-label': label }, btns);
}

// miniatura di una scheda, con i colori del tema (per "Automatico" metà e metà)
const thumb = (k) => h('span', { class: `wl-thumb ${k}`, 'aria-hidden': 'true' },
  (k === 'auto' ? ['light', 'dark'] : [k]).map((x) => h('span', { class: x }, h('i'), h('i'), h('i'))));

// miniatura delle grafiche: riquadri netti con la riga d'inchiostro, tondi, oppure solo righe
const lookThumb = (k) => h('span', { class: `wl-thumb look ${k}`, 'aria-hidden': 'true' }, h('b'), h('b'));

// ---- installazione come app ----
// Chrome ed Edge avvisano quando l'app si può installare: allora basta un pulsante. Altrimenti si spiega come fare.
let installEvent = null;
let onInstallable = null;
addEventListener('beforeinstallprompt', (e) => {
  if (!store.needsIntro()) return; // fuori dall'introduzione resta l'avviso del browser
  e.preventDefault();
  installEvent = e;
  onInstallable?.();
});

const installSteps = () => ({
  ios: t('Tocca Condividi, poi «Aggiungi alla schermata Home». Meglio farlo prima di creare i personaggi.'),
  mac: t('Menu File, poi «Aggiungi al Dock». Meglio farlo prima di creare i personaggi.'),
  android: t('Apri il menu ⋮ del browser, poi «Installa app» o «Aggiungi a schermata Home».'),
  desktop: t('Premi l\'icona di installazione a destra nella barra degli indirizzi.'),
  none: t('Con questo browser non si può: apri il sito con Chrome, Edge o Safari.'),
}[installWay()]);

function installRow() {
  if (isInstalled()) return null;
  const text = h('small', {}, installSteps());
  const btn = h('button', { type: 'button', class: 'btn small', hidden: true, onclick: async () => {
    const e = installEvent;
    installEvent = null;
    btn.hidden = true; // la richiesta del browser si può mostrare una volta sola
    await e?.prompt();
    const choice = await e?.userChoice;
    text.textContent = choice?.outcome === 'accepted' ? t('Fatto: la trovi tra le tue app.') : installSteps();
  } }, t('Installa'));
  onInstallable = () => { btn.hidden = false; text.textContent = t('Si apre da sola, fuori dal browser, anche offline.'); };
  if (installEvent) onInstallable();
  return h('div', { class: 'wl-install' }, icon('download'),
    h('span', {}, h('strong', {}, t('Installala come app')), text), btn);
}

export async function openWelcome() {
  store.startIntro();
  const group = (title, el) => h('section', {}, h('h3', {}, title), el);
  await modal({
    cls: 'welcome',
    body: h('div', { class: 'wl' },
      h('div', { class: 'wl-head' },
        h('img', { src: 'icons/logo.png', alt: '' }),
        h('h2', { tabindex: '-1', autofocus: true }, t('RPG Sheets')),
        // cambiando lingua la pagina si ridisegna e l'introduzione si riapre tradotta
        choose('set-seg app', 'Lingua / Language', Object.entries(LANGS), lang, (k) => { loadLang(k).then(() => { store.flush(); setLang(k); }).catch(langError); })),
      h('p', { class: 'wl-lead' }, t('Schede per D&D e Cyberpunk RED, da usare al tavolo. Senza account, anche offline.')),
      h('div', { class: 'wl-pick' },
        group(t('Tema'), choose('wl-opts', t('Tema'), [['auto', t('Automatico')], ['light', t('Chiaro')], ['dark', t('Scuro')]].map(([k, l]) => [k, thumb(k), h('span', {}, l)]),
          store.setting('theme') || 'auto', (k) => { store.setSetting('theme', k); applyTheme(); })),
        group(t('Grafica'), choose('wl-opts', t('Grafica'), LOOKS.map(([k, name]) => [k, lookThumb(k), h('span', {}, t(name))]),
          currentLook(), saveLook))),
      // l'app installata a volte ha un archivio diverso dal browser (iPhone, Mac): meglio dirlo a tutti
      h('p', { class: 'wl-note' }, h('strong', {}, t('I personaggi si salvano solo in questo browser.')), ' ',
        t('Se cambi browser o dispositivo, o passi all\'app installata, potresti non ritrovarli: portali con Esporta e Importa, nelle impostazioni.')),
      installRow()),
    actions: [{ label: t('Inizia'), value: true, cls: 'primary' }],
  });
  onInstallable = null;
  keepLang();
  store.endIntro();
}
