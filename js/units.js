// Conversioni di misura usate dal convertitore (senza interfaccia, così si possono provare nei test).
// Due modi: come nei manuali in italiano (5 piedi = 1,5 m, 1 miglio = 1,5 km, 1 libbra = 0,5 kg)
// oppure con i valori esatti.
const FT_PER_SQUARE = 5; // una casella della griglia
export const FACTORS = {
  manuale: { ft: 0.3, mi: 1.5, lb: 0.5 },
  esatto: { ft: 0.3048, mi: 1.609344, lb: 0.45359237 },
};

/** Numero scritto a mano ("1,5", "30", " 2.5 ") → numero, o null se non lo è. */
export function parseNum(text) {
  const s = String(text ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!s || !/^-?\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Converte `value` da un'unità alle altre del suo gruppo. */
export function convert(group, unit, value, mode = 'manuale') {
  const f = FACTORS[mode] || FACTORS.manuale;
  if (group === 'dist') {
    const ft = unit === 'ft' ? value : unit === 'm' ? value / f.ft : value * FT_PER_SQUARE;
    return { ft, m: ft * f.ft, sq: ft / FT_PER_SQUARE };
  }
  if (group === 'long') {
    const mi = unit === 'mi' ? value : value / f.mi;
    return { mi, km: mi * f.mi };
  }
  const lb = unit === 'lb' ? value : value / f.lb;
  return { lb, kg: lb * f.lb };
}

