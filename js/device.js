// Funzioni del dispositivo: archivio persistente, schermo sempre acceso e condivisione di file.
// Tutto locale: nessuna richiesta in rete.

/** Chiede al service worker di tenere offline una parte che non sta nella cache iniziale: 'en' (testi inglesi) o 'pdf' (lettore). */
export function keepOffline(part) {
  if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then((r) => r.active?.postMessage(part));
}

// ---- archivio persistente ------------------------------------------------------
// Chiede al browser di non cancellare da solo i dati dell'app (spazio pieno, sito non aperto
// da tempo). Si chiede una volta sola, quando c'è almeno un personaggio da proteggere.
export async function keepData() {
  try {
    const s = navigator.storage;
    if (!s?.persist || (await s.persisted?.())) return;
    await s.persist();
  } catch { /* non supportato: i dati restano come prima */ }
}

// ---- schermo sempre acceso -----------------------------------------------------
// Mentre la scheda è aperta il telefono non si spegne. Il browser toglie il blocco quando
// l'app va in secondo piano: tornando visibile lo si richiede.
let lock = null;
let wanted = false;
/** Telefono o tablet (schermo touch, niente mouse): lo schermo acceso serve solo lì. */
export const isPhone = () => typeof matchMedia !== 'undefined' && matchMedia('(hover: none) and (pointer: coarse)').matches;
/** Finestra mobile sempre in primo piano (Chrome ed Edge da computer). */
export const pipSupported = () => typeof window !== 'undefined' && 'documentPictureInPicture' in window && !isPhone();
export const awakeSupported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;
async function acquire() {
  if (!wanted || lock || document.visibilityState !== 'visible' || !awakeSupported()) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
    if (!wanted) release(); // spento nel frattempo
  } catch { lock = null; /* es. batteria scarica: niente blocco */ }
}
function release() { const l = lock; lock = null; l?.release().catch(() => {}); }
/** Accende (true) o spegne (false) lo schermo sempre acceso. */
export function keepAwake(on) {
  wanted = !!on;
  if (wanted) acquire(); else release();
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', acquire);

// ---- installazione come app -------------------------------------------------------
/** Aperta come app installata, non in una scheda del browser. */
export const isInstalled = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
/** Come si installa su questo dispositivo: 'ios', 'android', 'mac' (Safari), 'desktop' (Chrome, Edge) o 'none'. */
export function installWay(ua = navigator.userAgent, touch = navigator.maxTouchPoints) {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'ios'; // l'iPad si presenta come un Mac
  if (/Android/.test(ua)) return 'android';
  if (/Chrome\//.test(ua)) return 'desktop';
  return /Macintosh/.test(ua) && /Safari\//.test(ua) ? 'mac' : 'none'; // Firefox da computer
}

/** Segno (un commento, invisibile) in testa ai PDF già compressi: scaricati e ricaricati si riconoscono. */
export const ZIPPED = '%gdr-compresso';
