// Guida alle formule, dalle impostazioni: dove si scrivono, quali valori si possono richiamare, esempi.
import { h, modal } from './ui.js';
import { t } from './i18n.js';
import { Engine } from './engine.js';
import { calcText } from './formula.js';

// valori più utili per famiglia di schede: [cosa scrivere, spiegazione]
const DND = {
  name: 'D&D',
  refs: [
    ['@livello', 'Livello della prima classe'],
    ['@livello_2', 'Livello della seconda classe (anche _3 e _4)'],
    ['@livello_tot', 'Livello totale del personaggio'],
    ['@comp', 'Bonus di competenza'],
    ['@for_mod', 'Modificatore di Forza'],
    ['@des_mod', 'Modificatore di Destrezza'],
    ['@cos_mod', 'Modificatore di Costituzione'],
    ['@int_mod', 'Modificatore di Intelligenza'],
    ['@sag_mod', 'Modificatore di Saggezza'],
    ['@car_mod', 'Modificatore di Carisma'],
    ['@for', 'Punteggio intero di Forza (anche @des, @cos, @int, @sag, @car)'],
    ['@att_inc', 'Bonus di attacco con gli incantesimi'],
    ['@cd_inc', 'CD degli incantesimi'],
  ],
  examples: [
    ['1d20 + @comp + @des_mod', 'Per colpire con un\'arma'],
    ['1d8 + @des_mod', 'Danni di un\'arma'],
    ['1d20 + @att_inc', 'Per colpire con un incantesimo'],
    ['if(@livello_tot >= 5, 2, 1)d10', 'Danni che crescono: 1 dado, 2 dal 5° livello'],
    ['@livello * 5', 'Massimo di un contatore: cinque punti per livello'],
    ['max(1, @car_mod)', 'Massimo di un contatore: modificatore di Carisma, almeno 1'],
  ],
};
const CPR = {
  name: 'Cyberpunk RED',
  refs: [
    ['@rango', 'Rango dell\'abilità di ruolo'],
    ['@rif', 'Una statistica (anche @int, @des, @tec, @fre, @vol, @fort, @mov, @cor, @emp)'],
    ['@emp_att', 'EMP attuale'],
    ['@pf_max', 'Punti ferita massimi'],
  ],
  examples: [
    ['3d6 + @cor', 'Danni con una statistica aggiunta'],
    ['ceil(@rango / 2)d6', 'Un dado ogni due ranghi'],
  ],
};
const familyOf = (sys) => (/^dnd/.test(sys.id) ? DND : CPR);

/** Finestra con la guida. Con `sys` e `values` (da una scheda aperta) mostra anche quanto valgono adesso. */
export function openFormulaHelp(sys = null, values = null) {
  const engine = sys ? new Engine(sys, values || {}) : null;
  const now = (src) => { const r = engine && calcText(src, engine.resolver()); return r?.ok ? h('b', {}, r.value) : null; };
  const rows = (list, cls) => h('div', { class: `fx-list ${cls}` }, list.map(([src, text]) => h('div', { class: 'fx-row' }, h('code', {}, src), h('span', {}, t(text)), now(src))));
  const families = sys ? [familyOf(sys)] : [DND, CPR];
  const block = (key) => families.flatMap((f) => [families.length > 1 ? h('p', { class: 'fx-sub' }, f.name) : null, rows(f[key], `fx-${key}`)]);
  const title = (text) => h('h3', { class: 'set-h' }, t(text));
  const body = h('div', { class: 'fx' },
    h('p', {}, t('Una formula richiama un valore della scheda con la @. Quando quel valore cambia, il risultato si aggiorna da solo.')),
    title('Dove si scrivono'),
    h('div', { class: 'fx-list' }, [
      ['Attacchi e armi', sys && familyOf(sys) === CPR ? 'Nella colonna Danni, anche insieme a dadi e parole.' : 'Nelle colonne Per colpire e Danni, anche insieme a dadi e parole.'],
      ...(sys && familyOf(sys) === CPR ? [] : [['Contatori di un privilegio', 'Nel campo Massimo della tabella Contatori.']]),
    ].map(([a, b]) => h('div', { class: 'fx-row' }, h('strong', {}, t(a)), h('span', {}, t(b))))),
    h('p', {}, t('Negli attacchi vedi il risultato: tocca il campo per rivedere e cambiare la formula. Se qualcosa non va il testo diventa rosso (nei contatori compare ⚠).')),
    title('Valori che puoi usare'),
    engine ? h('p', {}, t('A destra, quanto valgono adesso per questo personaggio.')) : null,
    block('refs'),
    title('Operazioni'),
    h('div', { class: 'fx-list' }, [
      ['+ - * /', 'Le quattro operazioni, con le parentesi'],
      ['floor( )', 'Arrotonda per difetto'],
      ['ceil( )', 'Arrotonda per eccesso'],
      ['min( , )', 'Il più basso tra più valori'],
      ['max( , )', 'Il più alto tra più valori'],
      ['if( , , )', 'Condizione, valore se è vera, valore se è falsa'],
    ].map(([a, b]) => h('div', { class: 'fx-row' }, h('code', {}, a), h('span', {}, t(b))))),
    title('Esempi'),
    block('examples'),
    h('p', {}, t('Per usare un valore come numero di dadi mettilo tra parentesi: (@livello)d6.').replace('@livello', families[0] === CPR ? '@rango' : '@livello')));
  return modal({ title: t('Formule'), body, outside: true, cls: 'settings', actions: [{ label: t('Chiudi'), value: true, cls: 'primary' }] });
}

/** Pulsante per le impostazioni: apre la guida sopra la finestra. `get()` = { sys, values } della scheda aperta. */
export const formulaHelpButton = (get = () => ({})) => h('button', { type: 'button', class: 'set-act', onclick: () => { const { sys, values } = get(); openFormulaHelp(sys, values); } },
  h('span', {}, t('Formule')), h('small', {}, t('Attacchi e contatori che si aggiornano da soli')));
