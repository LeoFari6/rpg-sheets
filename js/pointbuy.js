// Point buy delle caratteristiche (D&D 5e e 2024): ogni punteggio parte da 8 e si compra con i
// punti a disposizione (di base 27), fino a 15. Il costo cresce dal 14 in su.
export const PB_MIN = 8;
export const PB_MAX = 15;
export const PB_BUDGET = 27;
const COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };

/** Costo di un punteggio (fuori dall'intervallo: null). */
export const pointCost = (score) => (COST[score] ?? null);

/** Punti spesi per tutti i punteggi. */
export const pointsSpent = (scores) => Object.values(scores).reduce((sum, v) => sum + (pointCost(v) ?? 0), 0);

/** Si può alzare `key` di uno senza superare il massimo né i punti a disposizione? */
export function canRaise(scores, key, budget = PB_BUDGET) {
  const v = scores[key];
  if (v >= PB_MAX) return false;
  return pointsSpent(scores) - pointCost(v) + pointCost(v + 1) <= budget;
}

// Serie standard: sei punteggi fissi, uno per caratteristica.
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

/**
 * Assegna `value` a `key` (null = toglie). Se il valore era già di un'altra caratteristica,
 * le due si scambiano: così ogni valore resta usato una volta sola.
 */
export function assignStandard(assigned, key, value) {
  const next = { ...assigned };
  const other = value == null ? null : Object.keys(next).find((k) => k !== key && next[k] === value);
  if (other) next[other] = next[key] ?? null;
  next[key] = value;
  return next;
}
