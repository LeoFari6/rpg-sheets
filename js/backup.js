// Promemoria del backup: i dati stanno solo nel browser, quindi ogni tanto conviene salvarne una copia.
const DAY = 86400000;
export const REMIND_DAYS = 15;

/**
 * Se è ora di ricordare il backup: { days } = giorni dall'ultimo (null se non risulta mai fatto), altrimenti null.
 * `items` = personaggi e gruppi ({ createdAt, updatedAt }). Non compare se dall'ultimo backup non è cambiato niente.
 * `seen` = ultima volta che il promemoria è stato chiuso con la ×: poi torna solo dopo altri REMIND_DAYS giorni.
 */
export function backupDue({ items, last = 0, seen = 0, now = Date.now() }) {
  if (!items.length) return null;
  const since = last || Math.min(...items.map((x) => x.createdAt || x.updatedAt || now));
  if (now - Math.max(since, seen) < REMIND_DAYS * DAY) return null;
  if (last && !items.some((x) => (x.updatedAt || 0) > last)) return null;
  return { days: last ? Math.floor((now - last) / DAY) : null };
}
