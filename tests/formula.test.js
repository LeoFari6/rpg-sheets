import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, evaluate, compile, interpolate, formatValue, FormulaError } from '../js/formula.js';
import { Engine, validateSystem, hasWeight, normalizeFeature, resetFeatureUses, counterMax, applyRest, hasDawn } from '../js/engine.js';
import { BUILTIN_SYSTEMS } from '../js/systems.js';
import { parseCSV, spellsFromCSV, searchSpells, spellsToCSV, mergeSpells } from '../js/spells.js';
import { imageIdsIn, IMG_LINE, unusedFiles } from '../js/images.js';

const calc = (src, vars = {}) => evaluate(compile(src), { resolve: (n) => {
  if (!(n in vars)) throw new FormulaError(`Campo @${n} inesistente`);
  return vars[n];
} });

test('aritmetica e precedenza', () => {
  assert.equal(calc('1 + 2 * 3'), 7);
  assert.equal(calc('(1 + 2) * 3'), 9);
  assert.equal(calc('2 ^ 3 ^ 2'), 512);
  assert.equal(calc('-2 ^ 2'), -4);
  assert.equal(calc('10 / 4'), 2.5);
  assert.equal(calc('7 % 3'), 1);
  assert.equal(calc('5 / 0'), 0);
  assert.equal(calc(''), 0);
});

test('funzioni', () => {
  assert.equal(calc('floor((15 - 10) / 2)'), 2);
  assert.equal(calc('floor((8 - 10) / 2)'), -1);
  assert.equal(calc('max(1, 5, 3)'), 5);
  assert.equal(calc('clamp(12, 0, 10)'), 10);
  assert.equal(calc('if(1 > 2, 10, 20)'), 20);
  assert.equal(calc('sum(@a)', { a: [1, 2, 3] }), 6);
  assert.equal(calc('count(@a)', { a: ['x', '', 'y'] }), 2);
  assert.equal(calc('concat(" · ", @c, 2.5)', { c: 'Mago' }), ' · Mago2,5');
});

test('stringhe e confronti', () => {
  assert.equal(calc('@cls == "Mago"', { cls: 'mago' }), 1);
  assert.equal(calc('if(@x <= 64, "-2", "0")', { x: 50 }), '-2');
  assert.equal(calc('!0 && (1 || 0)'), 1);
});

test('errori leggibili', () => {
  assert.throws(() => parse('1 +'), /incompleta/);
  assert.throws(() => parse('forza + 1'), /iniziano con @/);
  assert.throws(() => parse('foo(1)'), /Funzione sconosciuta/);
  assert.throws(() => parse('(1 + 2'), /Manca "\)"/);
  assert.throws(() => parse('1d20'), /Simbolo inatteso|Nome sconosciuto/);
});

test('interpolazione e formattazione', () => {
  assert.equal(interpolate('½ {floor(@v/2)} · ⅕ {floor(@v/5)}', (n) => ({ v: 55 })[n]), '½ 27 · ⅕ 11');
  assert.equal(formatValue(3, true), '+3');
  assert.equal(formatValue(-1, true), '−1');
  assert.equal(formatValue(2.5), '2,5');
});

const mini = {
  name: 'Test',
  sections: [{ title: 'S', fields: [
    { key: 'forza', type: 'stat', default: 14, mod: 'floor((@this - 10) / 2)' },
    { key: 'livello', type: 'number', default: 5 },
    { key: 'comp', type: 'computed', formula: '2 + floor((@livello - 1) / 4)' },
    { key: 'atletica', type: 'skill', formula: '@forza_mod + @this * @comp', levels: 2 },
    { key: 'pf', type: 'resource', max: '@livello * 8' },
    { key: 'inv', type: 'list', columns: [
      { key: 'nome', type: 'text' }, { key: 'qta', type: 'number' }, { key: 'peso', type: 'number' },
      { key: 'tot', type: 'computed', formula: '@row.qta * @row.peso' },
    ] },
    { key: 'carico', type: 'computed', formula: 'sum(@inv.tot)' },
  ] }],
};

test('engine: valori derivati', () => {
  const e = new Engine(mini, { atletica: 1, inv: [{ nome: 'Corda', qta: 2, peso: 5 }, { nome: 'Torcia', qta: 3, peso: 1 }] });
  assert.equal(e.resolve('forza'), 14);
  assert.equal(e.resolve('forza_mod'), 2);
  assert.equal(e.resolve('comp'), 3);
  assert.equal(e.resolve('atletica'), 5);
  assert.equal(e.resolve('atletica_level'), 1);
  assert.equal(e.resolve('pf'), 40);
  assert.equal(e.resolve('pf_max'), 40);
  assert.equal(e.resolve('inv'), 2);
  assert.equal(e.resolve('carico'), 13);
});

test('engine: riferimenti circolari e inesistenti', () => {
  const sys = { name: 'C', sections: [{ title: 'S', fields: [
    { key: 'a', type: 'computed', formula: '@b + 1' },
    { key: 'b', type: 'computed', formula: '@a + 1' },
  ] }] };
  const e = new Engine(sys, {});
  assert.throws(() => e.resolve('a'), /circolare/);
  assert.throws(() => e.resolve('zzz'), /inesistente/);
  assert.ok(validateSystem(sys).some((p) => p.includes('circolare')));
});

test('validazione: chiavi duplicate e formule errate', () => {
  const sys = { name: 'V', sections: [{ title: 'S', fields: [
    { key: 'x', type: 'number' }, { key: 'x', type: 'text' }, { key: '1y', type: 'computed', formula: '1 +' },
  ] }] };
  const p = validateSystem(sys);
  assert.ok(p.some((m) => m.includes('duplicata')));
  assert.ok(p.some((m) => m.includes('non valida')));
  assert.ok(p.some((m) => m.includes('incompleta')));
});

test('i modelli inclusi sono validi', () => {
  for (const sys of BUILTIN_SYSTEMS) {
    assert.deepEqual(validateSystem(sys), [], `Problemi nel modello ${sys.name}`);
  }
});

test('D&D 5e: calcoli di esempio', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const e = new Engine(dnd, { des: 16, sag: 12, livello: 5, percezione: 1, car_inc: 'Saggezza' });
  assert.equal(e.resolve('des_mod'), 3);
  assert.equal(e.resolve('comp'), 3);
  assert.equal(e.resolve('percezione'), 4);
  assert.equal(e.resolve('perc_passiva'), 14);
  // maestria: la percezione passiva segue il livello di competenza
  assert.equal(new Engine(dnd, { des: 16, sag: 12, livello: 5, percezione: 2 }).resolve('perc_passiva'), 17);
  assert.equal(e.resolve('cd_inc'), 12);
});

test('D&D 5e: multiclasse', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const base = { livello: 3, livello_2: 2, int: 16, car: 14, car_inc: 'Intelligenza', car_inc_2: 'Carisma' };
  const single = new Engine(dnd, base);
  assert.equal(single.resolve('livello_tot'), 3);
  assert.equal(single.resolve('comp'), 2);
  assert.equal(single.visible('@multiclasse'), false);
  const multi = new Engine(dnd, { ...base, multiclasse: true });
  assert.equal(multi.resolve('livello_tot'), 5);
  assert.equal(multi.resolve('comp'), 3);
  assert.equal(multi.visible('@multiclasse'), true);
  assert.equal(multi.resolve('cd_inc'), 14);
  assert.equal(multi.resolve('cd_inc_2'), 13);
  // le due classi hanno slot distinti
  assert.ok(multi.fields.has('slot_1') && multi.fields.has('slot2_1'));
  assert.equal(interpolate('Incantesimi{concat(" · ", @classe_2)}', multi.resolver()), 'Incantesimi · ');
});

test('peso: campi marcati e nessun tiro nei modelli inclusi', () => {
  for (const sys of BUILTIN_SYSTEMS) {
    if (sys.id === 'dnd5e') assert.ok(hasWeight(sys), sys.name); // Cyberpunk RED non usa il peso
    const json = JSON.stringify(sys);
    assert.ok(!/"(roll|rowRoll|targetMode)"|"dice"/.test(json), `tiri rimasti in ${sys.name}`);
  }
});

test('validazione: condizioni di visibilità', () => {
  const sys = { name: 'S', sections: [{ title: 'A', showIf: '@nope', fields: [{ key: 'x', type: 'number', showIf: '@x >' }] }] };
  const p = validateSystem(sys);
  assert.ok(p.some((m) => m.includes('incompleta')));
});

test('privilegi: conversione dal vecchio formato e riposi', () => {
  const old = normalizeFeature({ nome: 'Ispirazione bardica', note: 'd6', usi: '3/riposo lungo' });
  assert.equal(old.testo, 'd6');
  assert.equal(old.usi, 3);
  assert.equal(old.ricarica, 'Riposo lungo');
  const free = normalizeFeature({ nome: 'X', usi: 'a volontà' });
  assert.equal(free.usi, 0);
  assert.match(free.testo, /a volontà/);
  assert.equal(normalizeFeature({ usi: 2, usati: 9 }).usati, 2);
  // contatore senza massimo: niente usi, solo un numero da 0 in su
  const tally = normalizeFeature({ nome: 'Y', conta: '7', usi: 3, ricarica: 'Riposo lungo' });
  assert.equal(tally.conta, 7);
  assert.equal(tally.usi, 0);
  assert.equal(tally.ricarica, '');
  assert.equal(normalizeFeature({ conta: -4 }).conta, 0);
  assert.equal('conta' in normalizeFeature({ usi: 2 }), false);

  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const values = { privilegi_classe: [
    { nome: 'Wild Magic', usi: 0, figli: [{ nome: 'Maree del Caos', usi: 1, usati: 1, ricarica: 'Riposo lungo' }] },
    { nome: 'Recupero', usi: 1, usati: 1, ricarica: 'Riposo breve' },
  ] };
  assert.deepEqual(Object.keys(resetFeatureUses(dnd, values, ['Riposo breve'])), ['privilegi_classe']);
  const long = resetFeatureUses(dnd, values, ['Riposo breve', 'Riposo lungo']).privilegi_classe;
  assert.equal(long[0].figli[0].usati, 0);
  assert.equal(long[1].usati, 0);
  assert.equal(new Engine(dnd, values).resolve('privilegi_classe'), 2);
});

test('validazione: formule nei titoli delle sezioni', () => {
  const sys = { name: 'T', sections: [{ title: 'A {concat(@x}', fields: [{ key: 'x', type: 'text' }] }] };
  assert.ok(validateSystem(sys).some((m) => m.includes('titolo')));
});

test('privilegi: contatori con massimo a formula e riposi', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const feat = { nome: 'Sorgente di Magia', contatori: [
    { nome: 'Punti Stregoneria', max: '@livello', usati: 3, ricarica: 'Riposo lungo', nota: 'Max 4' },
    { nome: 'Aggiuntivi', max: '2', usati: 1, ricarica: '' },
    { nome: 'Rotto', max: '@nope' },
  ], figli: [{ nome: 'Metamagia', testo: '- **Raddoppiato**' }] };
  const n = normalizeFeature(feat);
  assert.equal(n.contatori.length, 3);
  assert.equal(n.figli[0].aperto, true);
  const e = new Engine(dnd, { livello: 4, privilegi_classe: [feat] });
  assert.deepEqual(counterMax(e, n.contatori[0]), { ok: true, value: 4 });
  assert.equal(counterMax(e, n.contatori[1]).value, 2);
  assert.equal(counterMax(e, n.contatori[2]).ok, false);
  const after = resetFeatureUses(dnd, { privilegi_classe: [feat] }, ['Riposo breve', 'Riposo lungo']).privilegi_classe[0];
  assert.equal(after.contatori[0].usati, 0);
  assert.equal(after.contatori[1].usati, 1); // senza ricarica resta com'è
});

test('privilegi: contatore senza massimo, solo un numero', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const feat = { nome: 'X', contatori: [{ nome: 'Punti', conta: 7, ricarica: 'Alba' }, { nome: 'Vecchio', max: '' }, { nome: 'Con massimo', max: '3', conta: 9 }] };
  const c = normalizeFeature(feat).contatori;
  assert.equal(c[0].conta, 7);
  assert.equal(c[0].ricarica, '');
  assert.equal(c[1].conta, 0);
  assert.equal('conta' in c[2], false);
  assert.deepEqual(resetFeatureUses(dnd, { privilegi_classe: [feat] }, ['Riposo lungo', 'Alba']), {}); // i riposi non lo toccano
  assert.equal(hasDawn(dnd, { privilegi_classe: [feat] }, {}), false);
});

test('privilegi: ordine delle parti', async () => {
  const { partsOf, shownParts, FEAT_PARTS } = await import('../js/engine.js');
  const order = ['testo', 'figli', 'usi', 'contatori'];
  assert.deepEqual(normalizeFeature({ nome: 'X', ordine: order }).ordine, order);
  assert.deepEqual(normalizeFeature({ nome: 'X', figli: [{ nome: 'Y', ordine: order }] }).figli[0].ordine, order);
  for (const bad of [undefined, FEAT_PARTS, ['nope'], 'x']) {
    assert.equal('ordine' in normalizeFeature({ nome: 'X', ordine: bad }), false);
    assert.deepEqual(partsOf({ ordine: bad }), FEAT_PARTS);
  }
  assert.deepEqual(partsOf({ ordine: ['testo', 'usi', 'contatori'] }), ['testo', 'usi', 'contatori', 'figli']); // salvato prima dei sotto-privilegi
  const it = normalizeFeature({ nome: 'X', testo: 'a', conta: 0, ordine: ['contatori', 'usi'] });
  assert.deepEqual(shownParts(it), ['usi', 'testo']); // senza contatori gli usi sono i primi
});

test('D&D 5e: caratteristica da incantatore automatica dalla classe', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const base = { int: 16, sag: 14, car: 18 };
  assert.equal(new Engine(dnd, { ...base, classe: 'Warlock' }).resolve('mod_inc'), 4);
  assert.equal(new Engine(dnd, { ...base, classe: 'chierico' }).resolve('mod_inc'), 2); // maiuscole indifferenti
  assert.equal(new Engine(dnd, { ...base, classe: 'Mago' }).resolve('mod_inc'), 3);
  assert.equal(new Engine(dnd, { ...base, classe: 'Lama Cinerea' }).resolve('mod_inc'), 3); // homebrew: Intelligenza
  assert.equal(new Engine(dnd, { ...base, classe: 'Mago', car_inc: 'Carisma' }).resolve('mod_inc'), 4); // scelta a mano
  assert.equal(new Engine(dnd, { ...base, multiclasse: true, classe: 'Mago', classe_2: 'Warlock' }).resolve('mod_inc_2'), 4);
});

test('D&D 5e: riposi con regole di classe', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const values = {
    classe: 'Stregone', multiclasse: true, classe_2: 'Warlock',
    slot_1: 2, slot2_1: 1, slot2_2: 1, pf: 3, pf_temp: 5, morte_ko: 1,
    privilegi_classe: [{ nome: 'Fonte', usi: 1, usati: 1, ricarica: 'Riposo breve' }],
  };
  const short = applyRest(dnd, values, 'breve');
  assert.deepEqual(Object.keys(short.changes).sort(), ['privilegi_classe', 'slot2_1', 'slot2_2']);
  assert.ok(short.labels.includes('slot del Warlock'));
  assert.equal('slot_1' in short.changes, false); // gli slot dello Stregone restano spesi

  const long = applyRest(dnd, values, 'lungo');
  for (const k of ['pf', 'pf_temp', 'morte_ko', 'slot_1', 'slot2_1']) assert.ok(k in long.changes, k);
  assert.equal(long.changes.pf, undefined); // undefined = PF al massimo

  // senza Warlock il riposo breve non tocca gli slot
  const noWarlock = applyRest(dnd, { classe: 'Mago', slot_1: 2 }, 'breve');
  assert.deepEqual(noWarlock.changes, {});
});

test('D&D 5e: slot e livelli di incantesimo in base a classe e livello', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const slots = (v, sfx = '') => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => new Engine(dnd, v).resolve(`slot${sfx}_${k}_max`));
  const get = (v, key) => new Engine(dnd, v).resolve(key);

  // incantatore completo
  assert.deepEqual(slots({ classe: 'Mago', livello: 5 }), [4, 3, 2, 0, 0, 0, 0, 0, 0]);
  assert.equal(get({ classe: 'Mago', livello: 5 }, 'liv_max_inc'), 3);
  assert.deepEqual(slots({ classe: 'Chierico', livello: 20 }), [4, 3, 3, 3, 3, 2, 2, 1, 1]);
  // mezzo incantatore: niente slot al 1° livello
  assert.deepEqual(slots({ classe: 'Paladino', livello: 1 }), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(slots({ classe: 'Paladino', livello: 5 }), [4, 2, 0, 0, 0, 0, 0, 0, 0]);
  // artefice: dal 1° livello, con trucchetti
  assert.deepEqual(slots({ classe: 'Artefice', livello: 1 }), [2, 0, 0, 0, 0, 0, 0, 0, 0]);
  // terzo di incantatore (Cavaliere mistico): dal 3° livello
  assert.equal(get({ classe: 'Guerriero', livello: 2 }, 'liv_max_inc'), 0);
  assert.deepEqual(slots({ classe: 'Guerriero', livello: 7 }), [4, 2, 0, 0, 0, 0, 0, 0, 0]);
  // warlock: slot del patto tutti dello stesso livello, arcanum dall'11°
  assert.deepEqual(slots({ classe: 'Warlock', livello: 5 }), [0, 0, 2, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(slots({ classe: 'Warlock', livello: 11 }), [0, 0, 0, 0, 3, 0, 0, 0, 0]);
  assert.equal(get({ classe: 'Warlock', livello: 11 }, 'liv_max_inc'), 6);
  // classi senza incantesimi: nessuno slot (restano solo i trucchetti)
  assert.equal(get({ classe: 'Barbaro', livello: 10 }, 'tipo_inc'), 'nessuno');
  assert.deepEqual(slots({ classe: 'Monaco', livello: 10 }), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  // i trucchetti non hanno condizioni: si vedono sempre
  const groups = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e').sections.flatMap((s) => s.fields).filter((f) => f.groupBy).flatMap((f) => f.groups);
  assert.ok(groups.filter((g) => g.value === 0).every((g) => !g.showIf));
  // homebrew o vuota: tutto visibile come prima
  assert.deepEqual(slots({ classe: 'Lama Cinerea', livello: 3 }), [4, 3, 3, 3, 3, 2, 2, 1, 1]);
  assert.equal(get({}, 'liv_max_inc'), 9);
  // seconda classe con il suo livello
  assert.deepEqual(slots({ multiclasse: true, classe: 'Stregone', livello: 4, classe_2: 'Warlock', livello_2: 2 }, '2'), [2, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test('D&D 5e: dadi vita per classe e recupero col riposo lungo', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const get = (v, key) => new Engine(dnd, v).resolve(key);
  assert.equal(get({ classe: 'Barbaro' }, 'tipo_dv'), 'd12');
  assert.equal(get({ classe: 'paladino' }, 'tipo_dv'), 'd10');
  assert.equal(get({ classe: 'Warlock' }, 'tipo_dv'), 'd8');
  assert.equal(get({ classe: 'Mago' }, 'tipo_dv'), 'd6');
  assert.equal(get({ classe: 'Lama Cinerea' }, 'tipo_dv'), 'd8'); // homebrew: valore scelto (predefinito d8)
  assert.equal(get({ classe: 'Lama Cinerea', dado_hb: 'd10' }, 'tipo_dv'), 'd10');
  assert.equal(get({ multiclasse: true, classe: 'Stregone', classe_2: 'Guerriero' }, 'tipo_dv_2'), 'd10');
  // totale = livello della classe
  assert.equal(get({ classe: 'Stregone', livello: 7 }, 'dv_max'), 7);
  assert.equal(get({ classe: 'Stregone', livello: 7 }, 'dv'), 7);

  // riposo lungo: tutti i dadi vita di ogni classe tornano pieni (undefined = pieno)
  const values = { classe: 'Stregone', livello: 7, dv: 1, multiclasse: true, classe_2: 'Warlock', livello_2: 1, dv_2: 0 };
  const { changes, labels } = applyRest(dnd, values, 'lungo');
  assert.ok('dv' in changes && changes.dv === undefined);
  assert.ok('dv_2' in changes && changes.dv_2 === undefined);
  assert.equal(new Engine(dnd, { ...values, ...changes, dv: undefined, dv_2: undefined }).resolve('dv'), 7);
  assert.ok(labels.includes('dadi vita'));
  assert.equal('dv' in applyRest(dnd, { classe: 'Mago', livello: 4 }, 'lungo').changes, false); // già pieni
  assert.equal('dv' in applyRest(dnd, { classe: 'Mago', livello: 4, dv: 1 }, 'breve').changes, false);
});

test('elenco incantesimi: lettura del CSV', () => {
  assert.deepEqual(parseCSV('\uFEFFa,b\n"x, y","riga 1\nriga 2"\n"con ""virgolette""",z\n'), [
    ['a', 'b'], ['x, y', 'riga 1\nriga 2'], ['con "virgolette"', 'z'],
  ]);
  const csv = 'name,classes,level,school,cast_time,range,duration,verbal,somatic,material,material_cost,description\n'
    + 'Fireball,"Sorcerer, Wizard",3,Evocation,1 Action,150 Feet,Instantaneous,1,1,1,bat guano,"A bright streak, then boom."\n'
    + 'Cure Wounds,"Bard, Cleric",1,Evocation,1 Action,Touch,Instantaneous,1,1,0,,Heal.\n'
    + 'Light,"Wizard",0,Evocation,1 Action,Touch,1 hour,1,0,1,,Glow.\n';
  const list = spellsFromCSV(csv);
  assert.equal(list.length, 3);
  assert.deepEqual({ ...list[0], description: undefined }, {
    name: 'Fireball', level: 3, school: 'Invocazione', castTime: '1 Action', range: '150 Feet', duration: 'Instantaneous',
    components: 'V, S, M (bat guano)', description: undefined, classes: ['sorcerer', 'wizard'],
  });
  assert.equal(list[2].components, 'V, M');
  // colonne in italiano e separatore ";"
  const it = spellsFromCSV('nome;livello;scuola;componenti\nPalla di fuoco;3;Invocazione;V, S, M');
  assert.deepEqual([it[0].name, it[0].level, it[0].school, it[0].components], ['Palla di fuoco', 3, 'Invocazione', 'V, S, M']);
  assert.throws(() => spellsFromCSV('titolo,livello\nx,1'), /colonna con il nome/);

  // ricerca: prima chi inizia con il testo, poi le classi del personaggio
  assert.deepEqual(searchSpells(list, 'cu').map((x) => x.name), ['Cure Wounds']);
  assert.deepEqual(searchSpells(list, 'i', ['Mago']), []); // almeno 2 lettere
  assert.deepEqual(searchSpells([...list, { name: 'Light Burst', classes: ['cleric'] }], 'li', ['Chierico']).map((x) => x.name), ['Light Burst', 'Light']);
});

test('elenco incantesimi: esportazione, unione e classi in italiano', () => {
  const mine = [
    { name: 'Palla di fuoco', level: 3, school: 'Invocazione', castTime: '1 azione', range: '45 m', duration: 'Istantanea', components: 'V, S, M (guano, zolfo)', description: 'Una scia luminosa,\npoi "bum".', classes: ['mago', 'stregone'] },
  ];
  // esporta e reimporta senza perdere niente (virgole, a capo, virgolette)
  assert.deepEqual(spellsFromCSV(spellsToCSV(mine)), mine);
  // "aggiungi solo i nuovi": la mia versione tradotta resta, arriva solo ciò che manca
  const incoming = [{ name: 'palla di fuoco', level: 3 }, { name: 'Dardo incantato', level: 1 }];
  const r = mergeSpells(mine, incoming);
  assert.equal(r.added, 1);
  assert.deepEqual(r.list.map((x) => x.name), ['Palla di fuoco', 'Dardo incantato']);
  assert.equal(r.list[0].range, '45 m');
  // classi scritte in italiano nell'elenco: il Mago le trova per prime
  const list = [{ name: 'Fuoco amico', classes: ['chierico'] }, { name: 'Fuoco fatuo', classes: ['mago'] }];
  assert.deepEqual(searchSpells(list, 'fuoco', ['Mago']).map((x) => x.name), ['Fuoco fatuo', 'Fuoco amico']);
});

test('valori inseriti a mano al posto del calcolo', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const base = { des: 14, sag: 12, livello: 1, percezione: 1 };
  assert.equal(new Engine(dnd, base).resolve('iniziativa'), 2);
  // iniziativa a mano (es. talento Allerta)
  assert.equal(new Engine(dnd, { ...base, _manuale: { iniziativa: 7 } }).resolve('iniziativa'), 7);
  // abilità a mano: la percezione passiva la segue
  const e = new Engine(dnd, { ...base, _manuale: { percezione: 6 } });
  assert.equal(e.resolve('percezione'), 6);
  assert.equal(e.resolve('perc_passiva'), 16);
  // modificatore a mano: lo usano abilità e tiri salvezza
  const m = new Engine(dnd, { ...base, _manuale: { des_mod: 5 } });
  assert.equal(m.resolve('des_mod'), 5);
  assert.equal(m.resolve('acrobazia'), 5);
  assert.equal(m.manual('des_mod'), 5);
  assert.equal(m.manual('iniziativa'), undefined);
});

test('immagini nei testi: riconoscimento delle righe e raccolta degli ID', () => {
  assert.deepEqual(IMG_LINE.exec('![Tabella dei bottini](img:i1abc)').slice(1, 3), ['Tabella dei bottini', 'i1abc']);
  assert.equal(IMG_LINE.test('testo ![x](img:i1) altro'), false); // solo su una riga a sé
  const values = {
    note: 'Prima\n![](img:iA)\nDopo',
    diario: [{ nome: 'S1', testo: '![mappa](img:iB)' }],
    privilegi_classe: [{ figli: [{ testo: 'vedi ![](img:iA)' }] }],
    altro: 42,
  };
  assert.deepEqual([...imageIdsIn(values)].sort(), ['iA', 'iB']);
});

test('schede di appunti: modello D&D e conteggio', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const f = dnd.sections.find((s) => s.id === 'appunti').fields[0];
  assert.equal(f.type, 'features');
  assert.equal(f.variant, 'notebook');
  assert.equal(f.legacyKey, 'note');
  assert.equal(dnd.sections.find((s) => s.id === 'diario').fields[0].variant, 'journal');
  const e = new Engine(dnd, { schede_note: [{ nome: 'PNG', testo: '' }, { nome: 'Luoghi', testo: '' }] });
  assert.equal(e.resolve('schede_note'), 2);
});

test('immagini nei testi: grandezza scritta nella riga', async () => {
  const { setImageSize } = await import('../js/images.js');
  const t = 'prima\n![Tabella](img:abc)\n![](img:xyz 40%)';
  assert.equal(IMG_LINE.exec('![Tabella](img:abc 50%)')[3], '50');
  assert.equal(IMG_LINE.exec('![Tabella](img:abc)')[3], undefined);
  assert.equal(setImageSize(t, 'abc', 50), 'prima\n![Tabella](img:abc 50%)\n![](img:xyz 40%)');
  assert.equal(setImageSize(t, 'xyz', null), 'prima\n![Tabella](img:abc)\n![](img:xyz)');
  assert.equal(setImageSize(t, 'abc', 3), 'prima\n![Tabella](img:abc 15%)\n![](img:xyz 40%)');
  assert.deepEqual([...imageIdsIn({ a: t })], ['abc', 'xyz']);
});

test('tabelle nei testi: lettura, scrittura e sostituzione', async () => {
  const { parseTable, tableToText, replaceTable } = await import('../js/tables.js');
  const t = parseTable(['| FOR | DES |', '|---|---|', '| 6 (-2) | 15 (+2) |', '| a \\| b |']);
  assert.equal(t.header, true);
  assert.deepEqual(t.rows, [['FOR', 'DES'], ['6 (-2)', '15 (+2)'], ['a | b', '']]);
  assert.equal(tableToText(t), '| FOR | DES |\n| --- | --- |\n| 6 (-2) | 15 (+2) |\n| a \\| b |  |');
  assert.equal(parseTable(['| x | y |']).header, false);
  const text = 'prima\n| a |\n| b |\nmezzo\n| c |\ndopo';
  assert.equal(replaceTable(text, 1, '| z |'), 'prima\n| a |\n| b |\nmezzo\n| z |\ndopo');
  assert.equal(replaceTable(text, 0, ''), 'prima\nmezzo\n| c |\ndopo');
  const { MAX_TABLE_ROWS, MAX_TABLE_COLS } = await import('../js/tables.js');
  const big = parseTable(Array.from({ length: 50 }, () => `|${' x |'.repeat(25)}`));
  assert.equal(big.rows.length, MAX_TABLE_ROWS);
  assert.equal(big.rows[0].length, MAX_TABLE_COLS);
});

test('punti ferita temporanei nel contatore e azzerati dal riposo lungo', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const fields = dnd.sections.flatMap((s) => s.fields);
  assert.equal(fields.find((f) => f.key === 'pf').temp, 'pf_temp');
  assert.equal(fields.find((f) => f.key === 'pf_temp').hidden, true);
  const r = applyRest(dnd, { pf_max: 20, pf: 5, pf_temp: 7 }, 'lungo');
  assert.ok('pf_temp' in r.changes && r.changes.pf_temp === undefined); // undefined = torna a 0
  assert.ok('pf' in r.changes);
});

test('dadi vita: un riquadro per tutte le classi, dado scelto per le homebrew', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const fields = dnd.sections.flatMap((s) => s.fields);
  const hd = fields.find((f) => f.type === 'hitdice');
  assert.equal(hd.rows.length, 4); // fino a 4 classi
  const e = new Engine(dnd, { classe: 'Barbaro', multiclasse: true, classe_2: 'Cacciatore', dado_hb_2: 'd10' });
  assert.equal(e.resolve('tipo_dv'), 'd12');
  assert.equal(e.resolve('tipo_dv_2'), 'd10');
  assert.equal(e.visible(hd.rows[1].showIf), true);
  assert.equal(e.visible(hd.rows[2].showIf), false); // la 3ª classe solo con "Numero di classi" ≥ 3
  assert.equal(new Engine(dnd, { multiclasse: true, n_classi: '3' }).visible(hd.rows[2].showIf), true);
  assert.ok(fields.filter((f) => /^(dv|dado_hb)/.test(f.key)).every((f) => f.hidden));
  // dado cambiato a mano anche per una classe nota: vale finché la classe resta quella
  const get = (v, k) => new Engine(dnd, v).resolve(k);
  assert.equal(get({ classe: 'Mago', dado_hb: 'd10', dado_hb_cls: 'Mago' }, 'tipo_dv'), 'd10');
  assert.equal(get({ classe: 'Barbaro', dado_hb: 'd10', dado_hb_cls: 'Mago' }, 'tipo_dv'), 'd12'); // classe cambiata
  assert.equal(new Engine(dnd, { classe: 'Mago', dado_hb: 'd10', dado_hb_cls: 'Mago' }).visible(hd.rows[0].changed), true);
  assert.equal(new Engine(dnd, { classe: 'Mago' }).visible(hd.rows[0].changed), false);
  // scelta uguale al dado della classe: non conta come modifica
  assert.equal(new Engine(dnd, { classe: 'Mago', dado_hb: 'd6', dado_hb_cls: 'Mago' }).visible(hd.rows[0].changed), false);
  // massimo scritto a mano (vuoto = livello della classe)
  assert.equal(get({ classe: 'Mago', livello: 5 }, 'dv'), 5);
  assert.equal(get({ classe: 'Mago', livello: 5, dv_tot: 7 }, 'dv'), 7);
  assert.equal(get({ multiclasse: true, classe_2: 'Ladro', livello_2: 2, dv_tot_2: 3 }, 'dv_2'), 3);
});

test('lingua inglese: ogni testo dell\'interfaccia ha la traduzione', async () => {
  const fs = await import('node:fs');
  const { EN } = await import('../js/i18n-en.js');
  const dir = new URL('../js/', import.meta.url);
  const files = [...fs.readdirSync(dir).map((f) => f), ...fs.readdirSync(new URL('views/', dir)).map((f) => `views/${f}`)]
    .filter((f) => f.endsWith('.js') && !f.startsWith('i18n'));
  const missing = [];
  for (const f of files) {
    const src = fs.readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/\b(?:t|tr)\(\s*'((?:[^'\\]|\\.)*)'/g)) {
      const key = m[1].replace(/\\'/g, "'").replace(/\\"/g, '"');
      if (!(key in EN)) missing.push(`${f}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
  // i segnaposto {nome} restano uguali nella traduzione
  for (const [it, en] of Object.entries(EN)) {
    if (it.includes('{graffe}')) continue; // spiega la sintassi: qui {…} è testo, non un segnaposto
    const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join(',');
    assert.equal(ph(en), ph(it), `segnaposto diversi in: ${it}`);
  }
  // le etichette visibili delle schede incluse sono tradotte
  const { BUILTIN_SYSTEMS } = await import('../js/systems.js');
  for (const s of BUILTIN_SYSTEMS) {
    for (const sec of s.sections) {
      if (sec.title && !/\{/.test(sec.title)) assert.ok(sec.title in EN, `titolo: ${sec.title}`);
      for (const f of sec.fields || []) if (!f.hidden && f.label && !/\{/.test(f.label)) assert.ok(f.label in EN, `etichetta: ${f.label}`);
    }
  }
});

test('lingua: i valori salvati restano in italiano', async () => {
  const { t, tValues, toStored } = await import('../js/i18n.js');
  // nei test (fuori dal browser) la lingua è l'italiano: nessuna traduzione
  assert.equal(t('Aggiungi riga'), 'Aggiungi riga');
  assert.equal(t('{n} incantesimi', { n: 3 }), '3 incantesimi');
  assert.equal(tValues('Privilegi di classe · Mago'), 'Privilegi di classe · Mago');
  assert.equal(toStored('Mago'), 'Mago');
});

test('slot incantesimo: numero cambiato a mano', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const sec = dnd.sections.find((s) => s.id === 'slot_inc'); // sezione degli slot, in cima alla tab Incantesimi
  assert.ok(sec.editMax);
  const max = (v, k) => new Engine(dnd, v).resolve(`${k}_max`);
  assert.equal(max({ classe: 'Mago', livello: 1 }, 'slot_1'), 2);
  assert.equal(max({ classe: 'Mago', livello: 1, _manuale: { slot_1_max: 3 } }, 'slot_1'), 3);
  assert.equal(max({ classe: 'Mago', livello: 1, _manuale: { slot_1_max: 30 } }, 'slot_1'), 9); // tetto di 9 per livello
  // un livello non ancora sbloccato diventa visibile se gli dai degli slot
  const e = new Engine(dnd, { classe: 'Mago', livello: 1, _manuale: { slot_2_max: 1 } });
  const f2 = sec.fields.find((f) => f.key === 'slot_2');
  assert.equal(e.visible(f2.showIf), true);
  assert.equal(new Engine(dnd, { classe: 'Mago', livello: 1 }).visible(f2.showIf), false);
});

test('slot incantesimo uniti nel multiclasse (il Warlock resta a parte)', () => {
  for (const id of ['dnd5e', 'dnd2024']) {
    const dnd = BUILTIN_SYSTEMS.find((s) => s.id === id);
    const slots = (v, p) => [1, 2, 3, 4, 5].map((k) => new Engine(dnd, { multiclasse: true, ...v }).resolve(`${p}_${k}_max`)).join('');
    const mc = { classe: 'Mago', livello: 5, classe_2: 'Chierico', livello_2: 3 };
    assert.equal(slots(mc, 'slot'), '43320'); // livello da incantatore 8
    assert.equal(slots(mc, 'slot2'), '00000');
    assert.equal(slots({ ...mc, slot_separati: true }, 'slot2'), '42000'); // slot separati: ognuno i suoi
    const wl = { classe: 'Mago', livello: 5, classe_2: 'Warlock', livello_2: 3 };
    assert.equal(slots(wl, 'slot'), '43200');
    assert.equal(slots(wl, 'slot2'), '02000'); // magia del patto
    // Paladino a metà: per difetto nel 2014, per eccesso nel 2024
    assert.equal(slots({ classe: 'Paladino', livello: 3, classe_2: 'Stregone', livello_2: 3 }, 'slot'), id === 'dnd5e' ? '43000' : '43200');
  }
});

test('multiclasse fino a 4 classi: livello, slot uniti e Warlock a parte', () => {
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const get = (v, k) => new Engine(dnd, { multiclasse: true, ...v }).resolve(k);
  const slots = (v, p) => [1, 2, 3, 4, 5].map((k) => get(v, `${p}_${k}_max`)).join('');
  const four = { n_classi: '4', classe: 'Mago', livello: 5, classe_2: 'Chierico', livello_2: 3, classe_3: 'Warlock', livello_3: 3, classe_4: 'Paladino', livello_4: 4 };
  assert.equal(get(four, 'livello_tot'), 15);
  assert.equal(get(four, 'liv_inc_multi'), 10); // 5 + 3 + metà del Paladino (2); il Warlock non conta
  assert.equal(slots(four, 'slot'), '43332');
  assert.equal(slots(four, 'slot2'), '00000');
  assert.equal(slots(four, 'slot3'), '02000'); // magia del patto, a parte
  assert.equal(slots(four, 'slot4'), '00000');
  // con 2 classi la 3ª e la 4ª non contano, anche se compilate
  assert.equal(get({ ...four, n_classi: '2' }, 'livello_tot'), 8);
  assert.equal(slots({ ...four, n_classi: '2' }, 'slot'), '43320');
  // 1ª classe Warlock: gli slot uniti vanno nella prima classe che li condivide (la 2ª)
  const wl = { n_classi: '3', classe: 'Warlock', livello: 2, classe_2: 'Mago', livello_2: 3, classe_3: 'Chierico', livello_3: 2 };
  assert.equal(get(wl, 'slot_host'), 2);
  assert.equal(slots(wl, 'slot'), '20000'); // patto
  assert.equal(slots(wl, 'slot2'), '43200'); // livello da incantatore 5
  assert.equal(slots(wl, 'slot3'), '00000');
  // classe homebrew: niente sezione propria, usa gli slot uniti (senza aggiungere livelli)
  const hb = { classe: 'Mago', livello: 5, classe_2: 'Cacciatore di stelle', livello_2: 4 };
  assert.equal(get(hb, 'slot_uniti_on'), 1);
  assert.equal(slots(hb, 'slot'), '43200');
  assert.equal(slots(hb, 'slot2'), '00000');
  assert.equal(slots({ ...hb, slot_separati: true }, 'slot2'), '43333'); // separati: scheda libera, come prima
  // solo classi homebrew: gli slot uniti hanno tutti i livelli, nella 1ª
  const hb2 = { classe: 'Alchimista', livello: 3, classe_2: 'Cacciatore di stelle', livello_2: 2 };
  assert.equal(slots(hb2, 'slot'), '43333');
  assert.equal(slots(hb2, 'slot2'), '00000');
  // col Warlock resta a parte anche accanto a una homebrew
  const hbw = { classe: 'Alchimista', livello: 3, classe_2: 'Warlock', livello_2: 3 };
  assert.equal(get(hbw, 'slot_uniti_on'), 0);
  assert.equal(slots(hbw, 'slot2'), '02000');
});

test('Cyberpunk RED: punti ferita, abilità, umanità e armi', () => {
  const cpr = BUILTIN_SYSTEMS.find((s) => s.id === 'cyberpunk-red');
  assert.ok(cpr, 'scheda inclusa');
  assert.equal(BUILTIN_SYSTEMS.some((s) => s.id === 'generico'), false);
  const get = (v, k) => new Engine(cpr, v).resolve(k);
  const base = { cor: 6, vol: 7, rif: 8, int: 5, emp: 6, fort: 4 };
  assert.equal(get(base, 'pf_max'), 10 + 5 * 7); // 10 + 5 × ceil((6+7)/2)
  assert.equal(get(base, 'pf'), 45);
  assert.equal(get({ ...base, pf: 30 }, 'condizione'), 'Leggermente ferito');
  assert.equal(get({ ...base, pf: 22 }, 'condizione'), 'Gravemente ferito');
  assert.equal(get({ ...base, pf: 0 }, 'condizione'), 'Morente');
  assert.equal(get({ ...base, percezione: 4 }, 'percezione'), 9); // INT + livello
  assert.equal(get({ ...base, pistole: 6 }, 'pistole'), 14);
  assert.equal(get(base, 'umanita'), 60);
  assert.equal(get({ ...base, umanita: 47 }, 'emp_att'), 4);
  assert.equal(get({ ...base, ruolo: 'Solo' }, 'ruolo_abilita'), 'Consapevolezza in combattimento');
  const e = new Engine(cpr, { ...base, pistole: 6 });
  const armi = cpr.sections.flatMap((s) => s.fields).find((f) => f.key === 'armi');
  assert.equal(e.rowValue(armi, { arma: 'Pistola pesante', abilita: 'Pistole' }, 'tiro'), 14);
  assert.deepEqual(validateSystem(cpr), []);
});

test('sali di livello (D&D): livello, PF, competenza, slot e multiclasse', async () => {
  globalThis.document ??= { addEventListener() {} }; // ui.js aggancia un evento al caricamento
  const { planLevelUp } = await import('../js/levelup.js');
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  // Mago 4 → 5: +1 competenza, d6 (4) + COS +2 = +6 PF, sblocca gli incantesimi di 3° livello
  const p = planLevelUp(dnd, { classe: 'Mago', livello: 4, cos: 14, pf_max: 22, pf: 15 }, 1);
  assert.equal(p.changes.livello, 5);
  assert.equal(p.changes.pf_max, 28);
  assert.equal(p.changes.pf, 21);
  assert.equal(p.known, true);
  const labels = p.items.map((i) => i.label || i.note);
  assert.ok(labels.includes('Bonus competenza'));
  assert.ok(p.items.some((i) => i.note && /3°/.test(i.note)));
  // PF al massimo (non salvati): resta al massimo
  assert.equal('pf' in planLevelUp(dnd, { classe: 'Mago', livello: 1, pf_max: 8 }, 1).changes, false);
  // multiclasse: sale solo la seconda classe
  const m = planLevelUp(dnd, { classe: 'Guerriero', livello: 5, multiclasse: true, classe_2: 'Ladro', livello_2: 2, pf_max: 50 }, 2);
  assert.deepEqual(Object.keys(m.changes).sort(), ['_livelli', 'livello_2', 'pf_max']);
  assert.equal(m.changes.livello_2, 3);
  assert.equal(m.total, 8);
  // classe personalizzata: sale di livello ma senza riepilogo
  assert.equal(planLevelUp(dnd, { classe: 'Lama Cinerea', livello: 3 }, 1).known, false);
  // livello 20: fermo
  assert.equal(planLevelUp(dnd, { classe: 'Mago', livello: 20 }, 1).error, 'max');
});

test('scendi di livello e PF col tiro del dado (D&D)', async () => {
  globalThis.document ??= { addEventListener() {} };
  const { planLevelUp, planLevelDown, hpToRemove } = await import('../js/levelup.js');
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  // tiro: d10 = 3, COS +2 → +5 PF (non la media di 8)
  const v = { classe: 'Guerriero', livello: 3, cos: 14, pf_max: 30 };
  const up = planLevelUp(dnd, v, 1, 5);
  assert.equal(up.changes.pf_max, 35);
  assert.deepEqual(up.changes._livelli, [{ c: 1, pf: 5 }]);
  // scendendo si tolgono proprio quei 5 PF
  const after = { ...v, ...up.changes };
  assert.deepEqual(hpToRemove(dnd, after, 1), { hp: 5, known: true });
  const down = planLevelDown(dnd, after, 1);
  assert.equal(down.changes.livello, 3);
  assert.equal(down.changes.pf_max, 30);
  assert.equal(down.changes._livelli, undefined);
  // senza storico: la media (d10 → 6 + 2 = 8)
  assert.deepEqual(hpToRemove(dnd, v, 1), { hp: 8, known: false });
  // PF attuali non oltre il nuovo massimo; al livello 1 non si scende
  assert.equal(planLevelDown(dnd, { ...v, pf: 30 }, 1, 8).changes.pf, 22);
  assert.equal(planLevelDown(dnd, { classe: 'Mago', livello: 1 }, 1).error, 'min');
  // slot persi scendendo (Mago 5 → 4: niente più slot di 3° livello)
  const md = planLevelDown(dnd, { classe: 'Mago', livello: 5, pf_max: 28 }, 1);
  assert.ok(md.items.some((i) => /3°/.test(i.label) && i.to === 0));
});

test('riepilogo dei riposi: cosa si recupera, prima e dopo', async () => {
  globalThis.document ??= { addEventListener() {} };
  const { describeRest } = await import('../js/rest.js');
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const v = { classe: 'Mago', livello: 3, pf_max: 20, pf: 7, pf_temp: 4, dv: 1, slot_1: 3, slot_2: 1,
    privilegi_classe: [{ nome: 'Recupero arcano', usi: 1, usati: 1, ricarica: 'Riposo lungo' }] };
  const { changes } = applyRest(dnd, v, 'lungo');
  const items = describeRest(dnd, v, changes);
  const row = (re) => items.find((i) => re.test(i.label));
  assert.deepEqual([row(/^Punti ferita/).from, row(/^Punti ferita/).to], [7, 20]);
  assert.deepEqual([row(/temporanei/).from, row(/temporanei/).to], [4, 0]);
  assert.deepEqual([row(/^Dadi vita/).from, row(/^Dadi vita/).to], [1, 3]);
  assert.deepEqual([row(/^Slot di 1/).from, row(/^Slot di 1/).to], [1, 4]); // 4 slot, 3 usati → 1 disponibile
  assert.deepEqual([row(/Recupero arcano/).from, row(/Recupero arcano/).to], [0, 1]);
  // riposo breve di un Mago: niente da recuperare
  assert.deepEqual(describeRest(dnd, v, applyRest(dnd, v, 'breve').changes), []);
});

test('riposo breve: dadi vita spesi per recuperare PF', async () => {
  globalThis.document ??= { addEventListener() {} };
  const { hitDicePools, spendHitDice } = await import('../js/rest.js');
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const v = { classe: 'Guerriero', livello: 5, multiclasse: true, classe_2: 'Mago', livello_2: 2, cos: 14, pf_max: 50, pf: 20, dv: 3 };
  const info = hitDicePools(dnd, v);
  assert.deepEqual(info.pools.map((p) => [p.key, p.die, p.left]), [['dv', 10, 3], ['dv_2', 6, 2]]);
  assert.equal(info.con, 2);
  // 2 d10 (tiro 11) + 1 d6 (tiro 4): 11 + 4 + 3 × 2 = 21 PF
  const r = spendHitDice(dnd, v, [{ key: 'dv', n: 2, roll: 11 }, { key: 'dv_2', n: 1, roll: 4 }]);
  assert.equal(r.heal, 21);
  assert.deepEqual(r.changes, { dv: 1, dv_2: 1, pf: 41 });
  // non si supera il massimo (e allora i PF tornano "pieni")
  const full = spendHitDice(dnd, { ...v, pf: 45 }, [{ key: 'dv', n: 3, roll: 25 }]);
  assert.equal(full.heal, 5);
  assert.equal(full.changes.pf, undefined);
  // non si spendono più dadi di quelli rimasti
  assert.equal(spendHitDice(dnd, v, [{ key: 'dv', n: 9, roll: 30 }]).changes.dv, 0);
});

test('audio nelle note: sezione nelle schede e file inclusi nelle esportazioni', () => {
  for (const s of BUILTIN_SYSTEMS) {
    const f = s.sections.find((x) => x.id === 'audio')?.fields[0];
    assert.equal(f?.type, 'audio', s.name);
    assert.equal(s.sections.find((x) => x.id === 'audio').tab, 'Note');
  }
  // gli ID dei file audio si raccolgono come quelli delle immagini (per il backup)
  const ids = imageIdsIn({ audio: [{ audioId: 'a1x', nome: 'Taverna' }], note: '![](img:i2y)' });
  assert.deepEqual([...ids].sort(), ['a1x', 'i2y']);
  const dnd = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  assert.equal(new Engine(dnd, { audio: [{ audioId: 'a1' }, { audioId: 'a2' }] }).resolve('audio'), 2);
});

test('audio: taglio non distruttivo (inizio e fine)', async () => {
  globalThis.document ??= { addEventListener() {} };
  const { trimRange, trimToStore, fmtTime } = await import('../js/audio-trim.js');
  assert.deepEqual(trimRange({}, 60), { start: 0, end: 60, len: 60, cut: false });
  assert.deepEqual(trimRange({ da: 10, a: 25 }, 60), { start: 10, end: 25, len: 15, cut: true });
  assert.equal(trimRange({ a: 999 }, 60).end, 60); // fine oltre la durata → fino in fondo
  assert.equal(trimRange({ da: 20, a: 20 }, 60).len, 0.5); // durata minima
  assert.equal(trimRange({ da: 10 }, NaN).start, 10); // durata non ancora nota
  assert.deepEqual(trimToStore(0, 60, 60), { da: undefined, a: undefined });
  assert.deepEqual(trimToStore(3.14, 42.06, 60), { da: 3.1, a: 42.1 });
  assert.equal(fmtTime(75), '1:15');
  assert.equal(fmtTime(5.25, true), '0:05.3');
});

test('stato: concentrazione e condizioni', async () => {
  globalThis.document ??= { addEventListener() {} };
  const { needsConcentration, concentrationDC, CONDITIONS, EXHAUSTION } = await import('../js/status.js');
  assert.ok(needsConcentration('Concentrazione, fino a 1 minuto'));
  assert.ok(needsConcentration('Concentration, up to 1 hour'));
  assert.ok(!needsConcentration('Istantanea'));
  assert.equal(concentrationDC(7), 10);
  assert.equal(concentrationDC(25), 12);
  assert.equal(CONDITIONS.length, 14);
  assert.equal(EXHAUSTION.length, 7);
});

test('condizioni: quelle del manuale e la copia delle personalizzate', async () => {
  globalThis.document ??= { addEventListener() {} };
  const { allConditions, conditionInfo } = await import('../js/conditions.js');
  assert.ok(allConditions().some((c) => c.id === 'prono' && !c.custom));
  assert.equal(conditionInfo('prono').name, 'Prono');
  // personalizzata tolta dall'elenco: resta la copia salvata nel personaggio
  const v = { _condizioni_info: { cp_x: { name: 'Maledetto', effect: 'Svantaggio ai TS' } } };
  assert.deepEqual(conditionInfo('cp_x', v), { id: 'cp_x', name: 'Maledetto', effect: 'Svantaggio ai TS', custom: true });
  assert.equal(conditionInfo('cp_y', v), null);
});

test('effetti a tempo: durate e fine turno', async () => {
  const { effectList, fmtRounds, passRounds } = await import('../js/effects.js');
  assert.deepEqual(effectList({ _effetti: [{ id: 'a', name: 'Ira', rounds: 10 }, { id: 'b', name: '', rounds: 3 }, null, { id: 'c', name: 'X', rounds: 0 }] }).map((e) => e.id), ['a']);
  assert.equal(effectList({}).length, 0);
  assert.equal(fmtRounds(7), '7 round');
  assert.equal(fmtRounds(13), '13 round');
  assert.equal(fmtRounds(600), '600 round');
  const { left, ended } = passRounds([{ id: 'a', name: 'Benedizione', rounds: 1 }, { id: 'b', name: 'Ira', rounds: 5 }], 1);
  assert.deepEqual(ended, ['Benedizione']);
  assert.deepEqual(left, [{ id: 'b', name: 'Ira', rounds: 4 }]);
  assert.equal(passRounds([{ id: 'b', name: 'Ira', rounds: 10 }], 600).left.length, 0); // riposo breve
});

test('effetti: durate, riposi e modifiche alle statistiche', async () => {
  const { effectList, passRounds, afterRest, fmtDuration, modsSummary } = await import('../js/effects.js');
  const list = [
    { id: 'a', name: 'Benedizione', rounds: 10 }, // vecchio effetto a tempo: durata in round
    { id: 'b', name: 'Ispirazione bardica', durata: 'breve', testo: '+1d6 a un tiro' },
    { id: 'c', name: 'Scudo della fede', durata: 'lungo', mods: [{ key: 'ca', val: 2 }] },
    { id: 'd', name: 'Anello', durata: 'sempre', mods: [{ key: 'for', val: 2 }, { key: 'bad key', val: 3 }, { key: 'des', val: 0 }] },
    { id: 'e', name: 'Finito', durata: 'round', rounds: 0 },
  ];
  assert.deepEqual(effectList({ _effetti: list }).map((e) => e.id), ['a', 'b', 'c', 'd']);
  const live = effectList({ _effetti: list });
  assert.deepEqual(passRounds(live, 1).left.map((e) => e.id), ['a', 'b', 'c', 'd']); // solo i round scalano
  assert.equal(passRounds(live, 1).left[0].rounds, 9);
  assert.deepEqual(afterRest(live, 'breve').map((e) => e.id), ['c', 'd']);
  assert.deepEqual(afterRest(live, 'lungo').map((e) => e.id), ['d']);
  assert.equal(fmtDuration(live[0]), '10 round');
  assert.equal(fmtDuration(live[3]), 'attiva');

  const sys = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const base = { for: 14, ca: 15 };
  const e0 = new Engine(sys, base);
  const e1 = new Engine(sys, { ...base, _effetti: list });
  const f = (k) => e1.fields.get(k);
  assert.equal(e1.value(f('ca')), e0.value(f('ca')) + 2); // +2 alla CA
  assert.equal(e1.value(f('for')), 16); // il punteggio cambia…
  assert.equal(e1.mod(f('for')), 3); // …e con lui il modificatore
  assert.equal(e1.value(f('atletica')), e0.value(f('atletica')) + 1); // e le abilità che ne dipendono
  assert.deepEqual(e1.bonusInfo('ca'), [{ id: 'c', name: 'Scudo della fede', val: 2 }]);
  assert.equal(e1.bonus('des'), 0); // le modifiche a zero e le chiavi non valide non contano
  assert.equal(modsSummary(list[3], sys), 'Forza +2');
  // si scelgono solo le statistiche utili al tavolo
  const { moddableGroups } = await import('../js/effects.js');
  const keys = (s) => moddableGroups(s).flatMap((g) => g.fields.map((x) => x.key));
  for (const s of BUILTIN_SYSTEMS) {
    const k = keys(s);
    assert.ok(k.length > 10, s.id);
    for (const no of ['livello', 'px', 'mo', 'comp', 'rango', 'eddies', 'pm']) assert.ok(!k.includes(no), `${s.id}: ${no}`);
  }
  assert.ok(keys(sys).includes('pf_max') && keys(sys).includes('ca') && keys(sys).includes('ts_sag'));
});

test('personaggio nuovo lasciato vuoto: riconosciuto come intatto', async () => {
  const { isUntouched } = await import('../js/engine.js');
  const fresh = { name: 'Nuovo personaggio', values: JSON.stringify({ multiclasse: true }) };
  assert.equal(isUntouched({ name: 'Nuovo personaggio', values: { multiclasse: true }, fresh }), true);
  assert.equal(isUntouched({ name: 'Nuovo personaggio', values: { multiclasse: true, sez__aperta: true }, fresh }), true); // stato dell'interfaccia: non conta
  assert.equal(isUntouched({ name: 'Elara', values: { multiclasse: true }, fresh }), false); // nome cambiato
  assert.equal(isUntouched({ name: 'Nuovo personaggio', values: { multiclasse: true, for: 15 }, fresh }), false); // una stat cambiata
  assert.equal(isUntouched({ name: 'Nuovo personaggio', values: {} }), false); // senza segno: si tiene sempre
});

test('pulizia dei file: si eliminano solo quelli non usati e vecchi', () => {
  const now = Date.now();
  const id = (prefix, ms) => `${prefix}${ms.toString(36)}abcde`;
  const day = 24 * 60 * 60 * 1000;
  const usedImg = id('i', now - 10 * day), usedAudio = id('a', now - 10 * day);
  const oldUnused = id('i', now - 2 * day), newUnused = id('a', now - 60 * 1000);
  const portrait = id('i', now - 10 * day); // originale del ritratto
  const chars = [{ values: { note: `testo\n![mappa](img:${usedImg})`, audio: [{ audioId: usedAudio, nome: 'tema' }], ritratto__orig: portrait } }];
  assert.deepEqual(unusedFiles([usedImg, usedAudio, portrait, oldUnused, newUnused], chars, now), [oldUnused]);
});

test('D&D 5.5 (2024): stessa scheda con le differenze di regole', async () => {
  globalThis.document ??= { addEventListener() {} };
  const d14 = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const d24 = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd2024');
  assert.ok(d24 && d24.status.exhaustion === '2024');
  // Paladino e Ranger: slot già al 1° livello nel 2024, dal 2° nel 2014
  for (const classe of ['Paladino', 'Ranger']) {
    assert.equal(new Engine(d14, { classe, livello: 1 }).resolve('slot_1_max'), 0, classe);
    assert.equal(new Engine(d24, { classe, livello: 1 }).resolve('slot_1_max'), 2, classe);
    assert.equal(new Engine(d24, { classe, livello: 5 }).resolve('slot_2_max'), 2, classe);
  }
  // gli altri incantatori sono uguali
  assert.equal(new Engine(d24, { classe: 'Mago', livello: 5 }).resolve('slot_3_max'), 2);
  // stessi campi: un personaggio 2014 si apre uguale
  assert.equal(new Engine(d24, { des: 16, livello: 5 }).resolve('comp'), 3);
  const { exhaustionRows, concentrationDC } = await import('../js/status.js');
  assert.deepEqual(exhaustionRows(2, '2024'), ['−4 ai tiri di d20, velocità −3 m']);
  assert.deepEqual(exhaustionRows(3, '2024'), ['−6 ai tiri di d20, velocità −4,5 m']);
  assert.deepEqual(exhaustionRows(6, '2024'), ['Morte']);
  assert.equal(exhaustionRows(2).length, 2); // 2014: gli effetti si sommano
  assert.equal(concentrationDC(100, 30), 30);
  assert.equal(concentrationDC(100), 50);
});

test('elenchi separati per scheda e condizioni 2024', async () => {
  globalThis.document ??= { addEventListener() {} };
  const { listKey } = await import('../js/spells.js');
  assert.equal(listKey('gdr-schede/incantesimi', 'dnd5e'), 'gdr-schede/incantesimi'); // la 5e tiene la chiave di sempre
  assert.equal(listKey('gdr-schede/incantesimi', undefined), 'gdr-schede/incantesimi');
  assert.equal(listKey('gdr-schede/incantesimi', 'dnd2024'), 'gdr-schede/incantesimi/dnd2024');
  const { manualConditions, CONDITIONS } = await import('../js/conditions.js');
  const eff = (sysId, id) => manualConditions(sysId).find((c) => c[0] === id)[2];
  assert.equal(manualConditions('dnd2024').length, CONDITIONS.length);
  assert.notEqual(eff('dnd2024', 'incapacitato'), eff('dnd5e', 'incapacitato')); // cambiata nel 2024
  assert.equal(eff('dnd2024', 'prono'), eff('dnd5e', 'prono')); // uguale
});

test('vista compatta: ogni sezione indicata esiste nella scheda', () => {
  for (const s of BUILTIN_SYSTEMS) {
    const ids = new Set(s.sections.map((x) => x.id));
    assert.ok(s.compact?.length, s.id);
    for (const [, list] of s.compact) for (const id of list) assert.ok(ids.has(id), `${s.id}: ${id}`);
  }
});

test('sfondi: ogni sfondo dell\'elenco ha il suo file ed è nella cache offline', async () => {
  const fs = await import('node:fs');
  const { BACKGROUNDS } = await import('../js/backgrounds.js');
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.ok(BACKGROUNDS.length >= 3);
  for (const b of BACKGROUNDS) {
    assert.ok(fs.existsSync(new URL(`../${b.file}`, import.meta.url)), b.file);
    assert.ok(sw.includes(`./${b.file}`), `sw.js: ${b.file}`);
  }
});

test('Cyberpunk RED: barra di partita senza le regole di D&D', async () => {
  globalThis.document ??= { addEventListener() {} };
  const cpr = BUILTIN_SYSTEMS.find((s) => s.id === 'cyberpunk-red');
  assert.ok(cpr.status && cpr.status.noConcentration && cpr.status.noExhaustion && cpr.status.noKO);
  const { manualConditions } = await import('../js/conditions.js');
  assert.equal(manualConditions('cyberpunk-red').length, 0); // solo condizioni personalizzate
  assert.equal(manualConditions('dnd5e').length, 14);
  // lo stato di salute arriva dal campo calcolato
  assert.equal(new Engine(cpr, { cor: 6, vol: 6, pf: 10 }).resolve('condizione'), 'Gravemente ferito');
});

test('collegamenti nei testi: lettura e scrittura di [[Nome]]', async () => {
  const { parseLink, linkText, stripLinks, LINK_SPLIT, isWebLink, webUrl } = await import('../js/links.js');
  // pagine web: solo http/https, "https://" aggiunto se manca, [ ] | codificati
  assert.equal(webUrl('www.esempio.it/mappa'), 'https://www.esempio.it/mappa');
  assert.equal(webUrl('http://esempio.it/a|b[1]'), 'http://esempio.it/a%7Cb%5B1%5D');
  assert.equal(webUrl('javascript:alert(1)'), '');
  assert.equal(webUrl('ciao'), '');
  assert.equal(webUrl('due parole.it'), '');
  assert.ok(isWebLink('https://esempio.it') && !isWebLink('Palla di fuoco'));
  assert.deepEqual(parseLink('la mappa|https://esempio.it/m'), { label: 'la mappa', target: 'https://esempio.it/m' });
  assert.equal(stripLinks('Vedi [[la mappa|https://esempio.it/m]].'), 'Vedi la mappa.');
  assert.deepEqual(parseLink('Sensi'), { label: 'Sensi', target: 'Sensi' });
  assert.deepEqual(parseLink('il drago | Pseudo Drago'), { label: 'il drago', target: 'Pseudo Drago' });
  assert.deepEqual(parseLink('|Sensi'), { label: 'Sensi', target: 'Sensi' });
  assert.equal(linkText('Palla di fuoco'), '[[Palla di fuoco]]');
  assert.equal(linkText('Palla di fuoco', 'la palla'), '[[la palla|Palla di fuoco]]');
  assert.equal(linkText('Sensi', 'Sensi'), '[[Sensi]]');
  assert.equal(stripLinks('Vedi [[Sensi]] e [[il drago|Pseudo Drago]].'), 'Vedi Sensi e il drago.');
  assert.deepEqual('a [[b]] c'.split(LINK_SPLIT), ['a ', '[[b]]', ' c']);
  assert.equal(stripLinks('[[non chiuso] e [vuoto]'), '[[non chiuso] e [vuoto]'); // niente collegamenti a metà
});

test('incantesimi a cariche: riposo breve, lungo e alba recuperano solo i loro', () => {
  const dnd = BUILTIN_SYSTEMS.find((x) => x.id === 'dnd5e');
  const row = (nome, ricarica) => ({ nome, ricarica, cariche: 3, usate: 2 });
  const values = { incantesimi_cariche: [row('a', 'Riposo breve'), row('b', 'Riposo lungo'), row('c', 'Alba'), row('d', 'Altro')] };
  const on = { chargedSpells: true };
  const used = (kind) => applyRest(dnd, values, kind, on).changes.incantesimi_cariche.map((r) => r.usate);
  assert.deepEqual(used('breve'), [0, 2, 2, 2]);
  assert.deepEqual(used('lungo'), [0, 0, 2, 2]);
  assert.deepEqual(used('alba'), [2, 2, 0, 2]);
  assert.equal('incantesimi_cariche' in applyRest(dnd, values, 'lungo', {}).changes, false); // sezione spenta: non si tocca
  assert.equal(hasDawn(dnd, values, on), true);
  assert.equal(hasDawn(dnd, values, {}), false);
  assert.equal(hasDawn(dnd, { privilegi_razza: [{ nome: 'x', usi: 1, ricarica: 'Alba' }] }, {}), true);
});

test('effetti pronti: statistiche e icone esistono, testi tradotti', async () => {
  const { default: en } = await import('../js/i18n-en.js').then((m) => ({ default: m.default || m.EN || Object.values(m)[0] }));
  const { hasConditionIcon } = await import('../js/conditions.js');
  for (const sys of BUILTIN_SYSTEMS) {
    const keys = new Set(sys.sections.flatMap((s) => s.fields || []).map((f) => f.key));
    const presets = sys.effects?.presets || [];
    assert.equal(new Set(presets.map((p) => p.id)).size, presets.length);
    for (const p of presets) {
      assert.ok(hasConditionIcon(p.icon), p.id);
      for (const m of p.mods || []) assert.ok(keys.has(m.key), `${p.id}: ${m.key}`);
      for (const x of [p.name, p.testo]) assert.ok(en[x], x);
      if (p.durata === 'round') assert.ok(p.rounds > 0, p.id);
    }
  }
});

test('effetti pronti attivi: i round scalano, nome e icona restano quelli della scheda', async () => {
  const { presetEffects, presetOf, withPreset, passRounds, fmtDuration } = await import('../js/effects.js');
  const dnd = BUILTIN_SYSTEMS.find((x) => x.id === 'dnd5e');
  const start = { ...presetEffects(dnd).find((p) => p.preset === 'benedizione'), id: 'x', icon: 'd4' };
  const { left } = passRounds([start], 1);
  const shown = withPreset(left[0], presetOf(left[0], dnd));
  assert.equal(shown.rounds, 9);
  assert.match(fmtDuration(shown), /9/);
  assert.equal(shown.icon, 'benedizione');
});

test('velocità raddoppiata da un effetto pronto, il testo salvato non cambia', async () => {
  const { scaleText } = await import('../js/engine.js');
  assert.equal(scaleText('9 m, volo 7,5 m', 2), '18 m, volo 15 m');
  assert.equal(scaleText('4,5 m', 1.5), '6,75 m');
  const dnd = BUILTIN_SYSTEMS.find((x) => x.id === 'dnd5e');
  const values = { velocita: '10,5 m', _effetti: [{ id: 'x', name: 'Velocità', preset: 'velocita', durata: 'round', rounds: 3 }] };
  const e = new Engine(dnd, values);
  assert.equal(e.resolve('velocita'), '21 m');
  assert.equal(e.resolve('ca'), 12);
  assert.equal(values.velocita, '10,5 m');
  // una condizione tua la cambia di tot metri, anche con la virgola: prima si somma, poi si moltiplica
  const { shiftText } = await import('../js/engine.js');
  assert.equal(shiftText('9 m, volo 7,5 m', 3), '12 m, volo 10,5 m');
  assert.equal(shiftText('9 m (6 caselle)', 1.5), '10,5 m (6 caselle)');
  assert.equal(shiftText('3 m', -9), '0 m');
  const mine = { id: 'y', name: 'Fango', durata: 'sempre', mods: [{ key: 'velocita', val: -1.5 }] };
  assert.equal(new Engine(dnd, { velocita: '9 m', _effetti: [mine] }).resolve('velocita'), '7,5 m');
  assert.equal(new Engine(dnd, { velocita: '10,5 m', _effetti: [mine, ...values._effetti] }).resolve('velocita'), '18 m');
  const { moddableGroups } = await import('../js/effects.js');
  for (const s of BUILTIN_SYSTEMS) assert.ok(moddableGroups(s).some((g) => g.fields.some((f) => ['velocita', 'movimento'].includes(f.key))), s.id);
  assert.equal(new Engine(dnd, { velocita: '9 m' }).resolve('velocita'), '9 m');
});

test('effetti pronti: Lentezza, Aiuto e Passare senza tracce cambiano i numeri, testi del 2024', () => {
  for (const id of ['dnd5e', 'dnd2024']) {
    const sys = BUILTIN_SYSTEMS.find((x) => x.id === id);
    const base = { velocita: '9 m', pf_max: 20 };
    const on = { ...base, _effetti: ['lentezza', 'aiuto', 'passare_senza_tracce'].map((p) => ({ id: p, name: p, preset: p, durata: 'sempre' })) };
    const a = new Engine(sys, base), b = new Engine(sys, on);
    assert.equal(b.resolve('velocita'), '4,5 m');
    for (const [k, d] of [['ca', -2], ['ts_des', -2], ['pf_max', 5], ['furtivita', 10]]) assert.equal(b.resolve(k) - a.resolve(k), d, k);
  }
  const [p5, p24] = ['dnd5e', 'dnd2024'].map((id) => Object.fromEntries(BUILTIN_SYSTEMS.find((x) => x.id === id).effects.presets.map((p) => [p.id, p])));
  assert.equal(p5.ira.rounds, 10);
  assert.equal(p24.ira.rounds, 100);
  for (const id of ['ira', 'attacco_sconsiderato', 'eroismo']) assert.notEqual(p5[id].testo, p24[id].testo);
});

test('punti ferita sotto zero: salute, dadi vita e discesa di livello', async () => {
  const { spendHitDice } = await import('../js/rest.js');
  const { planLevelDown } = await import('../js/levelup.js');
  for (const s of BUILTIN_SYSTEMS) assert.equal(s.sections.flatMap((x) => x.fields || []).find((f) => f.key === 'pf').negative, true, s.id);
  const dnd = BUILTIN_SYSTEMS.find((x) => x.id === 'dnd5e');
  const values = { classe: 'Guerriero', livello: 3, pf_max: 20, pf: -5 };
  assert.equal(new Engine(dnd, values).resolve('pf'), -5);
  assert.equal(spendHitDice(dnd, values, [{ key: 'dv', n: 1, roll: 8 }]).changes.pf, 3);
  assert.equal(planLevelDown(dnd, values, 1, 6).changes.pf, -5); // già sotto zero: resta com'è
  const cpr = BUILTIN_SYSTEMS.find((x) => !x.id.startsWith('dnd'));
  assert.equal(new Engine(cpr, { pf: -3 }).resolve('condizione'), 'Morente');
});

test('attacchi collegati a un incantesimo', async () => {
  const { attacksOfSpell, relinkAttacks, spellLists } = await import('../js/engine.js');
  const atk = [{ nome: 'Spada' }, { nome: 'Raggio', incantesimo: 'Dardo di fuoco' }, { nome: 'Raggio 2', incantesimo: 'dardo di Fuoco ' }];
  assert.deepEqual(attacksOfSpell(atk, 'Dardo di Fuoco'), [1, 2]);
  assert.deepEqual(attacksOfSpell(atk, ''), []); // senza nome non si collega a niente
  assert.deepEqual(attacksOfSpell(undefined, 'x'), []);
  assert.equal(relinkAttacks(atk, 'Dardo di fuoco', ''), null);
  assert.equal(relinkAttacks(atk, 'Altro', 'Nuovo'), null);
  assert.deepEqual(relinkAttacks(atk, 'Dardo di fuoco', 'Nuovo').map((r) => r.incantesimo), [undefined, 'Nuovo', 'Nuovo']);
  for (const id of ['dnd5e', 'dnd2024']) assert.deepEqual(spellLists(BUILTIN_SYSTEMS.find((x) => x.id === id)).map((f) => f.key), ['incantesimi', 'incantesimi_2', 'incantesimi_3', 'incantesimi_4', 'incantesimi_cariche']);
});

test('formule dentro un testo (attacchi)', async () => {
  const { calcText } = await import('../js/formula.js');
  const vals = { comp: 3, des_mod: 3, for_mod: -1, livello: 5, zero: 0 };
  const resolve = (n) => { if (!(n in vals)) throw new Error('no'); return vals[n]; };
  const calc = (s) => calcText(s, resolve).value;
  for (const [src, out] of [
    ['1d20+4', '1d20+4'], ['2 mani (1d10)', '2 mani (1d10)'], ['', ''], // senza formule resta com'è
    ['1d20 + @comp + @des_mod', '1d20 + 6'], ['1d20+@comp+@des_mod+1', '1d20+7'], ['+@comp+@des_mod', '+6'], ['@comp+@des_mod', '6'],
    ['1d8+@for_mod', '1d8-1'], ['1d8 + @for_mod fuoco', '1d8 - 1 fuoco'], ['1d8+@comp+@for_mod', '1d8+2'], ['1d8-@for_mod', '1d8+1'],
    ['(@livello)d6', '5d6'], ['ceil(@livello / 2)d6 + 2', '3d6 + 2'], ['if(@livello >= 5, 2, 1)d10', '2d10'], ['@livello * 2 + 1d4', '10 + 1d4'],
    ['1d8+@des_mod (a due mani 1d10+@des_mod)', '1d8+3 (a due mani 1d10+3)'], ['1d8+@des_mod / 1d10+@des_mod', '1d8+3 / 1d10+3'],
    ['1d6+@des_mod+2d6+1', '1d6+4+2d6'], ['3x 2d6+@comp', '3x 2d6+3'],
  ]) assert.equal(calc(src), out, src);
  assert.deepEqual([calcText('1d8+@boh', resolve).ok, calcText('1d8+@boh', resolve).value], [false, '1d8+@boh']);
  // valori ed esempi della guida esistono davvero nelle schede
  const { Engine } = await import('../js/engine.js');
  const src = (await import('node:fs')).readFileSync(new URL('../js/formula-help.js', import.meta.url), 'utf8');
  const [dnd, cpr] = [src.slice(src.indexOf('const DND'), src.indexOf('const CPR')), src.slice(src.indexOf('const CPR'), src.indexOf('const familyOf'))];
  for (const [ids, part] of [[['dnd5e', 'dnd2024'], dnd], [['cyberpunk-red'], cpr]]) for (const id of ids) {
    const eng = new Engine(BUILTIN_SYSTEMS.find((x) => x.id === id), {});
    for (const m of part.matchAll(/\['([^']*@[^']*)',/g)) assert.equal(calcText(m[1], eng.resolver()).ok, true, `${id}: ${m[1]}`);
  }
});

test('incantesimi: "Sempre" diventa "Extra" e "Prep."', async () => {
  const { upgradeSpells } = await import('../js/engine.js');
  const v = { classe: 'Mago', incantesimi: [{ nome: 'a', liv: 1, sempre: true, prep: false }, { nome: 'b', liv: 2, sempre: false, prep: true }, { nome: 't', liv: 0, sempre: true }, { nome: 'c', liv: 1 }],
    incantesimi_2: [{ nome: 'd', liv: 3, sempre: true }], incantesimi__aperti: { 1: true } };
  const out = { classe: 'Mago', incantesimi: [{ nome: 'a', liv: 1, extra: true, prep: true }, { nome: 'b', liv: 2, prep: true }, { nome: 't', liv: 0, extra: true }, { nome: 'c', liv: 1 }],
    incantesimi_2: [{ nome: 'd', liv: 3, extra: true, prep: true }], incantesimi__aperti: { 1: true } };
  assert.deepEqual(upgradeSpells(v), out);
  v.incantesimi[0].prep = false; // tolto dopo: non deve tornare
  assert.equal(upgradeSpells(v).incantesimi[0].prep, false);
  assert.equal(upgradeSpells(undefined), undefined);
});

test('incantesimi: totali della classe senza gli extra', async () => {
  const { listTotals, allFields } = await import('../js/engine.js');
  for (const id of ['dnd5e', 'dnd2024']) {
    const f = allFields(BUILTIN_SYSTEMS.find((x) => x.id === id)).find((x) => x.key === 'incantesimi');
    const rows = [{ liv: 0 }, { liv: 0, extra: true }, { liv: 1, prep: true }, { liv: 1 }, { liv: 3, prep: true, extra: true }, { liv: '2' }];
    assert.deepEqual(listTotals(f, rows), { base: 1, rest: 3, check: 1, exclude: 2 });
  }
});

test('sfondi caricati: riconosciuti, contati come usati e non eliminati dalla pulizia', async () => {
  const { backgroundById, isOwnBackground } = await import('../js/backgrounds.js');
  assert.deepEqual(backgroundById('img:abc12'), { id: 'img:abc12', image: 'abc12', fixed: true });
  assert.equal(backgroundById('mare').name, 'Mare aperto');
  for (const bad of [null, undefined, '', 'neon', 'img:', 'img:a b', 'img:x");', 5]) { assert.equal(isOwnBackground(bad), false); assert.equal(backgroundById(bad), null); }
  const now = Date.now();
  const id = (n) => `i${(now - 9 * 24 * 60 * 60 * 1000).toString(36)}abcd${n}`;
  const [used, listed, old] = [id(1), id(2), id(3)];
  // come store.fileOwners(): i personaggi più l'elenco degli sfondi
  const owners = [{ values: {}, options: { background: `img:${used}` } }, { values: {}, options: { background: 'mare' } }, { values: [{ background: `img:${listed}`, nome: 'x' }] }];
  assert.deepEqual(unusedFiles([used, listed, old], owners, now), [old]);
  assert.deepEqual([...imageIdsIn([{ values: {}, options: { background: `img:${used}` } }, undefined])], [used]); // esportazione
});

test('personaggi nuovi e vuoti: si eliminano solo quelli di questa scheda del browser, o abbandonati da un giorno', async () => {
  const { isUntouched } = await import('../js/engine.js');
  const vuoto = (id, createdAt) => ({ id, name: 'Nuovo', systemId: 'dnd5e', values: {}, createdAt, fresh: { name: 'Nuovo', values: '{}' } });
  assert.equal(isUntouched(vuoto('x', 0)), true);
  const saved = JSON.stringify({ version: 1, characters: [vuoto('altra', Date.now()), vuoto('aperto', Date.now()), vuoto('vecchio', Date.now() - 2 * 24 * 60 * 60 * 1000)], settings: {} });
  const old = Object.fromEntries(['localStorage', 'addEventListener', 'document'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const put = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  put('localStorage', { getItem: () => saved, setItem() {} });
  put('addEventListener', () => {});
  if (!globalThis.document) put('document', { addEventListener() {} });
  try {
    const { store } = await import('../js/store.js?prova-vuoti');
    const ids = () => store.characters().map((c) => c.id).sort();
    const mio = store.createCharacter('dnd5e', 'Nuovo');
    store.markFresh(mio.id);
    store.cleanupFresh('aperto');
    assert.deepEqual(ids(), ['altra', 'aperto']); // tolti il mio e quello abbandonato
    store.cleanupFresh(null);
    assert.deepEqual(ids(), ['altra']); // "aperto" era aperto qui: uscendo si toglie
    store.flush();
  } finally {
    for (const [k, d] of Object.entries(old)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
  }
});

test('le tue condizioni: quelle vecchie e i vecchi effetti preferiti finiscono in un elenco solo, senza doppioni', async () => {
  const { myConditions } = await import('../js/effects.js');
  const data = {
    'gdr-schede/condizioni': JSON.stringify([{ id: 'cp_1', name: 'Maledetto', effect: 'Svantaggio ai TS' }]),
    'gdr-schede/effetti-preferiti': JSON.stringify([
      { name: 'Unguento', durata: 'round', rounds: 5, testo: 'x', mods: [{ key: 'ca', val: 1 }] }, // tuo: si copia
      { name: 'maledetto', durata: 'sempre' }, // c'è già
      { name: 'Benedizione', preset: 'benedizione', durata: 'round', rounds: 10 }, // pronta
      { name: 'Prono', cond: 'prono' }, // del manuale
    ]),
  };
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } } });
  try {
    const sys = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
    const list = myConditions(sys);
    assert.deepEqual(list.map((c) => [c.name, c.durata, c.testo]), [['Maledetto', 'sempre', 'Svantaggio ai TS'], ['Unguento', 'round', 'x']]);
    assert.equal(list[0].id, 'cp_1'); // l'id resta: chi l'ha già attiva la ritrova
    assert.deepEqual(list[1].mods, [{ key: 'ca', val: 1 }]);
    assert.deepEqual(myConditions(sys), list); // rifarlo non aggiunge niente
    assert.equal(JSON.parse(data['gdr-schede/condizioni'])[0].effect, 'Svantaggio ai TS');
    // quelle ancora attive sui personaggi, create come effetti: entrano una volta sola
    const { gatherActive } = await import('../js/effects.js');
    const chars = [{ systemId: 'dnd5e', values: { _effetti: [{ id: 'a', name: 'Inno', durata: 'round', rounds: 4 }, { id: 'b', name: 'UNGUENTO', durata: 'sempre' }, { id: 'c', name: 'Ira', preset: 'ira', durata: 'sempre' }] } }, { systemId: 'dnd2024', values: { _effetti: [{ id: 'd', name: 'Altra', durata: 'sempre' }] } }];
    gatherActive(chars);
    assert.deepEqual(myConditions(sys).map((c) => c.name), ['Maledetto', 'Unguento', 'Inno']);
    data['gdr-schede/condizioni'] = '[]'; data['gdr-schede/effetti-preferiti'] = '[]';
    gatherActive(chars);
    assert.deepEqual(myConditions(sys), []); // eliminate: non tornano
  } finally { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; }
});

test('condizione collegata a un privilegio a usi: si accende, non si raddoppia, ricomincia la durata', async () => {
  const { activateRef } = await import('../js/effects.js');
  const { normalizeFeature } = await import('../js/engine.js');
  const sys = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  assert.deepEqual(normalizeFeature({ nome: 'Ira', usi: 2, attiva: { preset: 'ira', name: 'Ira' } }).attiva, { preset: 'ira', name: 'Ira' });
  assert.ok(!('attiva' in normalizeFeature({ nome: 'X', usi: 1, attiva: 'boh' })));
  const a = activateRef({}, { preset: 'ira', name: 'Ira' }, sys);
  assert.equal(a.already, false);
  assert.deepEqual(a.changes._effetti.map((e) => [e.preset, e.rounds]), [['ira', 10]]);
  const worn = a.changes._effetti.map((e) => ({ ...e, rounds: 3 }));
  const b = activateRef({ _effetti: worn }, { preset: 'ira', name: 'Ira' }, sys);
  assert.equal(b.already, true);
  assert.deepEqual(b.changes._effetti.map((e) => [e.id, e.rounds]), [[worn[0].id, 10]]);
  assert.deepEqual(activateRef({ _condizioni: ['prono'] }, { cond: 'invisibile', name: 'Invisibile' }, sys).changes, { _condizioni: ['prono', 'invisibile'] });
  assert.deepEqual(activateRef({ _condizioni: ['prono'] }, { cond: 'prono', name: 'Prono' }, sys).changes, {});
  // una delle tue, non più nell'elenco: vale la copia salvata nel privilegio
  assert.equal(activateRef({}, { id: 'cp_x', name: 'Aura', durata: 'sempre', mods: [{ key: 'ca', val: 1 }] }, sys).changes._effetti[0].mods[0].val, 1);
});

test('blocca le modifiche automatiche: condizioni attive ma statistiche ferme', () => {
  const sys = BUILTIN_SYSTEMS.find((s) => s.id === 'dnd5e');
  const values = { velocita: '9 m', ca: 15, _effetti: [{ id: 'a', name: 'X', durata: 'sempre', mods: [{ key: 'ca', val: 2 }, { key: 'velocita', val: 3 }] }] };
  const read = (v) => { const e = new Engine(sys, v); return [e.resolve('ca'), e.resolve('velocita'), e.bonusInfo('ca').length]; };
  assert.deepEqual(read(values), [17, '12 m', 1]);
  assert.deepEqual(read({ ...values, _no_auto: true }), [15, '9 m', 0]);
});

test('gruppo: riepilogo di un personaggio dai valori della scheda', async () => {
  const { partySummary, bestOf } = await import('../js/party.js');
  const sys = (id) => BUILTIN_SYSTEMS.find((s) => s.id === id);
  const of = (s, title, label) => s.groups.find((g) => g.title === title).items.find((x) => x.label === label);
  for (const id of ['dnd5e', 'dnd2024']) {
    const s = partySummary(sys(id), { classe: 'Mago', livello: 5, int: 18, sag: 14, des: 14, ca: 13, pf_max: 27, velocita: '9 m', percezione: 1, ts_int: 1, lingue: 'Comune, Elfico' });
    assert.equal(s.sub, 'Mago · Livello 5');
    assert.equal(of(s, 'In gioco', 'Percezione passiva').num, 15); // 10 + 2 + 3
    assert.equal(of(s, 'In gioco', 'Indagare passiva').num, 14);
    assert.equal(of(s, 'In gioco', 'CD incantesimi').text, '15'); // 8 + 3 + 4
    assert.equal(of(s, 'In gioco', 'PF massimi').num, 27);
    assert.equal(of(s, 'In gioco', 'Velocità').text, '9 m');
    assert.equal(s.groups[1].items.find((x) => x.label === 'Intelligenza').text, '+7');
    assert.equal(s.texts[0].text, 'Comune, Elfico');
    assert.match(s.texts[2].text, /^Percezione \+5$/);
  }
  // chi non lancia incantesimi non ha la CD; con due classi si vedono tutte e due
  assert.equal(of(partySummary(sys('dnd5e'), { classe: 'Barbaro', livello: 3 }), 'In gioco', 'CD incantesimi').text, '—');
  assert.equal(of(partySummary(sys('dnd5e'), { classe: 'Ladro', livello: 7 }), 'In gioco', 'CD incantesimi').text, '—');
  const multi = partySummary(sys('dnd5e'), { multiclasse: true, classe: 'Mago', livello: 3, classe_2: 'Chierico', livello_2: 2, int: 16, sag: 12 });
  assert.equal(multi.sub, 'Mago / Chierico · Livello 5');
  assert.equal(of(multi, 'In gioco', 'CD incantesimi').text, '14 / 12');
  const cy = partySummary(sys('cyberpunk-red'), { ruolo: 'Solo', rango: 4, int: 6, mov: 5, percezione: 4, cyberware: [{ nome: 'Neuroport' }, { nome: '' }] });
  assert.equal(of(cy, 'Abilità', 'Percezione').num, 10);
  assert.equal(cy.texts[0].text, 'Neuroport');
  // valori vuoti: la struttura resta la stessa, così le colonne della tabella combaciano
  assert.deepEqual(partySummary(sys('dnd5e'), {}).groups.map((g) => g.items.length), [8, 6]);
  // il più alto si evidenzia solo se c'è una differenza
  assert.equal(bestOf([{ num: 3 }, { num: 5 }, { num: null }]), 5);
  assert.equal(bestOf([{ num: 5 }, { num: 5 }]), null);
  assert.equal(bestOf([{ num: 5 }]), null);
});

test('scontro: ordine, turni e round', async () => {
  const { startCombat, setEntry, addFoes, moveTurn, dropEntry } = await import('../js/combat.js');
  let c = startCombat([{ cid: 'a', pf: 10, max: 12 }, { cid: 'b', pf: 8, max: 8 }]);
  c = setEntry(setEntry(c, 'a', { init: 7 }), 'b', { init: 15 });
  let n = 0;
  c = addFoes(c, { name: 'Goblin', init: 7, pf: 7, count: 2 }, () => `g${++n}`);
  assert.deepEqual(c.order.map((x) => x.id), ['b', 'a', 'g1', 'g2']); // a parità resta l'ordine di arrivo
  assert.deepEqual(c.order.slice(2).map((x) => x.name), ['Goblin 1', 'Goblin 2']);
  c = moveTurn(c); assert.equal(c.turn, 'b');
  assert.equal(moveTurn(c, -1).turn, 'b'); // prima dell'inizio non si torna
  c = moveTurn(moveTurn(moveTurn(c))); assert.equal(c.turn, 'g2'); assert.equal(c.round, 1);
  c = moveTurn(c); assert.equal(c.turn, 'b'); assert.equal(c.round, 2);
  assert.deepEqual([moveTurn(c, -1).turn, moveTurn(c, -1).round], ['g2', 1]);
  c = dropEntry(c, 'b'); assert.equal(c.turn, 'a'); assert.equal(c.round, 2);
  const last = dropEntry(moveTurn(moveTurn(c)), 'g2'); // tolto l'ultimo nel suo turno: comincia il round dopo
  assert.deepEqual([last.turn, last.round], ['a', 3]);
  assert.equal(dropEntry(moveTurn(addFoes(startCombat([]), { name: 'X' }, () => 'x')), 'x').turn, null);
});

test('scontro: a pari iniziativa si sceglie chi va prima', async () => {
  const { canGoFirst, goFirst, setEntry, moveTurn } = await import('../js/combat.js');
  const e = (id, init) => ({ id, name: id, init, pf: 5, max: 5 });
  const c = { round: 1, turn: null, order: [e('a', 12), e('b', 12), e('c', 8), e('d', null), e('f', null)] };
  assert.deepEqual(c.order.map((x) => canGoFirst(c, x.id)), [false, true, false, false, false]);
  const s = goFirst(c, 'b');
  assert.deepEqual(s.order.map((x) => x.id), ['b', 'a', 'c', 'd', 'f']);
  assert.equal(setEntry(s, 'a', { pf: 1 }).order[0].id, 'b'); // la scelta resta
  assert.equal(goFirst(c, 'c'), c);
  const t1 = moveTurn(c); // tocca ad "a": se "b" passa avanti, tocca a "b"
  assert.equal(goFirst(t1, 'b').turn, 'b');
  assert.equal(canGoFirst(moveTurn(t1), 'b'), false); // non durante il proprio turno
});

test('promemoria del backup: solo dopo 15 giorni e se qualcosa è cambiato', async () => {
  const { backupDue } = await import('../js/backup.js');
  const D = 86400000; const now = 100 * D;
  const old = { createdAt: 10 * D, updatedAt: 95 * D };
  assert.equal(backupDue({ items: [], now }), null);
  assert.equal(backupDue({ items: [{ createdAt: 90 * D, updatedAt: 99 * D }], now }), null); // appena arrivato
  assert.deepEqual(backupDue({ items: [old], now }), { days: null }); // mai fatto
  assert.deepEqual(backupDue({ items: [old], last: 60 * D, now }), { days: 40 });
  assert.equal(backupDue({ items: [old], last: 86 * D, now }), null);
  assert.deepEqual(backupDue({ items: [old], last: 85 * D, now }), { days: 15 });
  assert.equal(backupDue({ items: [{ ...old, updatedAt: 50 * D }], last: 60 * D, now }), null); // niente di nuovo
  assert.equal(backupDue({ items: [old], last: 60 * D, seen: 90 * D, now }), null); // già visto
});

test('compressione PDF: cambia solo le immagini, testo e indice restano leggibili', async () => {
  const { compressPdf } = await import('../js/pdf-compress.js');
  const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  // JPEG finto: basta l'intestazione con le misure (100×80, 3 colori) e dati di riempimento
  const jpg = `\xff\xd8\xff\xc0\x00\x11\x08\x00\x50\x00\x64\x03${'\x00'.repeat(9)}\xff\xda${'x'.repeat(20000)}`;
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Count 0/Kids[]>>',
    `<</Type/XObject/Subtype/Image/Width 100/Height 80/BitsPerComponent 8/ColorSpace/DeviceRGB/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n${jpg}\nendstream`,
    '<</Length 9>>\nstream\n(drago) Tj\nendstream'];
  let pdf = '%PDF-1.4\n'; let x = '0000000000 65535 f \n';
  objs.forEach((o, i) => { x += `${String(pdf.length).padStart(10, '0')} 00000 n \n`; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  pdf += `xref\n0 5\n${x}trailer\n<</Size 5/Root 1 0 R>>\nstartxref\n${pdf.length}\n%%EOF`;
  const draw = async () => ({ from: { w: 100, h: 80 }, w: 50, h: 40, data: enc('piccola') });
  const r = await compressPdf(enc(pdf), { draw });
  const out = new Uint8Array(await r.blob.arrayBuffer());
  const txt = String.fromCharCode(...out);
  assert.equal(r.changed, 1);
  assert.ok(out.length < 1000 && txt.includes('piccola') && txt.includes('/Width 50/Height 40') && txt.includes('(drago) Tj'));
  assert.equal((await compressPdf(out, { draw })).images, 1); // il file nuovo si rilegge
  await assert.rejects(compressPdf(enc(pdf.replace('/Root 1 0 R', '/Root 1 0 R/Encrypt 4 0 R')), { draw }), { code: 'locked' });
});

test('avvio: ogni modulo è nella cache offline e tra quelli chiesti subito da index.html', async () => {
  const { readFileSync } = await import('node:fs');
  const { posix } = await import('node:path');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const seen = new Set();
  const visit = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const m of read(f).matchAll(/^\s*(?:import|export)[^'"]*?from\s*['"](\.[^'"]+)['"]/gm)) visit(posix.join(posix.dirname(f), m[1]));
  };
  visit('js/app.js');
  const sw = read('sw.js');
  const preload = [...read('index.html').matchAll(/modulepreload" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...seen].filter((f) => !sw.includes(`'./${f}'`)), []);
  assert.deepEqual(preload.sort(), [...seen].filter((f) => f !== 'js/app.js').sort());
});

test('icone: ogni disegno usato è in icon-data.js', async () => {
  const { readFileSync } = await import('node:fs');
  const { ICON_DATA } = await import('../js/icon-data.js');
  const src = readFileSync(new URL('../js/conditions.js', import.meta.url), 'utf8');
  const ids = [...src.slice(src.indexOf('const COND_ICONS'), src.indexOf(']);', src.indexOf('const COND_ICONS'))).matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
  assert.ok(ids.length > 50);
  assert.deepEqual(ids.filter((id) => !ICON_DATA[id]?.startsWith('iVBOR')), []);
});
