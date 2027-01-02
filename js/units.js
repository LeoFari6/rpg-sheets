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


// ---- misure della scheda: metri e chili, oppure piedi e libbre (una scelta di ogni personaggio) ----
export const METRIC = 'm / kg';
export const IMPERIAL = 'ft / lb';
/** Il personaggio usa piedi e libbre? */
export const usesFeet = (values) => values?.misure === IMPERIAL;

// misure della scheda aperta: cambiano i testi dell'app (vedi t() in i18n.js)
let feet = false;
export const setFeet = (on) => { feet = !!on; };
export const inFeet = () => feet;

const round2 = (n) => Math.round(n * 100) / 100;
const TO_FEET = [[/m|metri|metro|meters?|metres?/, 'ft', 1 / 0.3], [/km/, 'mi', 1 / 1.5], [/kg/, 'lb', 2]];
const TO_METERS = [[/ft|feet|foot|piedi|piede/, 'm', 0.3], [/mi|miles?|miglia|miglio/, 'km', 1.5], [/lbs?|libbre|libbra/, 'kg', 0.5]];
const NUM = '\\d+(?:[.,]\\d+)?';
const finder = (rules) => new RegExp(`(${NUM}(?:\\s*[/–-]\\s*${NUM})*)(\\s*)(${rules.map(([re]) => re.source).join('|')})(?![\\p{L}\\d²³])`, 'giu');
const FIND = { ft: finder(TO_FEET), m: finder(TO_METERS) };
/**
 * Converte le misure dentro un testo, lasciando il resto: "9 m, volo 18 m" → "30 ft, volo 60 ft", "18/36 m" → "60/120 ft".
 * `whole`: numeri interi (testi dell'app, es. gli esempi).
 */
export function convertText(text, toFeet, { whole = false } = {}) {
  const rules = toFeet ? TO_FEET : TO_METERS;
  return String(text ?? '').replace(toFeet ? FIND.ft : FIND.m, (all, nums, sp, unit) => {
    const [, to, k] = rules.find(([re]) => new RegExp(`^(?:${re.source})$`, 'i').test(unit));
    return nums.replace(new RegExp(NUM, 'g'), (n) => {
      const v = Number(n.replace(',', '.')) * k;
      const r = String(whole ? Math.round(v) : round2(v));
      return n.includes('.') ? r : r.replace('.', ',');
    }) + (sp || ' ') + to;
  });
}
/** Numero (in metri o chili) da un'unità all'altra. `kind`: 'm' o 'kg'. */
export const convertNumber = (n, kind, toFeet) => round2(Number(n) * (kind === 'kg' ? 2 : 1 / 0.3) ** (toFeet ? 1 : -1));
/** Testo dell'app nelle misure della scheda aperta: "entro 1,5 m" → "entro 5 ft", "Peso (kg)" → "Peso (lb)". */
export const localMeasures = (s) => (feet ? convertText(s, true, { whole: true }).replace('(kg)', '(lb)') : s);
