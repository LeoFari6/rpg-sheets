// Service worker: rende l'app utilizzabile offline.
// Strategia "prima la cache": l'app si apre subito dai file salvati, anche con poca linea. Gli aggiornamenti
// arrivano dietro le quinte: il browser ricontrolla questo file a ogni apertura e, se CACHE è cambiato, scarica
// tutti i file nuovi e poi sostituisce i vecchi in blocco (js/app.js ricarica la pagina o avvisa).
// Quindi: a ogni modifica di un file dell'app va aumentato il numero di CACHE, o nessuno la vedrà.
const CACHE = 'gdr-schede-v537';
const EN = './js/i18n-en.js'; // testi inglesi: in cache solo per chi li usa
// PDF.js, il lettore dei PDF: pesa, quindi si scarica al primo PDF e resta in una cache sua, che gli
// aggiornamenti dell'app non toccano. Se si aggiorna la cartella vendor/pdfjs va cambiato il numero.
const PDF_CACHE = 'gdr-schede-pdfjs-1';
const PDF = ['./vendor/pdfjs/pdf.min.mjs', './vendor/pdfjs/pdf.worker.min.mjs', './vendor/pdfjs/wasm/jbig2.wasm', './vendor/pdfjs/wasm/openjpeg.wasm', './vendor/pdfjs/wasm/qcms_bg.wasm'];
const ASSETS = [
  './', './manifest.webmanifest', './css/style.css',
  './js/app.js', './js/ui.js', './js/select.js', './js/store.js', './js/theme.js', './js/formula.js', './js/converter.js', './js/units.js', './js/tools.js', './js/pointbuy.js', './js/actions-ref.js',
  './js/engine.js', './js/systems.js', './js/sheet-render.js', './js/richtext.js', './js/spells.js', './js/images.js', './js/tables.js', './js/i18n.js', './js/cropper.js', './js/audio-trim.js', './js/status.js', './js/conditions.js', './js/icon-data.js', './js/levelup.js', './js/rest.js', './js/device.js', './js/effects.js', './js/settings.js', './js/backgrounds.js', './js/search.js', './js/library.js', './js/extras.js', './js/links.js', './js/rich-editor.js', './js/credits.js', './js/formula-help.js', './js/welcome.js',
  './js/views/home.js', './js/views/sheet.js', './js/views/spell-list.js', './js/views/pdf.js', './js/views/party.js', './js/party.js', './js/combat.js', './js/backup.js', './js/pdfs.js', './js/pdf-compress.js', './js/storage.js',
  './icons/icon-64.png', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/logo.png',
  './backgrounds/notte.svg',
  './backgrounds/foresta.svg', './backgrounds/sotterraneo.svg', './backgrounds/tramonto.svg',
  './backgrounds/dune.svg', './backgrounds/mare.svg', './backgrounds/inverno.svg', './backgrounds/colline.svg',
];

// i file nuovi si chiedono al server, non alla cache del browser (che per qualche minuto darebbe i vecchi)
const fresh = (url) => new Request(url, { cache: 'no-cache' });

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map(fresh))
    // chi li aveva già (cache della versione di prima) li ritrova aggiornati
    .then(() => caches.match(EN)).then((had) => had && c.add(fresh(EN)))).then(keepPdf).then(() => self.skipWaiting()));
});

// fino alla v510 il lettore stava nella cache dell'app: si sposta, senza riscaricarlo
async function keepPdf() {
  const c = await caches.open(PDF_CACHE);
  for (const f of PDF) if (!await c.match(f)) { const r = await caches.match(f); if (r) await c.put(f, r); }
}

self.addEventListener('message', (e) => {
  if (e.data === 'pdf') e.waitUntil(caches.open(PDF_CACHE).then(async (c) => { for (const f of PDF) if (!await c.match(f)) await c.add(f); }).catch(() => { /* si riprova al prossimo PDF */ }));
  if (e.data === 'en') e.waitUntil(caches.open(CACHE).then(async (c) => { if (!await c.match(EN)) await c.add(EN); }).catch(() => { /* si riprova al prossimo avvio */ }));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PDF_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const HOME = new URL(self.registration.scope).pathname;
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (e.request.url.includes('/vendor/pdfjs/')) { // non cambia mai: prima la cache
    e.respondWith(caches.open(PDF_CACHE).then(async (c) => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => {
    // la pagina dell'app è sempre "./" (alcuni server reindirizzano index.html)
    const home = e.request.mode === 'navigate' && [HOME, `${HOME}index.html`].includes(new URL(e.request.url).pathname);
    const hit = await c.match(home ? './' : e.request, { ignoreSearch: true });
    if (hit) return hit;
    // non in cache (immagini del README, testi inglesi la prima volta…): dalla rete.
    // Senza rete mai la pagina al posto di uno script: il browser lo scarterebbe e l'app resterebbe vuota.
    try {
      const res = await fetch(e.request, { cache: 'no-cache' });
      if (res.ok && res.status === 200) c.put(e.request, res.clone()).catch(() => { /* spazio finito */ });
      return res;
    } catch { return (e.request.mode === 'navigate' && await c.match('./')) || Response.error(); }
  }));
});
