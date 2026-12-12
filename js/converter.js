// Convertitore di misure (schede di D&D): piedi ⇄ metri ⇄ caselle, miglia ⇄ chilometri, libbre ⇄
// chilogrammi. Si scrive in una casella e le altre si aggiornano. Due modi: come nei manuali in
// italiano (5 piedi = 1,5 m, 1 miglio = 1,5 km, 1 libbra = 0,5 kg) oppure con i valori esatti.
import { h, modal } from './ui.js';
import { t, locale } from './i18n.js';
import { store } from './store.js';
import { conditionIcon } from './conditions.js';
import { parseNum, convert } from './units.js';

const fmt = (n) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Math.round(n * 100) / 100);

// back: dalla finestra Strumenti (c'è "Indietro"). Restituisce 'back' se si torna agli strumenti.
export async function openConverter({ back = false } = {}) {
  let mode = store.setting('convertExact') ? 'esatto' : 'manuale';
  const groups = [
    { id: 'dist', title: t('Distanze'), units: [['ft', t('piedi')], ['m', t('metri')], ['sq', t('caselle')]] },
    { id: 'long', title: t('Distanze lunghe'), units: [['mi', t('miglia')], ['km', t('chilometri')]] },
    { id: 'peso', title: t('Peso'), units: [['lb', t('libbre')], ['kg', t('chilogrammi')]] },
  ];
  const inputs = {}; // `${gruppo}.${unità}` → casella
  const last = {}; // gruppo → [unità, valore] scritti per ultimi (per riconvertire cambiando modo)

  const fill = (g, unit, value, skipSelf = true) => {
    last[g] = [unit, value];
    const out = convert(g, unit, value, mode);
    for (const [u, v] of Object.entries(out)) {
      if (skipSelf && u === unit) continue;
      inputs[`${g}.${u}`].value = fmt(v);
    }
  };
  const clear = (g, unit) => {
    delete last[g];
    for (const [k, el] of Object.entries(inputs)) if (k.startsWith(`${g}.`) && k !== `${g}.${unit}`) el.value = '';
  };

  const groupEl = (g) => h('fieldset', { class: 'conv-group' },
    h('legend', {}, g.title),
    h('div', { class: 'conv-row' }, g.units.map(([u, label], i) => {
      const input = h('input', {
        class: 'input num', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0', 'aria-label': label,
        onkeydown: (e) => { if (e.key === 'Enter') e.preventDefault(); }, // Invio non chiude la finestra
        oninput: (e) => { const n = parseNum(e.target.value); if (n === null) clear(g.id, u); else fill(g.id, u, n); },
      });
      inputs[`${g.id}.${u}`] = input;
      return [i ? h('span', { class: 'conv-eq', 'aria-hidden': 'true' }, '=') : null,
        h('label', { class: 'conv-cell' }, input, h('span', { class: 'conv-unit' }, label))];
    })));

  const modeSel = h('select', { class: 'input', 'aria-label': t('Valori') },
    h('option', { value: 'manuale' }, t('Come nei manuali (5 piedi = 1,5 m)')),
    h('option', { value: 'esatto' }, t('Valori esatti (1 piede = 0,3048 m)')));
  modeSel.value = mode;
  modeSel.addEventListener('change', () => {
    mode = modeSel.value;
    store.setSetting('convertExact', mode === 'esatto');
    for (const [g, [u, v]] of Object.entries(last)) fill(g, u, v);
  });

  const body = h('div', { class: 'stack gap conv' },
    h('p', { class: 'muted small' }, t('Scrivi un numero in una casella: le altre si aggiornano. Una casella della griglia è 5 piedi.')),
    groupEl(groups[0]),
    groupEl(groups[1]),
    groupEl(groups[2]),
    h('label', { class: 'stack' }, h('span', { class: 'lbl' }, t('Valori')), modeSel));

  return modal({
    title: h('span', { class: 'conv-title' }, conditionIcon('righello'), h('span', {}, t('Convertitore di misure'))),
    body,
    actions: [back ? { label: t('Indietro'), value: 'back' } : null, { label: t('Chiudi'), value: true, cls: 'primary' }].filter(Boolean),
    outside: true,
  });
}
