// Scontro di un gruppo: ordine di iniziativa, turno e round. Solo conti di ordine: iniziativa e PF
// li scrive chi conduce. Ogni funzione restituisce un nuovo scontro, senza toccare quello ricevuto.
// { round, turn: id di chi tocca (null = non ancora cominciato), order: [{ id, cid?, name?, init, pf, max }] }
// cid = personaggio del gruppo; senza cid è un avversario (o un alleato) con il suo nome.

/** Dal più alto; a parità resta l'ordine di arrivo, chi non ha ancora l'iniziativa va in fondo. */
export const byInit = (order) => [...order].sort((a, b) => ((b.init ?? -1e9) - (a.init ?? -1e9)));

export const startCombat = (members) => ({ round: 1, turn: null, order: members.map(memberEntry) });
const memberEntry = ({ cid, pf, max }) => ({ id: cid, cid, init: null, pf, max });
export const addMember = (c, m) => ({ ...c, order: byInit([...c.order, memberEntry(m)]) });

export function setEntry(c, id, patch) {
  return { ...c, order: byInit(c.order.map((x) => (x.id === id ? { ...x, ...patch } : x))) };
}

/** Uno o più avversari uguali: se sono più di uno si numerano. */
export function addFoes(c, { name, init = null, pf = null, count = 1 }, newId) {
  const foes = Array.from({ length: count }, (_, i) => ({ id: newId(), name: count > 1 ? `${name} ${i + 1}` : name, init, pf, max: pf }));
  return { ...c, order: byInit([...c.order, ...foes]) };
}

export function moveTurn(c, dir = 1) {
  const n = c.order.length;
  if (!n) return c;
  const i = c.order.findIndex((x) => x.id === c.turn);
  if (i < 0) return { ...c, turn: c.order[0].id };
  if (dir < 0 && i === 0 && c.round <= 1) return c; // prima dell'inizio non si torna
  const j = (i + dir + n) % n;
  const round = dir > 0 && j <= i ? c.round + 1 : dir < 0 && j >= i ? Math.max(1, c.round - 1) : c.round;
  return { ...c, round, turn: c.order[j].id };
}

/** Toglie qualcuno: se era il suo turno passa al successivo. */
export function dropEntry(c, id) {
  const next = c.turn === id ? moveTurn(c) : c;
  const order = c.order.filter((x) => x.id !== id);
  return { ...next, order, turn: next.turn === id ? null : next.turn };
}

/** A pari iniziativa con chi sta sopra si può passare avanti; non durante il proprio turno (chi sta sopra agirebbe due volte). */
export function canGoFirst(c, id) {
  const i = c.order.findIndex((x) => x.id === id);
  return i > 0 && id !== c.turn && c.order[i].init !== null && c.order[i].init === c.order[i - 1].init;
}

/** Scambia con chi sta sopra, a pari iniziativa. Se toccava a chi viene superato, ora tocca a chi passa avanti. */
export function goFirst(c, id) {
  if (!canGoFirst(c, id)) return c;
  const i = c.order.findIndex((x) => x.id === id);
  const order = [...c.order];
  [order[i - 1], order[i]] = [order[i], order[i - 1]];
  return { ...c, order, turn: c.turn === order[i].id ? id : c.turn };
}
