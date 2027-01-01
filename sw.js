// Service worker: rende l'app utilizzabile offline.
// Strategia "network first" per avere sempre l'ultima versione quando c'è
// connessione, con ripiego sulla cache quando si è offline.
const CACHE = 'gdr-schede-v523';
const EN = './js/i18n-en.js'; // testi inglesi: in cache solo per chi li usa
// PDF.js, il lettore dei PDF: pesa, quindi si scarica al primo PDF e resta in una cache sua, che gli
// aggiornamenti dell'app non toccano. Se si aggiorna la cartella vendor/pdfjs va cambiato il numero.
const PDF_CACHE = 'gdr-schede-pdfjs-1';
const PDF = ['./vendor/pdfjs/pdf.min.mjs', './vendor/pdfjs/pdf.worker.min.mjs', './vendor/pdfjs/wasm/jbig2.wasm', './vendor/pdfjs/wasm/openjpeg.wasm', './vendor/pdfjs/wasm/qcms_bg.wasm'];
const ASSETS = [
  './', './manifest.webmanifest', './css/style.css',
  './js/app.js', './js/ui.js', './js/store.js', './js/theme.js', './js/formula.js', './js/converter.js', './js/units.js', './js/tools.js', './js/pointbuy.js', './js/actions-ref.js',
  './js/engine.js', './js/systems.js', './js/sheet-render.js', './js/richtext.js', './js/spells.js', './js/images.js', './js/tables.js', './js/i18n.js', './js/cropper.js', './js/audio-trim.js', './js/status.js', './js/conditions.js', './js/levelup.js', './js/rest.js', './js/device.js', './js/effects.js', './js/settings.js', './js/backgrounds.js', './js/search.js', './js/library.js', './js/extras.js', './js/links.js', './js/rich-editor.js', './js/credits.js', './js/formula-help.js', './js/welcome.js',
  './js/views/home.js', './js/views/sheet.js', './js/views/spell-list.js', './js/views/pdf.js', './js/views/party.js', './js/party.js', './js/combat.js', './js/backup.js', './js/pdfs.js', './js/pdf-compress.js', './js/storage.js',
  './icons/icon-64.png', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/logo.png',
  './icons/condizioni/accecato.png', './icons/condizioni/affascinato.png', './icons/condizioni/afferrato.png', './icons/condizioni/assordato.png',
  './icons/condizioni/avvelenato.png', './icons/condizioni/incapacitato.png', './icons/condizioni/invisibile.png', './icons/condizioni/paralizzato.png',
  './icons/condizioni/pietrificato.png', './icons/condizioni/prono.png', './icons/condizioni/spaventato.png', './icons/condizioni/stordito.png',
  './icons/condizioni/privo_di_sensi.png', './icons/condizioni/trattenuto.png', './icons/condizioni/concentrazione.png', './icons/condizioni/indebolimento.png', './icons/condizioni/effetto.png', './icons/condizioni/clessidra.png', './icons/condizioni/infinito.png', './icons/condizioni/pergamena.png', './icons/condizioni/ispirazione.png', './icons/condizioni/azione.png', './icons/condizioni/privilegio.png', './icons/condizioni/forma.png', './icons/condizioni/compagno.png', './icons/condizioni/drago.png', './icons/condizioni/teschio.png', './icons/condizioni/drone.png', './icons/condizioni/zaino.png', './icons/condizioni/libro.png', './icons/condizioni/note.png', './icons/condizioni/libri.png', './icons/condizioni/elenco.png', './icons/condizioni/luna.png', './icons/condizioni/alba.png', './icons/condizioni/tavolozza.png', './icons/condizioni/calcolatrice.png', './icons/condizioni/righello.png', './icons/condizioni/palmo.png', './icons/condizioni/palizzata.png', './icons/condizioni/muro.png', './icons/condizioni/schivata.png', './icons/condizioni/scudo_fede.png', './icons/condizioni/scudo.png', './icons/condizioni/velocita.png', './icons/condizioni/benedizione.png', './icons/condizioni/anatema.png', './icons/condizioni/guida.png', './icons/condizioni/ira.png', './icons/condizioni/attacco.png', './icons/condizioni/lentezza.png', './icons/condizioni/luminescenza.png', './icons/condizioni/aiuto.png', './icons/condizioni/senza_tracce.png', './icons/condizioni/eroismo.png', './icons/condizioni/sfocatura.png', './icons/condizioni/vantaggio.png', './icons/condizioni/svantaggio.png', './icons/condizioni/cyberocchio.png', './icons/condizioni/processore.png', './icons/condizioni/cybercuore.png', './icons/condizioni/d4.png', './icons/condizioni/d6.png', './icons/condizioni/d8.png', './icons/condizioni/d10.png', './icons/condizioni/d12.png', './icons/condizioni/d20.png', './icons/condizioni/medicine.png',
  './backgrounds/notte.svg',
  './backgrounds/foresta.svg', './backgrounds/sotterraneo.svg', './backgrounds/tramonto.svg',
  './backgrounds/dune.svg', './backgrounds/mare.svg', './backgrounds/inverno.svg', './backgrounds/colline.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)
    // chi li aveva già (cache della versione di prima) li ritrova aggiornati
    .then(() => caches.match(EN)).then((had) => had && c.add(EN))).then(keepPdf).then(() => self.skipWaiting()));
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
  e.respondWith(
    // no-cache: chiede sempre al server se il file è cambiato (evita versioni vecchie dalla cache HTTP)
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      // offline: il file dalla cache; per le pagine, la pagina principale ("./": alcuni server reindirizzano index.html).
      // Mai la pagina al posto di uno script: il browser lo scarterebbe e l'app resterebbe vuota.
      .catch(() => caches.match(e.request, { ignoreSearch: true })
        .then((r) => r || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()))),
  );
});
