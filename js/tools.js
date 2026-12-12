// Finestra "Strumenti" (schede di D&D): si sceglie lo strumento, che si apre in una finestra sua
// con "Indietro" per tornare alla scelta. Strumenti: convertitore di misure, point buy, serie standard
// e promemoria delle azioni.
import { h, modal, confirmDialog, toast } from './ui.js';
import { t } from './i18n.js';
import { conditionIcon } from './conditions.js';
import { openConverter } from './converter.js';
import { PB_MIN, PB_BUDGET, pointCost, pointsSpent, canRaise, STANDARD_ARRAY, assignStandard } from './pointbuy.js';
import { actionsFor } from './actions-ref.js';

const STATS = [['for', 'Forza'], ['des', 'Destrezza'], ['cos', 'Costituzione'], ['int', 'Intelligenza'], ['sag', 'Saggezza'], ['car', 'Carisma']];

// applyStats (solo dalla scheda): scrive i punteggi nelle caratteristiche del personaggio.
// sysId: la scheda (le azioni del 2024 sono un po' diverse).
export async function openTools({ applyStats = null, sysId = 'dnd5e' } = {}) {
  const tools = [
    { id: 'conv', ico: 'righello', name: t('Convertitore di misure'), text: t('Piedi, metri e caselle; miglia e chilometri; libbre e chilogrammi.'), open: () => openConverter({ back: true }) },
    { id: 'pb', ico: 'd20', name: t('Point buy'), text: t('Le caratteristiche comprate con i punti: da 8 a 15, 27 punti.'), open: () => openPointBuy({ applyStats }) },
    { id: 'std', ico: 'd6', name: t('Serie standard'), text: t('Sei punteggi fissi (15, 14, 13, 12, 10, 8) da dare alle caratteristiche.'), open: () => openStandardArray({ applyStats }) },
    { id: 'act', ico: 'azione', name: t('Promemoria delle azioni'), text: t('Cosa puoi fare nel tuo turno di combattimento.'), open: () => openActions(sysId) },
  ];
  for (;;) {
    let chosen = null;
    const list = h('div', { class: 'tool-list' }, tools.map((x) => h('button', {
      type: 'button', class: 'tool-card',
      // la scelta chiude questa finestra (come Annulla) e apre lo strumento
      onclick: (e) => { chosen = x; e.currentTarget.closest('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true })); },
    }, h('span', { class: 'tool-ico' }, conditionIcon(x.ico)), h('span', { class: 'tool-txt' }, h('strong', {}, x.name), h('small', {}, x.text)))));
    await modal({
      title: h('span', { class: 'conv-title' }, conditionIcon('calcolatrice'), h('span', {}, t('Strumenti'))),
      body: list, outside: true,
      actions: [{ label: t('Chiudi'), value: null }],
    });
    if (!chosen) return;
    if ((await chosen.open()) !== 'back') return;
  }
}

async function openPointBuy({ applyStats }) {
  let budget = PB_BUDGET;
  const scores = Object.fromEntries(STATS.map(([k]) => [k, PB_MIN]));
  const left = h('strong', { class: 'pb-left' });
  const rows = h('div', { class: 'pb-rows' });
  const budgetIn = h('input', {
    class: 'input num pb-budget', type: 'number', min: 0, max: 99, inputmode: 'numeric', value: budget, 'aria-label': t('Punti a disposizione'),
    onkeydown: (e) => { if (e.key === 'Enter') e.preventDefault(); },
    oninput: (e) => { const n = Math.floor(Number(e.target.value)); budget = Number.isFinite(n) && n >= 0 ? Math.min(99, n) : PB_BUDGET; draw(); },
  });
  const draw = () => {
    const spent = pointsSpent(scores);
    left.textContent = t('{n} di {tot}', { n: budget - spent, tot: budget });
    left.classList.toggle('over', spent > budget);
    rows.replaceChildren(...STATS.map(([k, label]) => h('div', { class: 'pb-row' },
      h('span', { class: 'pb-name' }, t(label)),
      h('span', { class: 'uses-pill pb-pill' },
        h('button', { type: 'button', class: 'uses-btn', 'aria-label': t('Abbassa {nome}', { nome: t(label) }), disabled: scores[k] <= PB_MIN, onclick: () => { scores[k] -= 1; draw(); } }, '−'),
        h('span', { class: 'uses-num pb-val' }, h('b', {}, scores[k])),
        h('button', { type: 'button', class: 'uses-btn', 'aria-label': t('Alza {nome}', { nome: t(label) }), disabled: !canRaise(scores, k, budget), onclick: () => { scores[k] += 1; draw(); } }, '+')),
      h('span', { class: 'pb-cost' }, t('{n} punti', { n: pointCost(scores[k]) })))));
  };
  draw();

  const body = h('div', { class: 'stack gap pb' },
    h('p', { class: 'muted small' }, t('Ogni caratteristica parte da 8 e si alza fino a 15 spendendo punti (14 e 15 costano di più). I bonus di specie o background si aggiungono a parte.')),
    h('div', { class: 'pb-head' },
      h('label', { class: 'pb-budget-lbl' }, h('span', { class: 'lbl' }, t('Punti a disposizione')), budgetIn),
      h('div', { class: 'pb-left-box' }, h('span', { class: 'lbl' }, t('Rimasti')), left),
      h('button', { type: 'button', class: 'btn ghost small pb-reset', onclick: () => { for (const [k] of STATS) scores[k] = PB_MIN; draw(); } }, t('Ricomincia'))),
    rows);

  const r = await modal({
    title: h('span', { class: 'conv-title' }, conditionIcon('d20'), h('span', {}, t('Point buy'))),
    body, outside: true,
    actions: [
      { label: t('Indietro'), value: 'back' },
      applyStats ? { label: t('Usa nella scheda'), value: 'apply' } : null,
      { label: t('Chiudi'), value: true, cls: 'primary' },
    ].filter(Boolean),
  });
  if (r === 'apply') { await confirmApply(scores, applyStats); return true; }
  return r;
}

// conferma e scrive i punteggi nella scheda
async function confirmApply(scores, applyStats) {
  const list = STATS.map(([k, label]) => `${t(label)} ${scores[k]}`).join(', ');
  if (await confirmDialog(t('Usare questi punteggi?'), t('Le caratteristiche della scheda diventano: {elenco}.', { elenco: list }), t('Usa'))) {
    applyStats({ ...scores });
    toast(t('Caratteristiche aggiornate'), 'ok');
  }
}

// Serie standard: ogni caratteristica prende uno dei sei valori; un valore già usato passa
// a quella scelta e l'altra prende il suo (scambio)
async function openStandardArray({ applyStats }) {
  let assigned = Object.fromEntries(STATS.map(([k]) => [k, null]));
  const rows = h('div', { class: 'pb-rows' });
  const free = h('div', { class: 'std-free' });
  const draw = () => {
    const used = new Set(Object.values(assigned).filter((v) => v != null));
    const left = STANDARD_ARRAY.filter((v) => !used.has(v));
    free.replaceChildren(left.length
      ? h('span', { class: 'muted small' }, t('Da assegnare:'), ...left.map((v) => h('span', { class: 'std-chip' }, String(v))))
      : h('span', { class: 'muted small' }, t('Tutti i valori sono assegnati.')));
    rows.replaceChildren(...STATS.map(([k, label]) => {
      const sel = h('select', { class: 'input std-sel', 'aria-label': t(label) },
        h('option', { value: '' }, '—'),
        STANDARD_ARRAY.map((v) => {
          const owner = STATS.find(([o]) => o !== k && assigned[o] === v);
          return h('option', { value: String(v) }, owner ? `${v} · ${t(owner[1])}` : String(v));
        }));
      sel.value = assigned[k] == null ? '' : String(assigned[k]);
      sel.addEventListener('change', () => { assigned = assignStandard(assigned, k, sel.value ? Number(sel.value) : null); draw(); });
      return h('div', { class: 'pb-row std-row' }, h('span', { class: 'pb-name' }, t(label)), sel);
    }));
  };
  draw();
  const body = h('div', { class: 'stack gap pb' },
    h('p', { class: 'muted small' }, t('Dai a ogni caratteristica uno dei sei valori, ognuno una volta sola. Scegliendo un valore già usato, le due caratteristiche se lo scambiano. I bonus di specie o background si aggiungono a parte.')),
    h('div', { class: 'pb-head' }, free,
      h('button', { type: 'button', class: 'btn ghost small pb-reset', onclick: () => { assigned = Object.fromEntries(STATS.map(([k]) => [k, null])); draw(); } }, t('Ricomincia'))),
    rows);
  for (;;) {
    const r = await modal({
      title: h('span', { class: 'conv-title' }, conditionIcon('d6'), h('span', {}, t('Serie standard'))),
      body, outside: true,
      actions: [
        { label: t('Indietro'), value: 'back' },
        applyStats ? { label: t('Usa nella scheda'), value: 'apply' } : null,
        { label: t('Chiudi'), value: true, cls: 'primary' },
      ].filter(Boolean),
    });
    if (r !== 'apply') return r;
    // vanno assegnati tutti, altrimenti si torna alla finestra
    if (Object.values(assigned).some((v) => v == null)) { toast(t('Assegna prima tutti e sei i valori'), 'error'); continue; }
    await confirmApply(assigned, applyStats);
    return true;
  }
}

// Promemoria delle azioni: solo da leggere
async function openActions(sysId) {
  const { actions, extra } = actionsFor(sysId);
  const item = ([name, text]) => h('div', { class: 'act-ref' }, h('strong', {}, t(name)), h('span', {}, t(text)));
  const body = h('div', { class: 'stack gap act-ref-list' },
    h('p', { class: 'muted small' }, t(sysId === 'dnd2024' ? 'Nel tuo turno puoi muoverti e fare un\'azione (regole del 2024). In breve:' : 'Nel tuo turno puoi muoverti e fare un\'azione. In breve:')),
    h('section', { class: 'stack' }, h('h3', { class: 'act-ref-h' }, t('Azioni')), actions.map(item)),
    h('section', { class: 'stack' }, h('h3', { class: 'act-ref-h' }, t('Oltre all\'azione')), extra.map(item)));
  return modal({
    title: h('span', { class: 'conv-title' }, conditionIcon('azione'), h('span', {}, t('Promemoria delle azioni'))),
    body, outside: true, wide: true,
    actions: [{ label: t('Indietro'), value: 'back' }, { label: t('Chiudi'), value: true, cls: 'primary' }],
  });
}
