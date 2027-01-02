// Personaggio di esempio: si crea dalla home vuota, per vedere una scheda già compilata.
// È un personaggio come gli altri: si modifica e si elimina. Testi nostri, nella lingua dell'app.
import { METRIC, IMPERIAL } from './units.js';

/** { name, systemId, values } dell'esempio. `en`: in inglese, con piedi e libbre. */
export function exampleCharacter(en = false) {
  const x = (it, eng) => (en ? eng : it);
  const spell = (nome, liv, scuola, tempo, gittata, componenti, durata, note, more = {}) => ({ nome, liv, scuola, tempo, gittata, componenti, durata, note, prep: false, rit: false, extra: false, ...more });
  const action = x('1 azione', '1 action');
  const instant = x('Istantanea', 'Instantaneous');
  const item = (icona, oggetto, qta, peso, note = '', sint = false) => ({ ...(icona ? { icona } : {}), oggetto, qta, peso, note, sint });
  const feat = (nome, testo, more = {}) => ({ nome, testo, usi: 0, usati: 0, ricarica: '', contatori: [], ...more });
  return {
    name: x('Aelin (esempio)', 'Aelin (example)'),
    systemId: 'dnd5e',
    values: {
      misure: en ? IMPERIAL : METRIC,
      classe: 'Mago', livello: 3, sottoclasse: x('Scuola di Invocazione', 'School of Evocation'),
      specie: x('Elfo alto', 'High elf'), background: x('Sapiente', 'Sage'), allineamento: 'Neutrale buono', px: 1200,
      for: 8, des: 14, cos: 14, int: 17, sag: 12, car: 10,
      ca: 12, velocita: x('9 m', '30 ft'), pf: 15, pf_max: 20,
      ts_int: 1, ts_sag: 1, arcano: 1, storia: 1, indagare: 1, intuizione: 1,
      slot_1: 1,
      lingue: x('Comune, Elfico, Draconico', 'Common, Elvish, Draconic'),
      attacchi: [
        { nome: x('Pugnale', 'Dagger'), colpire: '+@comp+@des_mod', danni: x('1d4 + @des_mod perforanti', '1d4 + @des_mod piercing'), note: x('Si può anche lanciare', 'Can also be thrown') },
        { nome: x('Dardo di fuoco', 'Fire Bolt'), colpire: '+@comp+@int_mod', danni: x('1d10 fuoco', '1d10 fire'), note: '', incantesimo: x('Dardo di fuoco', 'Fire Bolt') },
      ],
      incantesimi: [
        spell(x('Dardo di fuoco', 'Fire Bolt'), 0, 'Invocazione', action, x('36 m', '120 ft'), 'V, S', instant, x('Una scintilla lanciata contro un bersaglio.', 'A spark hurled at one target.')),
        spell(x('Mano magica', 'Mage Hand'), 0, 'Evocazione', action, x('9 m', '30 ft'), 'V, S', x('1 minuto', '1 minute'), x('Comoda per le maniglie sospette.', 'Handy for suspicious door handles.')),
        spell(x('Dardo incantato', 'Magic Missile'), 1, 'Invocazione', action, x('36 m', '120 ft'), 'V, S', instant, x('Da usare quando non posso permettermi di sbagliare.', 'For when I cannot afford to miss.'), { prep: true }),
        spell(x('Scudo', 'Shield'), 1, 'Abiurazione', x('1 reazione', '1 reaction'), x('Incantatore', 'Self'), 'V, S', '1 round', '', { prep: true }),
        spell(x('Individuazione del magico', 'Detect Magic'), 1, 'Divinazione', action, x('Incantatore', 'Self'), 'V, S', x('Concentrazione, fino a 10 minuti', 'Concentration, up to 10 minutes'), '', { rit: true }),
        spell(x('Passo velato', 'Misty Step'), 2, 'Evocazione', x('1 azione bonus', '1 bonus action'), x('Incantatore', 'Self'), 'V', instant, '', { prep: true }),
      ],
      privilegi_classe: [
        feat(x('Recupero arcano', 'Arcane Recovery'), x('Durante un riposo breve recupero qualche slot.', 'I regain a few slots during a short rest.'), { usi: 1, ricarica: 'Riposo lungo' }),
      ],
      inventario: [
        item('📕', x('Libro degli incantesimi', 'Spellbook'), 1, x(1.5, 3), x('Rilegato in pelle blu. Le ultime pagine sono ancora bianche.', 'Bound in blue leather. The last pages are still blank.')),
        item('🪄', x('Bacchetta di quercia', 'Oak wand'), 1, x(0.5, 1), x('Focus arcano, incisa con rune lunari', 'Arcane focus, carved with moon runes'), true),
        item('🧪', x('Pozione di guarigione', 'Healing potion'), 2, x(0.25, 0.5)),
        item('', x('Corda (15 m)', 'Rope (50 ft)'), 1, x(5, 10)),
        item('', x('Razioni', 'Rations'), 5, x(1, 2), x('Bastano fino al passo', 'Enough to reach the pass')),
      ],
      mr: 30, ma: 12, mo: 45,
      tratti: x('Prendo appunti su tutto, anche durante i combattimenti.', 'I take notes on everything, even in the middle of a fight.'),
      legami: x('L’archivista che mi ha cresciuta è sparito, lasciando solo una mappa.', 'The archivist who raised me vanished, leaving only a map.'),
      difetti: x('Non so resistere a una porta chiusa.', 'I cannot resist a locked door.'),
      schede_note: [
        feat(x('Come usare questo esempio', 'How to use this example'), x('Tocca qualsiasi valore per cambiarlo: il resto si aggiorna da solo.\n\nQuando non ti serve più, eliminalo dal menu del personaggio nella home.', 'Tap any value to change it: the rest updates by itself.\n\nWhen you no longer need it, delete it from the character’s menu on the home page.')),
      ],
    },
  };
}
