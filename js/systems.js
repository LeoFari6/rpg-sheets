// Schede incluse nell'app (D&D 5e, D&D 5.5 con le regole 2024 e Cyberpunk RED). Contengono solo nomi di
// statistiche e regole di calcolo, nessun testo dei manuali.

import { METRIC, IMPERIAL } from './units.js';

const DND_STATS = [
  ['for', 'Forza'], ['des', 'Destrezza'], ['cos', 'Costituzione'],
  ['int', 'Intelligenza'], ['sag', 'Saggezza'], ['car', 'Carisma'],
];

const DND_SKILLS = [
  ['acrobazia', 'Acrobazia', 'des'], ['addestrare', 'Addestrare animali', 'sag'],
  ['arcano', 'Arcano', 'int'], ['atletica', 'Atletica', 'for'],
  ['furtivita', 'Furtività', 'des'], ['indagare', 'Indagare', 'int'],
  ['inganno', 'Inganno', 'car'], ['intimidire', 'Intimidire', 'car'],
  ['intrattenere', 'Intrattenere', 'car'], ['intuizione', 'Intuizione', 'sag'],
  ['medicina', 'Medicina', 'sag'], ['natura', 'Natura', 'int'],
  ['percezione', 'Percezione', 'sag'], ['persuasione', 'Persuasione', 'car'],
  ['rapidita', 'Rapidità di mano', 'des'], ['religione', 'Religione', 'int'],
  ['sopravvivenza', 'Sopravvivenza', 'sag'], ['storia', 'Storia', 'int'],
];

const statShort = Object.fromEntries(DND_STATS.map(([k, l]) => [k, l.slice(0, 3)]));

// Sezione di privilegi: voci richiudibili con descrizione, usi e sotto-privilegi.
const featureSection = (id, title, tab, extra = {}) => ({
  id, title, tab, columns: 1, ...extra,
  fields: [{ key: id, label: '', type: 'features', placeholder: extra.placeholder }],
});

// Sul telefono ogni riga di una tabella è chiusa su nome e riassunto, e si apre con un tocco; con `openRows` sulla
// lista (equipaggiamento, incantesimi) è così anche sul computer. Per colonna:
//   brief: sta nel riassunto ('label' = col nome della colonna davanti); quick: si usa anche a riga chiusa
//   ('line' = su una riga sua, 'wide' = solo sul computer, col titolo `head`); unit: unità nel riassunto; long: nome per esteso nella riga aperta; full: lì occupa tutta la larghezza;
//   fact: sul computer sta in riga, in una colonna sua larga così (factLabel: col nome davanti); under: lì sta sotto il nome, prima delle note
const inventoryColumns = (weightLabel) => [
  { key: 'oggetto', label: 'Oggetto', type: 'text', width: 3, emoji: 'icona' }, // emoji facoltativa a sinistra
  { key: 'note', label: 'Note', type: 'notes' },
  // oggetto magico con cui si è in sintonia: si contano sotto l'inventario (nessun limite imposto)
  { key: 'sint', label: 'Sint.', type: 'checkbox', mark: 'legame', brief: true, quick: 'wide', head: 'Sintonia', long: 'In sintonia', title: 'Sintonizzato (oggetto magico)' },
  { key: 'qta', label: 'Qtà', type: 'number', size: 4.2, quick: true },
  { key: 'peso', label: weightLabel, type: 'number', measure: 'kg', weight: true, size: 6 },
  { key: 'tot', label: 'Totale', type: 'computed', formula: '@row.qta * @row.peso', weight: true, size: 5.5, brief: true, quick: 'wide', head: 'Peso totale', unit: 'kg' },
];

const SCHOOLS = ['', 'Abiurazione', 'Ammaliamento', 'Divinazione', 'Evocazione', 'Illusione', 'Invocazione', 'Necromanzia', 'Trasmutazione'];
const SLOT_MAX = [4, 3, 3, 3, 3, 2, 2, 1, 1];
// Classi proposte nel campo Classe (si può anche scrivere una classe homebrew).
export const DND_CLASSES = ['Artefice', 'Barbaro', 'Bardo', 'Chierico', 'Druido', 'Guerriero', 'Ladro', 'Mago', 'Monaco', 'Paladino', 'Ranger', 'Stregone', 'Warlock'];
// Caratteristica da incantatore per classe (Guerriero e Ladro: Cavaliere mistico e Mistificatore arcano).
const CASTING = {
  Intelligenza: ['Artefice', 'Mago', 'Guerriero', 'Ladro'],
  Saggezza: ['Chierico', 'Druido', 'Ranger', 'Monaco'],
  Carisma: ['Bardo', 'Paladino', 'Stregone', 'Warlock'],
};
// ---- multiclasse: fino a 4 classi --------------------------------------------
// La 1ª classe usa i campi di sempre (classe, livello, slot_1…), le altre hanno il numero:
// classe_2, livello_2, slot2_1… La 3ª e la 4ª ci sono solo col multiclasse e "Numero di classi" ≥ 3/4.
export const MAX_CLASSES = 4;
const CLASS_NS = [1, 2, 3, 4];
const sfxOf = (n) => (n === 1 ? '' : `_${n}`);
const clsKeyOf = (n) => (n === 1 ? 'classe' : `classe_${n}`);
const lvlKeyOf = (n) => (n === 1 ? 'livello' : `livello_${n}`);
const slotPrefixOf = (n) => (n === 1 ? 'slot' : `slot${n}`);
// quando la classe n c'è (la 1ª sempre)
const activeIf = (n) => (n === 1 ? undefined : n === 2 ? '@multiclasse' : `@multiclasse && @n_classi >= ${n}`);
const activeNum = (n) => (n === 1 ? '1' : `if(${activeIf(n)}, 1, 0)`);
// nome della classe n nei titoli (es. "Mago", oppure "3ª classe" se non è scritta)
const clsNameOf = (n) => `if(@${clsKeyOf(n)} == "", "${n}ª classe", @${clsKeyOf(n)})`;
const clsTag = (n) => (n === 1 ? '{if(@multiclasse, concat(" · ", if(@classe == "", "1ª classe", @classe)), "")}' : `{concat(" · ", ${clsNameOf(n)})}`);
// campi della classe n (dalla 2ª): classe, livello e sottoclasse
const classFields = (n) => {
  const ord = ['', '', 'seconda', 'terza', 'quarta'][n];
  return [
    { key: clsKeyOf(n), label: `${ord[0].toUpperCase()}${ord.slice(1)} classe`, ...(n === 4 ? { cls: 'f-col2' } : {}), type: 'text', suggestions: DND_CLASSES, placeholder: 'Scegli o scrivi (homebrew)', showIf: activeIf(n) },
    { key: lvlKeyOf(n), label: `Livello ${ord} classe`, type: 'number', default: 1, showIf: activeIf(n) },
    { key: `sottoclasse_${n}`, label: `Sottoclasse ${ord} classe`, type: 'text', showIf: activeIf(n) },
  ];
};
/** Quante classi ha il personaggio (1 senza multiclasse, poi 2–4). */
export const classCount = (values) => (values?.multiclasse ? Math.min(MAX_CLASSES, Math.max(2, Math.floor(Number(values.n_classi) || 2))) : 1);

const isClass = (key, list) => list.map((c) => `@${key} == "${c}"`).join(' || ');
// Nome della caratteristica scelta in automatico dalla classe (Intelligenza se non è riconosciuta).
const autoAbility = (key) => `if(${isClass(key, CASTING.Saggezza)}, "Saggezza", if(${isClass(key, CASTING.Carisma)}, "Carisma", "Intelligenza"))`;
// Dado vita per classe; per le classi homebrew lo sceglie il giocatore.
const HIT_DIE = {
  d12: ['Barbaro'],
  d10: ['Guerriero', 'Paladino', 'Ranger'],
  d8: ['Artefice', 'Bardo', 'Chierico', 'Druido', 'Ladro', 'Monaco', 'Warlock'],
  d6: ['Mago', 'Stregone'],
};
function hitDiceFields(n) {
  const sfx = sfxOf(n);
  const cls = clsKeyOf(n);
  const lvl = lvlKeyOf(n);
  const known = isClass(cls, Object.values(HIT_DIE).flat());
  const classDie = (fallback) => Object.entries(HIT_DIE).reduceRight((rest, [d, list]) => `if(${isClass(cls, list)}, "${d}", ${rest})`, fallback);
  const byClass = classDie(`@dado_hb${sfx}`);
  // il dado scelto a mano vale per la classe con cui è stato scelto (dado_hb_cls): cambiando
  // classe si torna al dado della classe; per le classi homebrew vale sempre la scelta
  const die = `if(@dado_hb_cls${sfx} == @${cls} && @${cls} != "", @dado_hb${sfx}, ${byClass})`;
  const name = clsTag(n);
  return {
    // campi nascosti: si vedono e si modificano nel riquadro "Dadi vita" (tipo hitdice)
    fields: [
      { key: `tipo_dv${sfx}`, label: 'Dado vita', type: 'computed', hidden: true, formula: die },
      { key: `dado_classe${sfx}`, label: 'Dado vita della classe', type: 'computed', hidden: true, formula: classDie('""') }, // "" = homebrew
      // rimasti / totale (= livello della classe, oppure il numero scritto a mano in dv_tot);
      // il riposo lungo li recupera tutti
      { key: `dv${sfx}`, label: `Dadi vita${name} ({@tipo_dv${sfx}})`, type: 'resource', max: `if(@dv_tot${sfx} > 0, @dv_tot${sfx}, @${lvl})`, hidden: true },
      { key: `dv_tot${sfx}`, label: `Dadi vita massimi${name}`, type: 'number', hidden: true },
      { key: `dado_hb${sfx}`, label: `Dado vita${name}`, type: 'select', options: ['d6', 'd8', 'd10', 'd12'], default: 'd8', hidden: true },
      { key: `dado_hb_cls${sfx}`, label: `Classe del dado scelto${name}`, type: 'text', hidden: true },
    ],
    row: {
      count: `dv${sfx}`, die: `tipo_dv${sfx}`, choice: `dado_hb${sfx}`,
      choiceTag: `dado_hb_cls${sfx}`, tag: `@${cls}`, // con la scelta si ricorda per quale classe vale
      choiceAuto: `@dado_classe${sfx}`, // scegliendo il dado della classe si torna all'automatico
      maxKey: `dv_tot${sfx}`, auto: `@${lvl}`, // massimo modificabile; vuoto = livello della classe
      changed: `(${known}) && @dado_hb_cls${sfx} == @${cls} && @dado_hb${sfx} != @dado_classe${sfx}`, // dado diverso da quello della classe
      name: n === 1 ? '@classe' : clsNameOf(n),
      showIf: activeIf(n),
    },
  };
}
const HD = CLASS_NS.map(hitDiceFields);

const slotKeys = (n) => SLOT_MAX.map((_, i) => `slot${n === 1 ? '' : n}_${i + 1}`);


// ---- slot incantesimo per classe e livello (regole 2014) ------------------
// Tabella dell'incantatore completo: per ogni livello da incantatore (0–20) gli
// slot di 1°…9° livello. Mezzi incantatori e terzi di incantatore usano la
// stessa tabella con un livello da incantatore ridotto.
const FULL_CASTER = [
  [], [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
const SPELLCASTER_TYPE = {
  pieno: ['Bardo', 'Chierico', 'Druido', 'Mago', 'Stregone'],
  mezzo: ['Paladino', 'Ranger'],
  artefice: ['Artefice'],
  terzo: ['Guerriero', 'Ladro'], // Cavaliere mistico e Mistificatore arcano
  patto: ['Warlock'],
  nessuno: ['Barbaro', 'Monaco'],
};

// Campi di appoggio (nascosti) e formule degli slot per la classe n (1–4).
// ed = '2014' o '2024' (nel 2024 Paladino e Ranger hanno gli slot già dal 1° livello).
function casterFields(n, ed = '2014') {
  const sfx = sfxOf(n);
  const cls = clsKeyOf(n);
  const L = `min(@${lvlKeyOf(n)}, 20)`;
  const tipo = `@tipo_inc${sfx}`;
  const typeFormula = Object.entries(SPELLCASTER_TYPE).reduceRight(
    (rest, [name, list]) => `if(${isClass(cls, list)}, "${name}", ${rest})`, '"libero"');
  // Magia del patto: livello degli slot e quanti sono
  const pactLevel = `if(${L} < 1, 0, if(${L} < 3, 1, if(${L} < 5, 2, if(${L} < 7, 3, if(${L} < 9, 4, 5)))))`;
  const pactCount = `if(${L} < 1, 0, if(${L} < 2, 1, if(${L} < 11, 2, if(${L} < 17, 3, 4))))`;
  const arcanum = `if(${L} >= 17, 9, if(${L} >= 15, 8, if(${L} >= 13, 7, if(${L} >= 11, 6, 0))))`;
  const column = (k) => FULL_CASTER.map((row) => row[k - 1] || 0).join(', ');
  // Slot uniti nel multiclasse: si sommano le classi che hanno già slot propri, se sono almeno due (il patto
  // non ne ha: resta a parte). Vanno nella sezione della prima di loro (slot_host), le altre non ne mostrano.
  // Livello da incantatore multiclasse: livelli pieni + metà (Paladino e Ranger: per difetto nel 2014, per
  // eccesso nel 2024) + metà per eccesso (Artefice) + un terzo per difetto (Guerriero, Ladro).
  const contrib = (m) => {
    const t = `@tipo_inc${sfxOf(m)}`;
    const Lm = `min(@${lvlKeyOf(m)}, 20)`;
    return `if(${t} == "pieno", ${Lm}, if(${t} == "mezzo", ${ed === '2024' ? 'ceil' : 'floor'}(${Lm} / 2), if(${t} == "artefice", ceil(${Lm} / 2), if(${t} == "terzo", floor(${Lm} / 3), 0))))`;
  };
  // la classe m entra negli slot uniti se ha slot propri, oppure se è homebrew ("libero"): una classe homebrew
  // non ha una sua sezione di slot ma usa quelli condivisi (senza aggiungere livelli: il numero si cambia a mano)
  const part = (m) => `if(${m === 1 ? '' : `${activeIf(m)} && `}(@liv_inc${sfxOf(m)} > 0 || @tipo_inc${sfxOf(m)} == "libero"), 1, 0)`;
  const shared = n === 1 ? [
    { key: 'slot_uniti_on', label: 'Slot uniti', type: 'computed', hidden: true, formula: `if(@multiclasse && !@slot_separati && ${CLASS_NS.map(part).join(' + ')} >= 2, 1, 0)` },
    { key: 'slot_host', label: 'Classe con gli slot uniti', type: 'computed', hidden: true, formula: `if(${part(1)}, 1, if(${part(2)}, 2, if(${part(3)}, 3, 4)))` },
    { key: 'liv_inc_multi', label: 'Livello da incantatore multiclasse', type: 'computed', hidden: true, formula: `min(${CLASS_NS.map((m) => `${activeNum(m)} * ${contrib(m)}`).join(' + ')}, 20)` },
  ] : [];
  const own = (k) => `if(${tipo} == "libero", ${SLOT_MAX[k - 1]}, if(${tipo} == "patto", if(${pactLevel} == ${k}, ${pactCount}, 0), pick(@liv_inc${sfx}, ${column(k)})))`;
  return {
    hidden: [
      ...shared,
      // "libero" = classe homebrew o non indicata: tutto visibile, come una scheda libera
      { key: `tipo_inc${sfx}`, label: 'Tipo di incantatore', type: 'computed', hidden: true, formula: typeFormula },
      {
        key: `liv_inc${sfx}`, label: 'Livello da incantatore', type: 'computed', hidden: true,
        formula: `if(${tipo} == "pieno", ${L}, if(${tipo} == "mezzo", ${ed === '2024' ? `ceil(${L} / 2)` : `if(${L} < 2, 0, ceil(${L} / 2))`}, if(${tipo} == "artefice", ceil(${L} / 2), if(${tipo} == "terzo", if(${L} < 3, 0, ceil(${L} / 3)), 0))))`,
      },
      {
        key: `liv_max_inc${sfx}`, label: 'Livello massimo degli incantesimi', type: 'computed', hidden: true,
        formula: `if(${tipo} == "libero", 9, if(${tipo} == "patto", max(${pactLevel}, ${arcanum}), pick(@liv_inc${sfx}, ${FULL_CASTER.map((r) => r.length).join(', ')})))`,
      },
    ],
    // slot uniti: tutti nella classe "ospite", le altre che li condividono non ne mostrano
    // (solo classi homebrew: livello multiclasse 0 → tutti i livelli, come una scheda libera)
    slotMax: (k) => `if(@slot_uniti_on && ${part(n)}, if(@slot_host == ${n}, if(@liv_inc_multi > 0, pick(@liv_inc_multi, ${column(k)}), ${SLOT_MAX[k - 1]}), 0), ${own(k)})`,
    part: part(n),
    groups: [
      { value: 0, label: 'Trucchetti' }, // sempre visibili, per ogni classe
      ...SLOT_MAX.map((_, i) => ({ value: i + 1, label: `Livello ${i + 1}`, showIf: `@liv_max_inc${sfx} >= ${i + 1}` })),
    ],
    sectionShowIf: activeIf(n),
  };
}

// Slot incantesimo di una classe, in una sezione a parte in cima alla tab Incantesimi (sempre sott'occhio):
// una scheda per livello con i pallini. Con gli slot uniti c'è solo quella della classe che li ospita
// ("condivisi"); le classi che restano a parte (es. Warlock) hanno la loro.
function slotSection(n) {
  const caster = casterFields(n);
  const p = slotPrefixOf(n);
  const any = SLOT_MAX.map((_, i) => `@${p}_${i + 1}_max`).join(' + ') + ' > 0';
  const shared = `@slot_uniti_on && @slot_host == ${n}`;
  return {
    id: `slot_inc${sfxOf(n)}`,
    title: n === 1
      ? `Slot incantesimo{if(${shared}, " · condivisi", if(@multiclasse, concat(" · ", if(@classe == "", "1ª classe", @classe)), ""))}`
      : `Slot incantesimo{if(${shared}, " · condivisi", concat(" · ", ${clsNameOf(n)}))}`,
    tab: 'Incantesimi', columns: 9,
    editMax: 'Numero di slot', // pulsante per cambiare a mano quanti slot ha ogni livello
    showIf: n === 1 ? any : `${activeIf(n)} && ${any}`,
    fields: SLOT_MAX.map((_, i) => {
      const key = `${p}_${i + 1}`;
      // quanti pallini dipende da classe e livello; si vedono solo i livelli sbloccati (a mano al massimo 9)
      return { key, label: `Slot ${i + 1}°`, short: `${i + 1}°`, card: true, type: 'dots', max: caster.slotMax(i + 1), maxLimit: 9, showIf: `@${key}_max > 0` };
    }),
  };
}

// Sezioni da incantatore per una classe. Con il multiclasse ogni classe ha
// caratteristica, CD ed elenco propri; gli slot si uniscono (vedi casterFields) tranne con l'opzione
// "slot separati", e quelli del patto (Warlock) restano sempre a parte.
function spellcasting(n, ed = '2014') {
  const sfx = sfxOf(n);
  const cls = clsTag(n);
  const mod = `mod_inc${sfx}`;
  const clsKey = clsKeyOf(n);
  const abil = `if(@car_inc${sfx} == "Automatica", ${autoAbility(clsKey)}, @car_inc${sfx})`;
  const caster = casterFields(n, ed);
  // Una sola sezione per classe, su 9 colonne: in alto i valori da incantatore
  // (3 + 2 + 2 + 2), poi gli slot usati di ogni livello, poi l'elenco.
  return {
    id: `magia${sfx}`, title: `Incantesimi${cls}`, tab: 'Incantesimi', columns: 9, showIf: caster.sectionShowIf,
    fields: [
      ...caster.hidden,
      {
        key: `car_inc${sfx}`, label: 'Caratteristica', type: 'select', options: ['Automatica', 'Intelligenza', 'Saggezza', 'Carisma'], default: 'Automatica', span: 3, tile: true,
        sub: `{if(@this == "Automatica", concat("dalla classe: ", ${autoAbility(clsKey)}), "")}`,
      },
      { key: mod, label: 'Modificatore', type: 'computed', signed: true, span: 2, tile: true, formula: `if(${abil} == "Intelligenza", @int_mod, if(${abil} == "Saggezza", @sag_mod, @car_mod))` },
      { key: `cd_inc${sfx}`, label: 'CD tiro salvezza', type: 'computed', span: 2, tile: true, formula: `8 + @comp + @${mod}` },
      { key: `att_inc${sfx}`, label: 'Bonus attacco', type: 'computed', signed: true, span: 2, tile: true, formula: `@comp + @${mod}` },
      {
        // divisi per livello (trucchetti, 1°…9°), ogni riga su una linea che scorre di lato
        key: `incantesimi${sfx}`, label: '', type: 'list',
        groupBy: 'liv', groups: caster.groups, scroll: true, openRows: true,
        // pulsante per lanciare: consuma uno slot di questa classe (con gli slot uniti, di quelli condivisi)
        cast: { slots: slotPrefixOf(n), shared: { if: `@slot_uniti_on && ${caster.part}`, host: 'slot_host', prefixes: CLASS_NS.map(slotPrefixOf) } },
        itemLabel: ['conosciuto', 'conosciuti'], countCheck: { key: 'prep', label: ['preparato', 'preparati'] }, countExclude: { key: 'extra', label: 'extra' }, totals: { base: 'Trucchetti', rest: 'Incantesimi', check: 'Preparati', exclude: 'Extra' }, addLabel: 'Aggiungi',
        emptyText: 'Nessun incantesimo a questo livello: i livelli compaiono man mano che si sbloccano.',
        columns: [
          {
            key: 'nome', label: 'Nome', type: 'text', width: 3,
            // se è stato importato un elenco di incantesimi, scrivendo il nome compaiono i suggerimenti
            lookup: {
              source: 'incantesimi', classes: [clsKey],
              fill: { liv: 'level', scuola: 'school', tempo: 'castTime', gittata: 'range', componenti: 'components', durata: 'duration', rit: 'ritual', note: 'description' },
              keep: ['note'],
            },
          },
          { key: 'note', label: 'Descrizione', type: 'notes' },
          { key: 'liv', label: 'Livello', type: 'number' },
          { key: 'scuola', label: 'Scuola', type: 'select', options: SCHOOLS, width: 2, fact: '1.2fr' },
          { key: 'tempo', label: 'Tempo di lancio', type: 'text', width: 2, brief: true, fact: '1.2fr' },
          { key: 'gittata', label: 'Gittata', type: 'text', measure: 'm', width: 2, brief: true, fact: '1.2fr' },
          { key: 'componenti', label: 'Componenti', type: 'text', width: 1, fact: '.7fr' },
          { key: 'durata', label: 'Durata', type: 'text', width: 2, full: true, fact: '2.4fr' },
          // caselle a bottone (chip: la lettera dentro): preparato per primo, poi concentrazione, rituale ed extra
          { key: 'prep', label: 'Prep.', type: 'checkbox', chip: '✓', title: 'Preparato', long: 'Preparato', quick: true },
          // concentrazione e rituale: etichette "C" e "R" anche accanto al nome. La concentrazione, finché non
          // la segni a mano, segue la durata (es. "Concentrazione, fino a 1 minuto")
          { key: 'conc', label: 'Conc.', type: 'checkbox', chip: 'C', title: 'Richiede concentrazione', long: 'Concentrazione', tag: 'C', derive: 'concentration' },
          { key: 'rit', label: 'Rit.', type: 'checkbox', chip: 'R', title: 'Si può lanciare come rituale', long: 'Rituale', tag: 'R' },
          // extra: avuti in più rispetto a quelli della classe, non contano nei totali; si preparano come gli altri
          { key: 'extra', label: 'Extra', type: 'checkbox', chip: 'E', tag: 'E', title: 'In più rispetto a quelli della classe (sottoclasse, talenti, regole della casa): non conta nei totali' },
        ],
      },
    ],
  };
}

// Incantesimi che non usano slot (da oggetti magici, specie, talenti…): ognuno ha le sue cariche, che tornano
// con il riposo breve, il riposo lungo o all'alba. Sezione facoltativa: si accende dalle impostazioni della scheda.
function chargedSpells() {
  return {
    id: 'inc_cariche', title: 'Incantesimi a cariche', tab: 'Incantesimi', columns: 1, option: 'chargedSpells',
    fields: [{
      key: 'incantesimi_cariche', label: '', type: 'list', scroll: true, openRows: true, addLabel: 'Aggiungi incantesimo a cariche',
      // quali colonne tengono cariche usate, massimo e ricarica (riposi, alba, Risorse e azioni)
      charges: { used: 'usate', max: 'cariche', recharge: 'ricarica' },
      cast: { charges: true }, // il pulsante per lanciare consuma una carica
      columns: [
        {
          key: 'nome', label: 'Nome', type: 'text', width: 4,
          lookup: {
            source: 'incantesimi',
            fill: { liv: 'level', tempo: 'castTime', gittata: 'range', componenti: 'components', durata: 'duration', note: 'description' },
            keep: ['note'],
          },
        },
        { key: 'usate', label: 'Cariche', type: 'charges', size: 8.6, quick: 'line' },
        { key: 'cariche', label: 'Massimo', type: 'number', size: 5, default: 1, title: 'Quante cariche ha in tutto' },
        { key: 'ricarica', label: 'Si ricarica', type: 'select', options: ['Riposo lungo', 'Riposo breve', 'Alba', 'Altro'], width: 2, title: 'Quando tornano le cariche' },
        { key: 'note', label: 'Descrizione', type: 'notes' },
        { key: 'liv', label: 'Livello', type: 'number', size: 4.6, title: 'A che livello si lancia (0 = trucchetto)' },
        { key: 'tempo', label: 'Tempo di lancio', type: 'text', width: 2, brief: true, fact: '1.2fr' },
        { key: 'gittata', label: 'Gittata', type: 'text', measure: 'm', width: 2, brief: true, fact: '1.2fr' },
        { key: 'componenti', label: 'Componenti', type: 'text', width: 1, fact: '.7fr' },
        { key: 'durata', label: 'Durata', type: 'text', width: 2, full: true, fact: '2.4fr' },
        { key: 'conc', label: 'Conc.', type: 'checkbox', chip: 'C', title: 'Richiede concentrazione', long: 'Concentrazione', tag: 'C', derive: 'concentration' },
      ],
    }],
  };
}

// statistiche che un effetto può cambiare (vedi effects.js): sezioni intere, più singoli campi,
// meno quelli che non ha senso toccare
const DND_EFFECTS = {
  // effetti pronti nel menu Effetto; `icon` = file di icons/condizioni ("effetto" è quella di base)
  presets: [
    { id: 'vantaggio', name: 'Vantaggio', icon: 'vantaggio', durata: 'sempre', testo: 'Tira due d20 e tieni il risultato più alto.' },
    { id: 'svantaggio', name: 'Svantaggio', icon: 'svantaggio', durata: 'sempre', testo: 'Tira due d20 e tieni il risultato più basso.' },
    { id: 'copertura_mezza', name: 'Mezza copertura', icon: 'palizzata', durata: 'sempre', testo: 'Un ostacolo ti ripara almeno a metà.', mods: [{ key: 'ca', val: 2 }, { key: 'ts_des', val: 2 }] },
    { id: 'copertura_tre_quarti', name: 'Copertura tre quarti', icon: 'muro', durata: 'sempre', testo: 'Un ostacolo ti ripara quasi del tutto. Non si somma alla mezza copertura.', mods: [{ key: 'ca', val: 5 }, { key: 'ts_des', val: 5 }] },
    { id: 'schivata', name: 'Schivata', icon: 'schivata', durata: 'round', rounds: 1, testo: 'Fino all\'inizio del tuo prossimo turno chi ti attacca ha svantaggio, se lo vedi, e tu hai vantaggio ai tiri salvezza su Destrezza. Finisce se sei incapacitato o la tua velocità scende a 0.' },
    { id: 'benedizione', name: 'Benedizione', icon: 'benedizione', durata: 'round', rounds: 10, testo: 'Aggiungi 1d4 ai tiri per colpire e ai tiri salvezza.' },
    { id: 'anatema', name: 'Anatema', icon: 'anatema', durata: 'round', rounds: 10, testo: 'Sottrai 1d4 ai tiri per colpire e ai tiri salvezza.' },
    { id: 'guida', name: 'Guida', icon: 'guida', durata: 'round', rounds: 10, testo: 'Aggiungi 1d4 a una prova di caratteristica a tua scelta, poi l\'effetto finisce.' },
    { id: 'velocita', name: 'Velocità (incantesimo)', icon: 'velocita', durata: 'round', rounds: 10, testo: 'Vantaggio ai tiri salvezza su Destrezza e un\'azione in più a ogni turno, solo per alcuni usi. Quando finisce salti un turno: niente movimento né azioni.', mods: [{ key: 'velocita', mul: 2 }, { key: 'ca', val: 2 }] },
    { id: 'scudo', name: 'Scudo (incantesimo)', icon: 'scudo', durata: 'round', rounds: 1, testo: 'Dura fino all\'inizio del tuo prossimo turno e vale anche contro l\'attacco che lo ha fatto scattare. I dardi incantati non ti fanno danni.', mods: [{ key: 'ca', val: 5 }] },
    { id: 'scudo_fede', name: 'Scudo della fede', icon: 'scudo_fede', durata: 'round', rounds: 100, testo: 'Un\'energia protettiva ti circonda.', mods: [{ key: 'ca', val: 2 }] },
    { id: 'ira', name: 'Ira', icon: 'ira', durata: 'round', rounds: 10, testo: 'Vantaggio alle prove e ai tiri salvezza su Forza, danni in più in mischia con le armi che usano Forza (secondo il livello) e resistenza ai danni contundenti, perforanti e taglienti. Niente incantesimi né concentrazione. Finisce prima se perdi i sensi o se a fine turno non hai attaccato un nemico né subito danni dal turno precedente.' },
    { id: 'attacco_sconsiderato', name: 'Attacco sconsiderato', icon: 'attacco', durata: 'round', rounds: 1, testo: 'Vantaggio ai tiri per colpire in mischia con Forza in questo turno, ma fino al tuo prossimo turno chi ti attacca ha vantaggio.' },
    { id: 'lentezza', name: 'Lentezza', icon: 'lentezza', durata: 'round', rounds: 10, testo: 'Niente reazioni. Nel tuo turno puoi fare un\'azione o un\'azione bonus, non entrambe, e un solo attacco. Alcuni incantesimi possono ritardare o fallire. A fine turno ripeti il tiro salvezza su Saggezza per liberartene.', mods: [{ key: 'velocita', mul: 0.5 }, { key: 'ca', val: -2 }, { key: 'ts_des', val: -2 }] },
    { id: 'luminescenza', name: 'Luminescenza', icon: 'luminescenza', durata: 'round', rounds: 10, testo: 'Sei avvolto da una luce fioca: chi ti vede ha vantaggio ai tiri per colpirti e non trai beneficio dall\'essere invisibile.' },
    { id: 'aiuto', name: 'Aiuto (incantesimo)', icon: 'aiuto', durata: 'lungo', testo: 'Anche i PF attuali salgono di 5: aggiungili a mano. Valori per l\'incantesimo lanciato al livello più basso.', mods: [{ key: 'pf_max', val: 5 }] },
    { id: 'passare_senza_tracce', name: 'Passare senza tracce', icon: 'senza_tracce', durata: 'round', rounds: 600, testo: 'Non lasci tracce del tuo passaggio. Vale finché resti vicino a chi ha lanciato l\'incantesimo.', mods: [{ key: 'furtivita', val: 10 }] },
    { id: 'eroismo', name: 'Eroismo', icon: 'eroismo', durata: 'round', rounds: 10, testo: 'Non puoi essere spaventato. All\'inizio di ogni tuo turno ottieni PF temporanei pari al modificatore da incantatore di chi lo ha lanciato; quando finisce perdi quelli rimasti.' },
    { id: 'sfocatura', name: 'Sfocatura', icon: 'sfocatura', durata: 'round', rounds: 10, testo: 'Chi ti attacca ha svantaggio, a meno che non percepisca senza usare la vista o veda oltre le illusioni.' },
  ],
  names: { salvezza: 'Tiro salvezza su {nome}' }, // come si legge la statistica nel riassunto dell'effetto
  icons: ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'], // icone che si possono dare a un effetto (es. il dado da aggiungere); icons/condizioni
  sections: ['caratteristiche', 'combattimento', 'salvezza', 'abilita', ...CLASS_NS.map((n) => `slot_inc${sfxOf(n)}`), ...CLASS_NS.map((n) => `magia${sfxOf(n)}`)],
  extra: [['combattimento', 'velocita', 'Velocità', true], ['combattimento', 'pf_max', 'PF massimi']], // true = si può scrivere anche un numero con la virgola
  skip: ['comp', ...CLASS_NS.map((n) => `mod_inc${sfxOf(n)}`)],
  labels: Object.fromEntries(CLASS_NS.flatMap((n) => [[`slot_inc${sfxOf(n)}`, `Slot incantesimo · ${n}ª classe`], [`magia${sfxOf(n)}`, `Incantesimi · ${n}ª classe`]])),
};

export const DND5E = {
  effects: DND_EFFECTS,
  id: 'dnd5e',
  name: 'D&D 5ª edizione',
  family: 'D&D', edition: '5ª edizione', // nella home le edizioni dello stesso gioco stanno in un riquadro solo
  icon: 'drago', // disegno accanto al nome nella home (icons/condizioni)
  tagline: 'Regole del 2014', // sotto il nome, nella scelta della scheda
  levelUp: true, // voce "Sali di livello" nel menu della scheda (vedi levelup.js)
  // condizioni, indebolimento e concentrazione in cima alla scheda (vedi status.js)
  status: { hp: 'pf', save: 'ts_cos', stats: 'caratteristiche' },
  converter: true, // menu "Strumenti": convertitore, point buy, serie standard, promemoria delle azioni
  theme: 'fantasy', // titoli e numeri con un carattere graziato
  tabIcons: { Principale: 'drago', Partita: 'drago', Abilità: 'd20', Privilegi: 'privilegio', Equipaggiamento: 'zaino', Incantesimi: 'pergamena', Storia: 'libro',
    'Compagni e forme': 'forma', 'Forme selvatiche': 'forma', Compagni: 'compagno', Note: 'note' }, // disegno accanto al nome della tab (solo su computer; icons/condizioni)
  // Cosa recupera ogni riposo (menu ⋯ della scheda). Gli usi dei privilegi si
  // recuperano in base alla loro ricarica, senza bisogno di regole qui.
  rests: {
    breve: [
      // Magia del patto: il Warlock recupera gli slot con un riposo breve
      ...CLASS_NS.map((n) => ({ if: `${n === 1 ? '' : `${activeIf(n)} && `}@${clsKeyOf(n)} == "Warlock"`, reset: slotKeys(n), label: 'slot del Warlock' })),
    ],
    lungo: [
      { reset: ['pf', 'pf_temp', 'morte_ok', 'morte_ko'], label: 'punti ferita' },
      { reset: CLASS_NS.map((n) => `dv${sfxOf(n)}`), label: 'dadi vita' }, // tutti i dadi vita di ogni classe
      { reset: CLASS_NS.flatMap(slotKeys), label: 'slot incantesimo' },
    ],
  },
  description: 'Caratteristiche, competenze, tiri salvezza, attacchi, incantesimi con slot (anche multiclasse), privilegi e inventario.',
  // vista compatta della finestra mobile: [tab, sezioni]
  compact: [
    ['Partita', ['combattimento', 'pf', 'attacchi', 'risorse']],
    ['Abilità', ['caratteristiche', 'salvezza', 'abilita']],
    ['Equipaggiamento', ['equip', 'contatori', 'monete']],
    ['Incantesimi', [...CLASS_NS.map((n) => `slot_inc${sfxOf(n)}`), ...CLASS_NS.map((n) => `magia${sfxOf(n)}`), 'inc_cariche']],
    ['Compagni', ['forme', 'compagni']], // tab facoltativa: prende il nome come nella scheda (vedi compactSystem)
    ['Privilegi', ['competenze', ...CLASS_NS.map((n) => `privilegi_classe${sfxOf(n)}`), 'privilegi_razza', 'privilegi_background', 'privilegi_altri']],
  ],
  builtin: true,
  version: 2,
  sections: [
    {
      id: 'info', title: 'Personaggio', tab: 'Principale', columns: 4,
      fields: [
        { key: 'ritratto', label: 'Ritratto', type: 'image', rowSpan: 2 },
        { key: 'classe', label: 'Classe', type: 'text', suggestions: DND_CLASSES, placeholder: 'Scegli o scrivi (homebrew)' },
        { key: 'livello', label: 'Livello', type: 'number', default: 1 },
        { key: 'sottoclasse', label: 'Sottoclasse', type: 'text' }, // testo libero: vale anche per l'homebrew
        // ogni classe su una riga (classe, livello, sottoclasse); sotto il ritratto il livello del personaggio,
        // accanto alla 3ª classe; la 4ª riparte dalla seconda colonna (su schermo largo)
        ...classFields(2),
        { key: 'livello_tot', label: 'Livello del personaggio', type: 'computed', formula: `@livello + ${[2, 3, 4].map((n) => `if(${activeIf(n)}, @${lvlKeyOf(n)}, 0)`).join(' + ')}`, showIf: '@multiclasse' },
        ...classFields(3),
        ...classFields(4), // dopo le due classi: ognuna ha la sua riga
        // Si attiva dal menu ⋯ della scheda, non è mostrata nella griglia.
        { key: 'multiclasse', label: 'Multiclasse', type: 'checkbox', menu: true, settingLabel: 'Multiclasse', settingText: 'Fino a 4 classi, ognuna con dadi vita, incantesimi e privilegi.' },
        // con il multiclasse gli slot delle due classi si uniscono (tabella dell'incantatore multiclasse; la Magia
        // del patto del Warlock resta sempre a parte). Quest'opzione li separa: si attiva solo col multiclasse
        { key: 'slot_separati', label: 'Slot multiclasse separati', type: 'checkbox', menu: true, menuNeeds: 'multiclasse', settingIcon: 'pergamena', settingLabel: 'Slot incantesimo separati nel multiclasse', settingText: 'Ogni classe ha i suoi slot. Spenta: gli slot si uniscono, tranne quelli del Warlock.' },
        // quante classi (con il multiclasse): 2, 3 o 4; si sceglie dalle impostazioni, solo col multiclasse acceso
        { key: 'n_classi', label: 'Numero di classi', type: 'select', options: ['2', '3', '4'], default: '2', menu: true, menuNeeds: 'multiclasse', settingIcon: 'list', settingText: 'Quante classi ha il personaggio.' },
        // misure della scheda (vedi units.js): cambiandole si convertono i valori già scritti
        { key: 'misure', label: 'Unità di misura', type: 'select', options: [METRIC, IMPERIAL], default: METRIC, menu: true, menuApart: true, settingIcon: 'righello', settingText: 'Converte anche velocità, gittate e pesi già scritti.' },
        { key: 'in_lb', label: 'Piedi e libbre', type: 'computed', hidden: true, formula: `if(@misure == "${IMPERIAL}", 1, 0)` },
        { key: 'specie', label: 'Razza', type: 'text' },
        { key: 'background', label: 'Background', type: 'text' },
        { key: 'allineamento', label: 'Allineamento', type: 'select', options: ['', 'Legale buono', 'Neutrale buono', 'Caotico buono', 'Legale neutrale', 'Neutrale', 'Caotico neutrale', 'Legale malvagio', 'Neutrale malvagio', 'Caotico malvagio'] },
        { key: 'px', label: 'Punti esperienza', type: 'number', hideable: true } /* un occhio li nasconde, quello accanto al titolo della sezione li mostra */,
        { key: 'ispirazione', label: 'Ispirazione', type: 'checkbox', settingIcon: 'ispirazione', counterOption: 'inspirationCounter', counterLabel: 'Ispirazioni multiple' }, // dalle impostazioni può diventare un contatore (con massimo)
      ],
    },
    {
      id: 'caratteristiche', title: 'Caratteristiche', tab: 'Principale', columns: 6,
      fields: DND_STATS.map(([key, label]) => ({ key, label, type: 'stat', default: 10, mod: 'floor((@this - 10) / 2)' })),
    },
    {
      // valori da avere sempre sotto mano (non solo in combattimento: anche percezione passiva e velocità)
      id: 'combattimento', title: 'In gioco', tab: 'Principale', columns: 5, tiles: true,
      fields: [
        { key: 'ca', label: 'Classe armatura', type: 'number', default: 10, shield: true },
        { key: 'iniziativa', label: 'Iniziativa', type: 'computed', formula: '@des_mod', signed: true },
        { key: 'velocita', label: 'Velocità', type: 'text', default: '9 m', measure: 'm' },
        { key: 'comp', label: 'Bonus competenza', type: 'computed', formula: '2 + floor((@livello_tot - 1) / 4)', signed: true },
        { key: 'perc_passiva', label: 'Percezione passiva', type: 'computed', formula: '10 + @percezione', sub: '10 {if(@percezione < 0, "−", "+")} {abs(@percezione)}' },
      ],
    },
    {
      id: 'pf', title: 'Punti ferita', tab: 'Principale', columns: 3,
      fields: [
        // il massimo si cambia direttamente nel contatore (il campo pf_max resta per le formule)
        // i temporanei si scrivono nel contatore e il − li toglie per primi (il campo pf_temp resta per le formule)
        { key: 'pf', label: 'Punti ferita', type: 'resource', max: '@pf_max', editableMax: true, negative: true, temp: 'pf_temp', span: 2, emphasis: 'primary' },
        { key: 'pf_max', label: 'PF massimi', type: 'number', default: 10, hidden: true },
        { key: 'pf_temp', label: 'PF temporanei', type: 'number', hidden: true },
        // dadi vita di tutte le classi in un solo riquadro, una riga per classe
        // a destra, alto quanto punti ferita + tiri contro morte
        { key: 'dadi_vita', label: 'Dadi vita', type: 'hitdice', rowSpan: 2, rows: HD.map((x) => x.row) },
        ...HD.flatMap((x) => x.fields),
        // un solo contatore a pallini per successi e fallimenti (i valori restano in morte_ok / morte_ko)
        { key: 'tiri_morte', label: 'Tiri contro morte', type: 'deathsaves', success: 'morte_ok', fail: 'morte_ko', span: 2 },
        { key: 'morte_ok', label: 'Tiri contro morte: successi', type: 'dots', max: 3, hidden: true },
        { key: 'morte_ko', label: 'Tiri contro morte: fallimenti', type: 'dots', max: 3, hidden: true },
      ],
    },
    {
      id: 'salvezza', title: 'Tiri salvezza', tab: 'Principale', columns: 3,
      fields: DND_STATS.map(([k, label]) => ({
        key: `ts_${k}`, label, type: 'skill', levels: 1, signed: true, formula: `@${k}_mod + @this * @comp`,
      })),
    },
    {
      id: 'abilita', title: 'Abilità', tab: 'Principale', columns: 3,
      fields: DND_SKILLS.map(([key, label, stat]) => ({
        key, label: `${label} (${statShort[stat]})`, type: 'skill', levels: 2, signed: true, formula: `@${stat}_mod + @this * @comp`,
        ...(key === 'percezione' ? { passive: 'perc_passiva' } : {}), // accanto al nome: il valore passivo
      })),
    },
    {
      id: 'attacchi', title: 'Attacchi', tab: 'Principale', columns: 1,
      fields: [{
        key: 'attacchi', label: 'Armi e attacchi', type: 'list', scroll: true, openRows: 'head',
        columns: [
          { key: 'nome', label: 'Nome', type: 'text', width: 4.5, spellLink: 'incantesimo' }, // l'attacco può essere un incantesimo della scheda
          { key: 'colpire', label: 'Per colpire', type: 'text', width: 1.6, calc: true, brief: 'label', fact: '6.5rem' }, // calc: accetta formule (@comp, @des_mod…) in mezzo al testo,
          { key: 'danni', label: 'Danni', type: 'text', width: 2, calc: true, brief: 'label', fact: '12rem' },
          { key: 'note', label: 'Note', type: 'text', width: 3, under: true },
        ],
      }],
    },
    {
      // tutto ciò che si consuma in un colpo d'occhio: slot e usi dei privilegi (si segna anche qui),
      // e sotto le azioni disponibili (attacchi, incantesimi preparati, privilegi con "Si usa con");
      // ultima della tab Principale, si può togliere dalle impostazioni della scheda
      id: 'risorse', title: 'Risorse e azioni', tab: 'Principale', columns: 1,
      fields: [
        { key: 'riepilogo_risorse', label: '', type: 'resources' },
      ],
    },
    {
      // lingue parlate e competenze che non hanno un posto nella scheda (armature, armi, strumenti)
      id: 'competenze', title: 'Lingue e competenze', tab: 'Privilegi', columns: 2,
      fields: [
        { key: 'lingue', label: 'Lingue', type: 'richtext', rows: 2, placeholder: 'es. Comune, Elfico' },
        { key: 'comp_armature', label: 'Armature', type: 'richtext', rows: 2, placeholder: 'es. Leggere, medie, scudi' },
        { key: 'comp_armi', label: 'Armi', type: 'richtext', rows: 2, placeholder: 'es. Semplici, da guerra' },
        { key: 'comp_strumenti', label: 'Strumenti', type: 'richtext', rows: 2, placeholder: 'es. Arnesi da scasso, liuto' },
      ].map((f) => ({ ...f, span: 1 })),
    },
    featureSection('privilegi_razza', 'Privilegi di razza{if(@specie == "", "", concat(" · ", @specie))}', 'Privilegi'),
    featureSection('privilegi_background', 'Privilegi di background{if(@background == "", "", concat(" · ", @background))}', 'Privilegi'),
    featureSection('privilegi_classe', 'Privilegi di classe{if(@classe == "", "", concat(" · ", @classe))}', 'Privilegi'),
    ...[2, 3, 4].map((n) => featureSection(`privilegi_classe_${n}`, `Privilegi di classe{concat(" · ", ${clsNameOf(n)})}`, 'Privilegi', { showIf: activeIf(n) })),
    featureSection('privilegi_altri', 'Talenti e altri privilegi', 'Privilegi'),
    {
      id: 'equip', title: 'Equipaggiamento', tab: 'Equipaggiamento', columns: 4,
      fields: [
        { key: 'inventario', label: 'Inventario', type: 'list', span: 4, scroll: true, openRows: 'head', columns: inventoryColumns('Peso (kg)') },
        { key: 'carico', label: 'Peso trasportato', type: 'computed', formula: 'sum(@inventario.tot) + @monete_peso', measure: 'kg', showIf: '@carico > 0', sub: 'capacità {@for * if(@in_lb, 15, 7.5)} {if(@in_lb, "lb", "kg")}{if(@monete_peso > 0, concat(" · ", @monete_peso, if(@in_lb, " lb", " kg"), " di monete"), "")}', weight: true },
        // quanti oggetti sono spuntati come "Sint." e quanti se ne possono avere (di solito 3, si cambia)
        { key: 'sintonia', label: 'Oggetti in sintonia', type: 'computed', formula: 'sum(@inventario.sint)', sub: 'su {@sintonia_max} possibili' },
        { key: 'sintonia_max', label: 'Sintonia massima', type: 'number', default: 3 },
      ],
    },
    {
      // contatori scelti dal giocatore (frecce, cariche di un oggetto…)
      id: 'contatori', title: 'Contatori', tab: 'Equipaggiamento', columns: 1,
      fields: [{ key: 'contatori_liberi', label: 'Contatori', type: 'counters' }],
    },
    {
      id: 'monete', title: 'Monete', tab: 'Equipaggiamento', columns: 5, tiles: true, customizable: true, // nomi e tagli scelti dal giocatore
      customOption: { off: 'monete_senza_peso', label: 'Conta il peso delle monete', text: '50 monete pesano 0,5 kg.' }, // interruttore nella stessa finestra
      fields: [
        { key: 'mr', label: 'Rame (mr)', type: 'number' },
        { key: 'ma', label: 'Argento (ma)', type: 'number' },
        { key: 'me', label: 'Electrum (me)', type: 'number' },
        { key: 'mo', label: 'Oro (mo)', type: 'number' },
        { key: 'mp', label: 'Platino (mp)', type: 'number' },
        { key: 'monete_senza_peso', label: 'Monete senza peso', type: 'checkbox', hidden: true },
        { key: 'monete_peso', label: 'Peso delle monete', type: 'computed', hidden: true, formula: 'if(@monete_senza_peso, 0, (@mr + @ma + @me + @mo + @mp) / if(@in_lb, 50, 100))' },
      ],
    },
    ...CLASS_NS.map(slotSection),
    ...CLASS_NS.map((n) => spellcasting(n)),
    chargedSpells(),
    // ---- tab Storia: chi è il personaggio ----
    // ---- compagni e forme selvatiche: due opzioni delle impostazioni (spente nei personaggi nuovi).
    // Con una sola accesa la tab ha il suo nome; con tutte e due stanno nella stessa tab ("tabWith").
    {
      // le forme in cui ci si trasforma: stessa mini-scheda, una si segna come quella assunta
      id: 'forme', title: 'Forme selvatiche', tab: 'Forme selvatiche', option: 'wildShapes', tabWith: { option: 'companions', tab: 'Compagni e forme' }, columns: 1,
      fields: [{ key: 'forme_selvatiche', label: '', type: 'companions', variant: 'forms', stats: [
        { key: 'ca', label: 'Classe armatura', short: 'CA', placeholder: 'es. 13', shield: true },
        { key: 'vel', label: 'Velocità', placeholder: 'es. 12 m, nuotare 9 m', measure: 'm' },
        { key: 'gs', label: 'Grado di sfida', short: 'GS', placeholder: 'es. 1/4' },
      ] }],
    },
    {
      // famigli, cavalcature, evocazioni: una mini-scheda ciascuno
      id: 'compagni', title: 'Compagni ed evocazioni', settingIcon: 'compagno', tab: 'Compagni', option: 'companions', tabWith: { option: 'wildShapes', tab: 'Compagni e forme' }, columns: 1,
      fields: [{ key: 'compagni', label: '', type: 'companions', settingText: 'Famigli, cavalcature, evocazioni: una mini-scheda ciascuno.', stats: [
        { key: 'ca', label: 'Classe armatura', short: 'CA', placeholder: 'es. 13', shield: true },
        { key: 'vel', label: 'Velocità', placeholder: 'es. 12 m, volare 18 m', measure: 'm' },
        { key: 'gs', label: 'Grado di sfida', short: 'GS', placeholder: 'es. 1/4' },
      ] }],
    },
    {
      id: 'aspetto', title: 'Aspetto', tab: 'Storia', columns: 6,
      fields: [
        { key: 'eta', label: 'Età', type: 'text' },
        { key: 'altezza', label: 'Altezza', type: 'text', placeholder: 'es. 1,75 m' },
        { key: 'peso_pg', label: 'Peso', type: 'text', placeholder: 'es. 70 kg' },
        { key: 'occhi', label: 'Occhi', type: 'text' },
        { key: 'capelli', label: 'Capelli', type: 'text' },
        { key: 'pelle', label: 'Carnagione', type: 'text' },
        { key: 'aspetto', label: 'Descrizione', type: 'richtext', rows: 3, span: 6, placeholder: 'Come appare, segni particolari, abbigliamento… Tocca per scrivere.' },
      ],
    },
    {
      id: 'personalita', title: 'Personalità', tab: 'Storia', columns: 2,
      fields: [
        { key: 'tratti', label: 'Tratti caratteriali', type: 'richtext', rows: 3 },
        { key: 'ideali', label: 'Ideali', type: 'richtext', rows: 3 },
        { key: 'legami', label: 'Legami', type: 'richtext', rows: 3 },
        { key: 'difetti', label: 'Difetti', type: 'richtext', rows: 3 },
      ].map((f) => ({ ...f, span: 1 })),
    },
    {
      id: 'storia', title: 'Storia del personaggio', tab: 'Storia', columns: 1,
      fields: [{ key: 'biografia', label: '', type: 'richtext', rows: 6, placeholder: 'Da dove viene, cosa ha vissuto, cosa cerca… Tocca per scrivere.' }],
    },
    {
      id: 'alleati', title: 'Alleati e organizzazioni', tab: 'Storia', columns: 1,
      fields: [{ key: 'alleati', label: '', type: 'richtext', rows: 3, placeholder: 'Persone, gilde, fazioni con cui hai legami… Tocca per scrivere.' }],
    },
    // ---- tab Note: per giocare ----
    {
      id: 'appunti', title: 'Appunti', tab: 'Note', columns: 1,
      fields: [{ key: 'schede_note', label: '', type: 'features', variant: 'notebook', legacyKey: 'note', placeholder: 'Nessuna scheda. Creane una per ogni argomento: PNG, luoghi, indizi, tabelle…', textPlaceholder: 'Nomi, indizi, cose da ricordare… Tocca per scrivere.' }],
    },
    {
      id: 'audio', title: 'Audio', tab: 'Note', columns: 1,
      fields: [{ key: 'audio', label: '', type: 'audio', placeholder: 'Nessun audio. Carica musiche, effetti o registrazioni (massimo 10 MB ciascuno).' }],
    },
    {
      id: 'diario', title: 'Diario delle sessioni', tab: 'Note', columns: 1,
      fields: [{ key: 'diario', label: '', type: 'features', variant: 'journal', placeholder: 'Nessuna sessione annotata. Le nuove voci compaiono in cima.' }],
    },
  ],
};

// ---- Cyberpunk RED ---------------------------------------------------------
// Statistiche (chiave, sigla, nome). Le sigle italiane si traducono con quelle ufficiali inglesi.
const CPR_STATS = [
  ['int', 'INT', 'Intelligenza'], ['rif', 'RIF', 'Riflessi'], ['des', 'DES', 'Destrezza'],
  ['tec', 'TEC', 'Tecnica'], ['fre', 'FRE', 'Freddezza'], ['vol', 'VOL', 'Volontà'],
  ['fort', 'FORT', 'Fortuna'], ['mov', 'MOV', 'Movimento'], ['cor', 'COR', 'Corpo'], ['emp', 'EMP', 'Empatia'],
];
const CPR_SHORT = Object.fromEntries(CPR_STATS.map(([k, s]) => [k, s]));
// Abilità per categoria: [chiave, nome, statistica, esempio]. Con l'esempio l'abilità si può avere più
// volte (una lingua, una scienza, uno strumento…): accanto al nome si scrive quale, e si aggiungono le altre
const CPR_SKILLS = [
  ['Consapevolezza', [
    ['concentrazione', 'Concentrazione', 'vol'], ['nascondere', 'Nascondere/Rivelare oggetti', 'int'],
    ['labbra', 'Leggere le labbra', 'int'], ['percezione', 'Percezione', 'int'], ['tracce', 'Seguire tracce', 'int'],
  ]],
  ['Corpo', [
    ['atletica', 'Atletica', 'des'], ['contorsionismo', 'Contorsionismo', 'des'], ['danza', 'Danza', 'des'],
    ['resistenza', 'Resistenza', 'vol'], ['torture', 'Resistere a torture/droghe', 'vol'], ['furtivita', 'Furtività', 'des'],
  ]],
  ['Controllo', [
    ['guida', 'Guidare veicoli terrestri', 'rif'], ['pilota_aereo', 'Pilotare veicoli aerei', 'rif'],
    ['pilota_mare', 'Pilotare veicoli marini', 'rif'], ['cavalcare', 'Cavalcare', 'rif'],
  ]],
  ['Istruzione', [
    ['contabilita', 'Contabilità', 'int'], ['animali', 'Addestrare animali', 'int'], ['burocrazia', 'Burocrazia', 'int'],
    ['affari', 'Affari', 'int'], ['composizione', 'Composizione', 'int'], ['criminologia', 'Criminologia', 'int'],
    ['crittografia', 'Crittografia', 'int'], ['deduzione', 'Deduzione', 'int'], ['istruzione', 'Istruzione', 'int'],
    ['azzardo', 'Gioco d\'azzardo', 'int'], ['slang', 'Lingua (Slang di strada)', 'int'], ['lingua', 'Lingua', 'int', 'es. Giapponese'],
    ['biblioteca', 'Ricerca in biblioteca', 'int'], ['locale', 'Esperto locale', 'int', 'es. un quartiere'], ['scienza', 'Scienza', 'int', 'es. Chimica'],
    ['tattica', 'Tattica', 'int'], ['sopravvivenza', 'Sopravvivenza nelle terre selvagge', 'int'],
  ]],
  ['Combattimento', [
    ['rissa', 'Rissa', 'des'], ['schivare', 'Schivare', 'des'], ['arti_marziali', 'Arti marziali', 'des', 'es. Karate'], ['mischia', 'Armi da mischia', 'des'],
  ]],
  ['Spettacolo', [
    ['recitazione', 'Recitazione', 'fre'], ['strumento', 'Suonare uno strumento', 'tec', 'es. Chitarra'],
  ]],
  ['Armi a distanza', [
    ['arco', 'Tiro con l\'arco', 'rif'], ['automatico', 'Fuoco automatico', 'rif'], ['pistole', 'Pistole', 'rif'],
    ['pesanti', 'Armi pesanti', 'rif'], ['spalla', 'Armi a spalla', 'rif'],
  ]],
  ['Sociali', [
    ['corruzione', 'Corruzione', 'fre'], ['conversazione', 'Conversazione', 'emp'], ['percezione_umana', 'Percezione umana', 'emp'],
    ['interrogatorio', 'Interrogatorio', 'fre'], ['persuasione', 'Persuasione', 'fre'], ['aspetto', 'Cura dell\'aspetto', 'fre'],
    ['strada', 'Conoscenza della strada', 'fre'], ['commercio', 'Commercio', 'fre'], ['stile', 'Guardaroba e stile', 'fre'],
  ]],
  ['Tecniche', [
    ['tec_aerei', 'Tecnologia veicoli aerei', 'tec'], ['tec_base', 'Tecnologia di base', 'tec'], ['cibertec', 'Cibertecnologia', 'tec'],
    ['demolizioni', 'Demolizioni', 'tec'], ['elettronica', 'Elettronica/Sicurezza', 'tec'], ['pronto_soccorso', 'Pronto soccorso', 'tec'],
    ['falsificazione', 'Falsificazione', 'tec'], ['tec_terra', 'Tecnologia veicoli terrestri', 'tec'], ['arte', 'Pittura/Disegno/Scultura', 'tec'],
    ['paramedico', 'Paramedico', 'tec'], ['foto', 'Fotografia/Film', 'tec'], ['scassinare', 'Scassinare', 'tec'],
    ['borseggiare', 'Borseggiare', 'tec'], ['tec_mare', 'Tecnologia veicoli marini', 'tec'], ['armaiolo', 'Armaiolo', 'tec'],
  ]],
];
// sezioni dell'abilità di ruolo: compaiono solo con quel ruolo, in cima alla tab Abilità.
// I punti delle specialità si scrivono a mano; accanto, quanti ne hai assegnati sul rango
const rolePoints = (keys) => ({ key: `${keys[0]}_tot`, label: 'Punti assegnati', type: 'computed', formula: keys.map((k) => `@${k}`).join(' + '), tile: true, sub: 'su rango {@rango}' });
const CPR_ROLE_SECTIONS = [
  {
    id: 'ruolo_medtech', title: 'Medicina', tab: 'Abilità', columns: 4, showIf: '@ruolo == "Medtech"',
    fields: [
      { key: 'med_chirurgia', label: 'Chirurgia', type: 'number' },
      { key: 'med_farmaci', label: 'Farmaceutica', type: 'number' },
      { key: 'med_crio', label: 'Criosistemi', type: 'number' },
      rolePoints(['med_chirurgia', 'med_farmaci', 'med_crio']),
      {
        key: 'farmaci', label: 'Farmaci e scorte', type: 'list', span: 4, columns: [
          { key: 'nome', label: 'Farmaco', type: 'text', width: 2 },
          { key: 'effetto', label: 'Effetto', type: 'text', width: 3 },
          { key: 'qta', label: 'Dosi', type: 'number', size: 4.2, quick: true },
          { key: 'note', label: 'Note', type: 'notes' },
        ],
      },
    ],
  },
  {
    id: 'ruolo_tech', title: 'Inventore', tab: 'Abilità', columns: 5, showIf: '@ruolo == "Tech"',
    fields: [
      { key: 'tech_campo', label: 'Sul campo', type: 'number' },
      { key: 'tech_migliorie', label: 'Migliorie', type: 'number' },
      { key: 'tech_fabbrica', label: 'Fabbricazione', type: 'number' },
      { key: 'tech_invenzione', label: 'Invenzione', type: 'number' },
      rolePoints(['tech_campo', 'tech_migliorie', 'tech_fabbrica', 'tech_invenzione']),
      {
        key: 'progetti', label: 'Progetti', type: 'list', span: 5, columns: [
          { key: 'nome', label: 'Progetto', type: 'text', width: 3 },
          { key: 'stato', label: 'A che punto è', type: 'text', width: 2 },
          { key: 'note', label: 'Note', type: 'notes' },
        ],
      },
    ],
  },
  {
    id: 'ruolo_exec', title: 'Lavoro di squadra', tab: 'Abilità', columns: 1, showIf: '@ruolo == "Exec"',
    fields: [
      { key: 'azienda', label: 'Azienda e posizione', type: 'text', placeholder: 'es. Divisione sicurezza di una multinazionale' },
      {
        key: 'squadra', label: 'Squadra', type: 'list', columns: [
          { key: 'nome', label: 'Membro', type: 'text', width: 2 },
          { key: 'ruolo', label: 'Ruolo', type: 'text', width: 2, brief: true },
          { key: 'lealta', label: 'Lealtà', type: 'number', size: 4.6, brief: 'label' },
          { key: 'note', label: 'Note', type: 'notes' },
        ],
      },
    ],
  },
  {
    id: 'ruolo_fixer', title: 'Operatore', tab: 'Abilità', columns: 1, showIf: '@ruolo == "Fixer"',
    fields: [
      {
        key: 'contatti', label: 'Contatti', type: 'list', columns: [
          { key: 'nome', label: 'Contatto', type: 'text', width: 2 },
          { key: 'offre', label: 'Cosa offre', type: 'text', width: 3 },
          { key: 'dove', label: 'Dove trovarlo', type: 'text', width: 2 },
          { key: 'note', label: 'Note', type: 'notes' },
        ],
      },
      { key: 'territori', label: 'Territori e mercati', type: 'richtext', rows: 2 },
    ],
  },
  {
    id: 'ruolo_lawman', title: 'Rinforzi', tab: 'Abilità', columns: 1, showIf: '@ruolo == "Lawman"',
    fields: [
      { key: 'forza_ordine', label: 'Per chi lavori', type: 'text', placeholder: 'es. Polizia di quartiere' },
      {
        key: 'rinforzi', label: 'Chi arriva quando chiami', type: 'list', columns: [
          { key: 'nome', label: 'Nome', type: 'text', width: 2 },
          { key: 'ruolo', label: 'Ruolo', type: 'text', width: 2 },
          { key: 'note', label: 'Note', type: 'notes' },
        ],
      },
    ],
  },
];
// azioni comuni (promemoria nelle azioni disponibili): [nome, tipo, cosa ricordare]
const CPR_COMMON_ACTIONS = [
  ['Muoversi', 'Movimento', 'Fino a MOV × 2 metri'],
  ['Correre', 'Azione', 'Usi l\'azione per muoverti ancora'],
  ['Mirare a un punto preciso', 'Azione', 'Testa, gamba o oggetto in mano: −8 al tiro'],
  ['Fuoco automatico', 'Azione', 'Solo con le armi che lo permettono: 10 colpi'],
  ['Fuoco di soppressione', 'Azione', 'Solo con le armi che lo permettono: 10 colpi'],
  ['Ricaricare', 'Azione', 'Il caricatore torna pieno'],
  ['Afferrare', 'Azione', 'Prova contrapposta di Rissa'],
  ['Usare un\'abilità', 'Azione', 'Statistica + abilità + 1d10'],
  ['Attivare un oggetto', 'Azione', 'Cyberware, droga, strumento…'],
];
// abilità che costano il doppio dei punti miglioramento (×2 sulla scheda)
const CPR_X2 = new Set(['pilota_aereo', 'arti_marziali', 'automatico', 'pesanti', 'demolizioni', 'elettronica', 'paramedico']);
// parti del corpo del cyberware (gruppi della lista), come nella scheda ufficiale; 0 = altro / non indicata
// [valore, nome, spazi per le opzioni] (il pezzo di base, es. il cyberocchio, non occupa spazi)
// [valore, nome, spazi per le opzioni, pezzo di base (il cyberware che dà gli spazi: costa umanità anche lui)]
const CPR_BODY = [
  [1, 'Neural link', 5, 'Neural link'], [2, 'Cyberaudio', 3, 'Cyberaudio'], [3, 'Cyberocchio destro', 3, 'Cyberocchio'], [4, 'Cyberocchio sinistro', 3, 'Cyberocchio'],
  [5, 'Cyberbraccio destro', 4, 'Cyberbraccio'], [6, 'Cyberbraccio sinistro', 4, 'Cyberbraccio'], [7, 'Cybergamba destra', 3, 'Cybergamba'], [8, 'Cybergamba sinistra', 3, 'Cybergamba'],
  [9, 'Cyberware interno'], [10, 'Cyberware esterno'], [11, 'Fashionware'], [12, 'Borgware'], [0, 'Altro'],
];
const CPR_ROLES = ['Rockerboy', 'Solo', 'Netrunner', 'Tech', 'Medtech', 'Media', 'Exec', 'Lawman', 'Fixer', 'Nomad'];
// Abilità di ruolo per ruolo
const CPR_ROLE_ABILITY = {
  Rockerboy: 'Impatto carismatico', Solo: 'Consapevolezza in combattimento', Netrunner: 'Interfaccia', Tech: 'Inventore',
  Medtech: 'Medicina', Media: 'Credibilità', Exec: 'Lavoro di squadra', Lawman: 'Rinforzi', Fixer: 'Operatore', Nomad: 'Moto',
};
const roleAbility = Object.entries(CPR_ROLE_ABILITY).reduceRight((rest, [r, a]) => `if(@ruolo == "${r}", "${a}", ${rest})`, '""');
// abilità d'arma: nome mostrato nella lista delle armi → chiave del campo abilità
const CPR_WEAPON_SKILLS = [['Pistole', 'pistole'], ['Armi a spalla', 'spalla'], ['Armi pesanti', 'pesanti'], ['Fuoco automatico', 'automatico'],
  ['Tiro con l\'arco', 'arco'], ['Armi da mischia', 'mischia'], ['Arti marziali', 'arti_marziali'], ['Rissa', 'rissa']];
const weaponRoll = CPR_WEAPON_SKILLS.reduceRight((rest, [l, k]) => `if(@row.abilita == "${l.replace(/'/g, "\\'")}", @${k}, ${rest})`, '0');

export const CYBERPUNK_RED = {
  effects: {
    icon: 'medicine', // icona del pulsante Effetto (icons/condizioni)
    durations: ['round', 'sempre'], // niente riposi in questa scheda
    namePh: 'es. Stimolante da combattimento, Antidolorifico, Programma attivo',
    textPh: 'es. Ignori il dolore delle ferite finché dura; quando passa, un tiro per la dipendenza',
    roundHint: '1 minuto = 20 round (un round dura circa 3 secondi). "Fine round" toglie un round.',
    sections: ['stat', 'combattimento', 'ab_0', 'ab_1', 'ab_2', 'ab_3', 'ab_4', 'ab_5', 'ab_6', 'ab_7', 'ab_8'] }, // statistiche che un effetto può cambiare
  id: 'cyberpunk-red',
  name: 'Cyberpunk RED',
  icon: 'teschio', // disegno accanto al nome nella home (icons/condizioni)
  tagline: 'Edgerunner a Night City',
  description: 'Statistiche, abilità, punti ferita, umanità, armi, armatura, cyberware e lifepath.',
  // barra di partita: stato di salute, ferite critiche, condizioni personalizzate ed effetti a tempo
  // (niente concentrazione, indebolimento e privo di sensi, che sono di D&D)
  status: {
    hp: 'pf', stats: 'stat', health: 'condizione', injuries: { key: 'ferite', name: 'ferita', effect: 'effetto' }, noConcentration: true, noExhaustion: true, noKO: true,
    // promemoria nella barra di partita: un tocco porta alla sezione
    alerts: [
      { when: '@sp_testa_max > 0 && @sp_testa <= 0', label: 'Armatura sfondata · testa', note: 'SP della testa a 0', sec: 'armatura', level: 'grave' },
      { when: '@sp_corpo_max > 0 && @sp_corpo <= 0', label: 'Armatura sfondata · corpo', note: 'SP del corpo a 0', sec: 'armatura', level: 'grave' },
      { when: '@umanita_max > 0 && @umanita > 0 && @emp_att <= 2', label: 'Umanità bassa', note: 'EMP attuale {@emp_att}', sec: 'salute' },
      { when: '@emp > 0 && @umanita <= 0', label: 'Umanità a zero', note: 'Umanità {@umanita}', sec: 'salute', level: 'grave' },
    ],
  },
  compact: [
    ['Partita', ['salute', 'combattimento', 'armatura', 'armi', 'azioni', 'ferite']],
    ['Abilità', ['stat', ...CPR_SKILLS.map((_, i) => `ab_${i}`)]],
    ['Equipaggiamento', ['cyberware', 'equip', 'alloggio', 'net']],
    ['Compagni', ['compagni']],
  ],
  builtin: true,
  version: 1,
  theme: 'cyber',
  tabIcons: { Principale: 'teschio', Partita: 'teschio', Abilità: 'processore', Equipaggiamento: 'cyberocchio', Compagni: 'drone', Storia: 'cybercuore', Note: 'note' },
  sections: [
    // ---- tab Principale ----
    // nell'ordine della scheda ufficiale: chi sei, statistiche, salute, armatura e armi, ferite
    {
      id: 'info', title: 'Edgerunner', tab: 'Principale', columns: 4,
      fields: [
        { key: 'ritratto', label: 'Ritratto', type: 'image', rowSpan: 2 },
        { key: 'ruolo', label: 'Ruolo', type: 'text', suggestions: CPR_ROLES, placeholder: 'Scegli o scrivi' },
        { key: 'ruolo_abilita', label: 'Abilità di ruolo', type: 'computed', formula: roleAbility, showIf: '@ruolo != ""' },
        { key: 'rango', label: 'Rango', type: 'number', default: 4 },
        { key: 'reputazione', label: 'Reputazione', type: 'number' },
        { key: 'pm', label: 'Punti miglioramento', type: 'number', span: 2 },
      ],
    },
    {
      // FORT ed EMP mostrano anche il valore di adesso (punti fortuna rimasti, EMP abbassata dall'umanità)
      id: 'stat', title: 'Statistiche', tab: 'Principale', columns: 5, tiles: true,
      fields: CPR_STATS.map(([key, short, name]) => ({
        key, label: short, type: 'number', default: 5,
        sub: key === 'emp' ? `${name} · ora {@emp_att}` : key === 'fort' ? `${name} · ora {@fortuna}` : name,
      })),
    },
    {
      id: 'salute', title: 'Salute', tab: 'Principale', columns: 3,
      fields: [
        // PF massimi = 10 + 5 × (media di COR e VOL, per eccesso)
        { key: 'pf', label: 'Punti ferita', type: 'resource', max: '10 + 5 * ceil((@cor + @vol) / 2)', negative: true, span: 2, emphasis: 'primary' },
        {
          key: 'condizione', label: 'Condizione', type: 'computed', tile: true,
          formula: 'if(@pf <= 0, "Morente", if(@pf < ceil(@pf_max / 2), "Gravemente ferito", if(@pf < @pf_max, "Leggermente ferito", "Illeso")))',
          sub: '{if(@pf <= 0, "−4 alle azioni, −6 MOV", if(@pf < ceil(@pf_max / 2), "−2 alle azioni", concat("gravemente ferito sotto ", ceil(@pf_max / 2))))}',
        },
        // umanità massima = EMP × 10 meno la perdita scritta nella lista del cyberware
        { key: 'umanita', label: 'Umanità', type: 'resource', max: 'max(0, @emp * 10 - @um_persa)', span: 2, emphasis: 'primary' },
        { key: 'emp_att', label: 'EMP attuale', type: 'computed', formula: 'floor(min(@umanita, @umanita_max) / 10)', tile: true, sub: 'Umanità ÷ 10' },
        { key: 'fortuna', label: 'Punti fortuna', type: 'resource', max: '@fort', emphasis: 'primary' },
        { key: 'ts_morte', label: 'Tiro salvezza contro morte', type: 'computed', formula: '@cor', tile: true, sub: 'penalità +{@pen_morte}' },
        { key: 'pen_morte', label: 'Penalità ai tiri contro morte', type: 'number', tile: true },
      ],
    },
    {
      id: 'combattimento', title: 'Combattimento', tab: 'Principale', columns: 2,
      fields: [
        { key: 'iniziativa', label: 'Iniziativa', type: 'computed', formula: '@rif', sub: 'RIF + 1d10', tile: true },
        { key: 'movimento', label: 'Movimento', type: 'computed', formula: '@mov * 2', sub: 'metri per azione', tile: true },
        { key: 'contatori_liberi', label: 'Contatori', type: 'counters', span: 2 },
      ],
    },
    {
      // una riga per testa, corpo e scudo: cosa indossi, SP (si consuma con i colpi) e penalità
      id: 'armatura', title: 'Armatura', tab: 'Principale', columns: 3,
      fields: [
        ['testa', 'Testa', 'SP testa', 'es. Giubbotto leggero'],
        ['corpo', 'Corpo', 'SP corpo', 'es. Giacca corazzata'],
        ['scudo', 'Scudo', 'PF scudo', 'es. Scudo balistico'],
      ].flatMap(([k, label, sp, ph]) => [
        { key: `arm_${k}`, label, type: 'text', placeholder: ph },
        { key: `sp_${k}`, label: sp, type: 'resource', max: `@sp_${k}_max`, editableMax: true, emphasis: 'compact' },
        { key: `sp_${k}_max`, label: `${sp} massima`, type: 'number', default: 0, hidden: true },
        { key: `pen_${k}`, label: 'Penalità', type: 'number', ...(k === 'scudo' ? { sub: 'a RIF, DES e MOV' } : {}) }, // la nota una volta sola, in fondo alla colonna
      ]),
    },
    {
      id: 'armi', title: 'Armi', tab: 'Principale', columns: 1,
      fields: [{
        key: 'armi', label: '', type: 'list', scroll: true, openRows: 'head', columns: [
          { key: 'arma', label: 'Arma', type: 'text', width: 3, emoji: 'icona' },
          { key: 'abilita', label: 'Abilità', type: 'select', options: ['', ...CPR_WEAPON_SKILLS.map(([l]) => l)], width: 2, under: true },
          { key: 'tiro', label: 'Tiro', type: 'computed', formula: weaponRoll, size: 4, brief: 'label', fact: '3.4rem' },
          { key: 'danni', label: 'Danni', type: 'text', size: 5, calc: true, brief: 'label', fact: '5.5rem' },
          // caricatore: colpi rimasti / capienza, con − e ↺ (ricarica); "munizioni" è la vecchia colonna a testo
          { key: 'colpi', label: 'Caricatore', type: 'ammo', max: 'caricatore', size: 9.4, quick: 'line' },
          { key: 'munizioni', label: 'Munizioni', type: 'text', size: 6, ifAny: true, under: true },
          { key: 'rof', label: 'CdF', type: 'number', size: 3.6, fact: '2.6rem' },
          { key: 'note', label: 'Note', type: 'notes' },
        ],
      }],
    },
    {
      // cosa puoi fare nel turno (un'azione e un movimento): armi, cyberware spuntato "In azione",
      // programmi del Netrunner e le azioni comuni come promemoria. Niente tiri né calcoli
      id: 'azioni', title: 'Azioni disponibili', tab: 'Principale', columns: 1,
      fields: [{
        key: 'azioni_disp', label: '', type: 'resources', actionsOnly: true,
        settingText: 'Armi, cyberware e azioni comuni, divisi tra azione e movimento.',
        actions: {
          filters: ['Azione', 'Movimento', 'Net'],
          weapons: { list: 'armi', name: 'arma', skill: 'abilita', base: 'tiro', damage: 'danni', rof: 'rof', ammo: 'colpi', ammoMax: 'caricatore' },
          gear: { list: 'cyberware', name: 'nome', flag: 'azione', sub: 'dati' },
          programs: { list: 'programmi', name: 'nome', sub: 'classe', type: 'Net', stats: [['atk', 'ATK'], ['def', 'DEF']] },
          common: CPR_COMMON_ACTIONS,
        },
      }],
    },
    {
      id: 'ferite', title: 'Ferite critiche e dipendenze', tab: 'Principale', columns: 2,
      fields: [
        {
          key: 'ferite', label: 'Ferite critiche', type: 'list', span: 1, columns: [
            { key: 'ferita', label: 'Ferita', type: 'text', width: 2 },
            { key: 'effetto', label: 'Effetto', type: 'text', width: 3 },
            { key: 'note', label: 'Note', type: 'notes' },
          ],
        },
        {
          key: 'dipendenze', label: 'Dipendenze', type: 'list', span: 1, columns: [
            { key: 'sostanza', label: 'Dipendenza', type: 'text', width: 2 },
            { key: 'effetto', label: 'Effetto', type: 'text', width: 3 },
            { key: 'note', label: 'Note', type: 'notes' },
          ],
        },
      ],
    },
    // ---- tab Abilità: prima l'abilità di ruolo (solo per quel ruolo), poi le abilità ----
    ...CPR_ROLE_SECTIONS,
    // ---- tab Abilità ----
    // le abilità di EMP usano l'EMP attuale (abbassata dalla perdita di umanità);
    // ×2: abilità che costano il doppio dei punti miglioramento
    ...CPR_SKILLS.map(([cat, skills], i) => ({
      id: `ab_${i}`, title: cat, tab: 'Abilità', columns: 3,
      fields: skills.map(([key, label, stat, multi]) => ({
        key, label: `${label} (${CPR_SHORT[stat]})`, type: 'skill', input: 'number', max: 10, signed: false,
        formula: `@${stat === 'emp' ? 'emp_att' : stat} + @this`, ...(multi ? { multi } : {}), ...(CPR_X2.has(key) ? { x2: true } : {}),
      })),
    })),
    // ---- tab Equipaggiamento ----
    {
      // diviso per parte del corpo come nella scheda ufficiale; "Altro" raccoglie quelli senza parte
      // (anche i vecchi, scritti quando la posizione era una colonna di testo, che resta finché è piena)
      id: 'cyberware', title: 'Cyberware', tab: 'Equipaggiamento', columns: 4,
      fields: [
        {
          key: 'cyberware', label: '', type: 'list', span: 4, groupBy: 'parte', openRows: true, addLabel: 'Aggiungi', itemLabel: ['impianto', 'impianti'],
          // spazi: le opzioni occupate nei gruppi che hanno una capienza ("2/3 spazi" accanto al nome)
          groups: CPR_BODY.map(([value, label, cap, base]) => ({ value, label, ...(cap ? { cap } : {}), ...(base ? { base } : {}) })), slotCol: 'spazi', baseLossCol: 'um', // pezzo di base: interruttore "Installato" sul gruppo e la sua perdita
          columns: [
            { key: 'parte', label: 'Parte del corpo', type: 'number' },
            { key: 'nome', label: 'Cyberware', type: 'text', width: 3, emoji: 'icona' },
            { key: 'dati', label: 'Dati', type: 'text', width: 4, brief: true },
            { key: 'posizione', label: 'Posizione', type: 'text', width: 2, ifAny: true, under: true },
            { key: 'spazi', label: 'Spazi', title: 'Spazi occupati tra le opzioni (vuoto = 1)', type: 'number', size: 4.6, placeholder: '1', fact: '5rem', factLabel: true },
            { key: 'um', label: 'Perdita', title: 'Perdita di umanità', type: 'number', size: 5.5, placeholder: '0', brief: 'label', fact: '6rem', factLabel: true }, // "0" in grigio: si vede che va riempito
            { key: 'azione', label: 'In azione', title: 'Si usa in combattimento: compare nelle azioni disponibili', type: 'checkbox', fact: '5rem' },
            { key: 'note', label: 'Note', type: 'notes' },
          ],
        },
        { key: 'um_persa', label: 'Umanità persa con il cyberware', type: 'computed', formula: 'sum(@cyberware.um)', span: 4, sub: 'tolta dall\'umanità massima' },
      ],
    },
    {
      id: 'equip', title: 'Equipaggiamento', tab: 'Equipaggiamento', columns: 3,
      fields: [
        {
          key: 'equipaggiamento', label: '', type: 'list', span: 3, scroll: true, openRows: 'head', columns: [
            { key: 'oggetto', label: 'Oggetto', type: 'text', width: 3, emoji: 'icona' },
            { key: 'note', label: 'Note', type: 'notes' },
            { key: 'qta', label: 'Qtà', type: 'number', size: 4.2, quick: true },
          ],
        },
        { key: 'munizioni', label: 'Munizioni', type: 'richtext', rows: 2, span: 2, placeholder: 'es. Pistola pesante ×50' },
        { key: 'eddies', label: 'Eurodollari (eb)', type: 'number' },
      ],
    },
    {
      id: 'alloggio', title: 'Alloggio', tab: 'Equipaggiamento', columns: 3,
      fields: [
        { key: 'alloggio', label: 'Casa', type: 'text', placeholder: 'es. Monolocale' },
        { key: 'affitto', label: 'Affitto', type: 'text', placeholder: 'es. 500 eb al mese' },
        { key: 'stile_vita', label: 'Stile di vita', type: 'text', placeholder: 'es. Cibo in scatola' },
      ],
    },
    {
      // Nomad: i veicoli della famiglia, una mini-scheda ciascuno (sempre presente, senza interruttore)
      id: 'ruolo_nomad', title: 'Veicoli', tab: 'Equipaggiamento', columns: 1, showIf: '@ruolo == "Nomad"',
      fields: [{
        key: 'veicoli', label: '', type: 'companions', always: true, single: true, phIcon: 'gear',
        texts: { new: 'Nuovo veicolo', namePh: 'es. Moto da corsa, Furgone blindato', tipoPh: 'es. Moto, auto, barca', del: 'Eliminare il veicolo?',
          empty: 'I veicoli della famiglia: ognuno con la sua mini-scheda.', add: 'Aggiungi veicolo', hp: 'PSS', hpLong: 'Punti struttura', hpMax: 'Punti struttura massimi',
          hint: 'Armi montate, migliorie e il resto si aggiungono come voci, sotto la mini-scheda.' },
        stats: [
          { key: 'posti', label: 'Posti', placeholder: 'es. 2' },
          { key: 'vel', label: 'Velocità', placeholder: 'es. 20 MOV' },
        ],
      }],
    },
    {
      id: 'net', title: 'Netrunning', tab: 'Equipaggiamento', columns: 3, showIf: '@ruolo == "Netrunner"',
      fields: [
        { key: 'cyberdeck', label: 'Cyberdeck', type: 'text', span: 2 },
        { key: 'slot_deck', label: 'Slot', type: 'number', default: 7 },
        // interfaccia = rango dell'abilità di ruolo; azioni NET per turno secondo l'interfaccia
        { key: 'interfaccia', label: 'Interfaccia', type: 'computed', formula: '@rango', tile: true, sub: 'rango dell\'abilità di ruolo' },
        { key: 'azioni_net', label: 'Azioni NET', type: 'computed', formula: 'if(@rango >= 10, 5, if(@rango >= 7, 4, if(@rango >= 4, 3, 2)))', tile: true, sub: 'per turno' },
        { key: 'slot_usati', label: 'Slot occupati', type: 'computed', formula: 'count(@programmi.nome)', tile: true, sub: 'su {@slot_deck}' },
        {
          key: 'programmi', label: 'Programmi', type: 'list', span: 3, scroll: true, openRows: 'head', columns: [
            { key: 'nome', label: 'Programma', type: 'text', width: 3 },
            { key: 'classe', label: 'Classe', type: 'text', width: 2, brief: true },
            { key: 'atk', label: 'ATK', type: 'number', size: 3.6, brief: 'label', fact: '3rem' },
            { key: 'def', label: 'DEF', type: 'number', size: 3.6, brief: 'label', fact: '3rem' },
            { key: 'rez', label: 'REZ', type: 'number', size: 3.6, brief: 'label', fact: '3rem' },
            { key: 'note', label: 'Note', type: 'notes' },
          ],
        },
      ],
    },
    // ---- tab Compagni (facoltativa, dalle impostazioni: spenta nei personaggi nuovi) ----
    {
      // droni, animali, alleati: una mini-scheda ciascuno
      id: 'compagni', title: 'Compagni e droni', settingIcon: 'drone', tab: 'Compagni', option: 'companions', columns: 1,
      fields: [{ key: 'compagni', label: '', type: 'companions', phIcon: 'drone', texts: { namePh: 'es. Drone da ricognizione, Cane cibernetico', tipoPh: 'es. Drone, animale, alleato', empty: 'Droni, animali, alleati: ognuno con la sua mini-scheda.', hint: 'Armi, programmi e il resto si aggiungono come voci, sotto la mini-scheda.' }, settingText: 'Droni, animali, alleati: una mini-scheda ciascuno.', stats: [
        { key: 'sp', label: 'SP', placeholder: 'es. 11' },
        { key: 'mov', label: 'MOV', placeholder: 'es. 4' },
      ] }],
    },
    // ---- tab Storia (lifepath) ----
    {
      id: 'identita', title: 'Identità', tab: 'Storia', columns: 2,
      fields: [
        ...[
          ['alias', 'Alias'], ['origine', 'Origine culturale'], ['personalita', 'Personalità'], ['abbigliamento', 'Stile di abbigliamento'],
          ['capelli', 'Acconciatura'], ['vezzo', 'Vezzo da cui non ti separi mai'],
        ].map(([key, label]) => ({ key, label, type: 'text', span: 1 })),
        { key: 'moda', label: 'Moda', type: 'richtext', rows: 2, span: 2, placeholder: 'Cosa indossi di solito' },
      ],
    },
    {
      id: 'lifepath', title: 'Lifepath', tab: 'Storia', columns: 2,
      fields: [
        ...[
          ['valori', 'Cosa conta di più per te'], ['persone', 'Cosa pensi della gente'], ['persona', 'La persona più importante'],
          ['oggetto_caro', 'Il tuo oggetto più caro'], ['famiglia', 'Origini familiari'], ['infanzia', 'Ambiente dell\'infanzia'],
          ['crisi', 'Crisi familiare'],
        ].map(([key, label]) => ({ key, label, type: 'text', span: key === 'crisi' ? 2 : 1 })), // l'ultima chiude la riga
        { key: 'obiettivi', label: 'Obiettivi di vita', type: 'richtext', rows: 2, span: 2 },
      ],
    },
    {
      id: 'relazioni', title: 'Amici, amori e nemici', tab: 'Storia', columns: 2,
      fields: [
        { key: 'amici', label: 'Amici', type: 'richtext', rows: 3, span: 1 },
        { key: 'amori', label: 'Amori tragici', type: 'richtext', rows: 3, span: 1 },
        {
          key: 'nemici_lista', label: 'Nemici', type: 'list', span: 2, scroll: true, columns: [
            { key: 'chi', label: 'Chi è', type: 'text', width: 2 },
            { key: 'causa', label: 'Cosa l\'ha causato', type: 'text', width: 3 },
            { key: 'mezzi', label: 'Cosa può farti', type: 'text', width: 3 },
            { key: 'esito', label: 'Cosa succederà', type: 'text', width: 3 },
          ],
        },
        // testo libero dei nemici di prima della tabella: si vede solo se c'è scritto qualcosa
        { key: 'nemici', label: 'Altre note sui nemici', type: 'richtext', rows: 2, span: 2, showIf: '@nemici != ""' },
      ],
    },
    {
      id: 'ruolo_storia', title: 'Ruolo e reputazione', tab: 'Storia', columns: 2,
      fields: [
        { key: 'lifepath_ruolo', label: 'Lifepath di ruolo', type: 'richtext', rows: 3, span: 1 },
        { key: 'eventi_rep', label: 'Eventi di reputazione', type: 'richtext', rows: 3, span: 1, placeholder: 'Cosa hai fatto che la gente ricorda' },
      ],
    },
    {
      id: 'obiettivi', title: 'Storia del personaggio', tab: 'Storia', columns: 1,
      fields: [
        { key: 'biografia', label: '', type: 'richtext', rows: 6, placeholder: 'Da dove viene, cosa ha vissuto, cosa cerca… Tocca per scrivere.' },
      ],
    },
    // ---- tab Note ----
    {
      id: 'appunti', title: 'Appunti', tab: 'Note', columns: 1,
      fields: [{ key: 'schede_note', label: '', type: 'features', variant: 'notebook', placeholder: 'Nessuna scheda. Creane una per ogni argomento: PNG, luoghi, indizi, tabelle…', textPlaceholder: 'Nomi, indizi, cose da ricordare… Tocca per scrivere.' }],
    },
    {
      id: 'audio', title: 'Audio', tab: 'Note', columns: 1,
      fields: [{ key: 'audio', label: '', type: 'audio', placeholder: 'Nessun audio. Carica musiche, effetti o registrazioni (massimo 10 MB ciascuno).' }],
    },
    {
      id: 'diario', title: 'Diario delle sessioni', tab: 'Note', columns: 1,
      fields: [{ key: 'diario', label: '', type: 'features', variant: 'journal', placeholder: 'Nessuna sessione annotata. Le nuove voci compaiono in cima.' }],
    },
  ],
};

// ---- D&D 5.5 (regole 2024) -------------------------------------------------
// Stessa scheda della 5e (stessi campi: un personaggio si legge allo stesso modo), con le
// differenze delle regole 2024:
//  - Specie al posto di Razza, Ispirazione eroica;
//  - Paladino e Ranger hanno gli slot incantesimo già dal 1° livello;
//  - indebolimento: −2 ai tiri di d20 e −1,5 m di velocità per livello (vedi status.js);
//  - concentrazione: la CD del tiro salvezza arriva al massimo a 30;
//  - maestria delle armi negli attacchi.
export const DND2024 = (() => {
  const s = structuredClone(DND5E);
  Object.assign(s, {
    id: 'dnd2024',
    name: 'D&D 5.5 (2024)',
    edition: '5.5 (2024)',
    tagline: 'Regole del 2024',
    description: 'La scheda di D&D con le regole del 2024: specie, maestria delle armi, nuovo indebolimento e incantatori aggiornati.',
    status: { ...DND5E.status, exhaustion: '2024', dcMax: 30 },
  });
  const field = (k) => s.sections.flatMap((x) => x.fields).find((f) => f.key === k);
  field('specie').label = 'Specie';
  // effetti pronti con regole diverse nel 2024
  const preset = (id, changes) => Object.assign(s.effects.presets.find((p) => p.id === id), changes);
  preset('guida', { testo: 'Aggiungi 1d4 a ogni prova fatta con l\'abilità scelta al lancio.' }); // si sceglie un'abilità e vale per tutta la durata
  preset('ira', { rounds: 100, testo: 'Vantaggio alle prove e ai tiri salvezza su Forza, danni in più agli attacchi con Forza (secondo il livello) e resistenza ai danni contundenti, perforanti e taglienti. Niente incantesimi né concentrazione. Dura fino alla fine del tuo prossimo turno: per prolungarla ogni volta devi attaccare un nemico, fargli fare un tiro salvezza o usare un\'azione bonus.' });
  preset('attacco_sconsiderato', { testo: 'Vantaggio ai tiri per colpire con Forza fino all\'inizio del tuo prossimo turno, ma nel frattempo chi ti attacca ha vantaggio.' });
  preset('eroismo', { testo: 'Non puoi essere spaventato. All\'inizio di ogni tuo turno ottieni PF temporanei pari al modificatore da incantatore di chi lo ha lanciato.' });
  field('ispirazione').label = 'Ispirazione eroica';
  field('ispirazione').counterLabel = 'Ispirazioni eroiche multiple';
  s.sections.find((x) => x.id === 'privilegi_razza').title = 'Privilegi di specie{if(@specie == "", "", concat(" · ", @specie))}';
  s.sections.find((x) => x.id === 'privilegi_altri').title = 'Talenti (anche d\'origine) e altri privilegi';
  // maestria: la proprietà dell'arma che il personaggio padroneggia (es. Spinta, Rallentare)
  const atk = field('attacchi').columns;
  atk.splice(atk.findIndex((c) => c.key === 'danni') + 1, 0, { key: 'maestria', label: 'Maestria', type: 'text', width: 2 });
  // incantesimi con le tabelle 2024
  s.sections = s.sections.map((x) => { const m = /^magia(?:_(\d))?$/.exec(x.id); return m ? spellcasting(Number(m[1] || 1), '2024') : x; });
  return s;
})();

export const BUILTIN_SYSTEMS = [DND5E, DND2024, CYBERPUNK_RED];
