// Persistenza in localStorage + import/export JSON.
import { BUILTIN_SYSTEMS } from './systems.js';
import { dropEntry } from './combat.js';
import { valuesSnapshot, isUntouched, upgradeSpells, allFields } from './engine.js';
import { uid } from './ui.js';
import { t } from './i18n.js';

const KEY = 'gdr-schede/v1';
export const FORMAT = 'gdr-schede';
export const FORMAT_VERSION = 1;

const empty = () => ({ version: 1, characters: [], settings: { theme: 'auto' } });

let firstRun = false; // niente di salvato in questo browser: è il primo avvio
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    firstRun = !s;
    if (s && s.version === 1) {
      const st = { ...empty(), ...s };
      st.characters.forEach((c) => upgradeSpells(c.values));
      return st;
    }
  } catch { /* storage non disponibile o dati corrotti */ }
  return empty();
}

// Gruppi: i personaggi degli altri (js/views/party.js), in una chiave a parte così non toccano mai i propri.
// Ogni gruppo: { id, name, game, characters, notes: { idPersonaggio: testo }, pf: { idPersonaggio: PF segnati }, combat };
// note e PF di chi conduce stanno fuori dai personaggi, così un file aggiornato non cancella le note. game è il `theme` delle schede che accetta (fantasy = D&D 5e e 5.5, cyber).
const PARTY_KEY = 'gdr-schede/gruppo';
const themeOf = (c) => BUILTIN_SYSTEMS.find((s) => s.id === c?.systemId)?.theme;
function loadParties() {
  let p;
  try { p = JSON.parse(localStorage.getItem(PARTY_KEY)); } catch { /* vuoto o rovinato */ }
  if (!Array.isArray(p)) return [];
  const loose = p.filter((x) => x && !Array.isArray(x.characters)); // prima versione: un solo gruppo, senza gioco
  const groups = p.filter((x) => x && Array.isArray(x.characters));
  for (const [game, name] of [['fantasy', 'D&D'], ['cyber', 'Cyberpunk RED']]) {
    const characters = loose.filter((c) => themeOf(c) === game);
    if (characters.length) groups.push({ id: `g_${game}`, name, game, characters });
  }
  return groups;
}
let parties = loadParties();
function saveParties(next) { // se non c'è spazio resta tutto com'era
  try {
    if (next.length) localStorage.setItem(PARTY_KEY, JSON.stringify(next)); else localStorage.removeItem(PARTY_KEY);
  } catch { throw new Error(t('Impossibile salvare: spazio di archiviazione esaurito o non disponibile.')); }
  parties = next;
}
const patchParty = (id, patch) => saveParties(parties.map((g) => (g.id === id ? { ...g, ...patch, updatedAt: Date.now() } : g)));
const without = (map, ids) => Object.fromEntries(Object.entries(map || {}).filter(([k]) => !ids.includes(k)));
/** Un personaggio preso da un file, pronto per un gruppo. */
function partyCharacter(src, sys) {
  const c = structuredClone(src);
  c.id = String(c.id);
  c.name = String(c.name || '').trim() || t('Senza nome');
  c.values = upgradeSpells(c.values && typeof c.values === 'object' ? c.values : {});
  delete c.fresh; delete c.pinned;
  // il ritratto dev'essere dentro il file: niente indirizzi di altri siti
  for (const f of allFields(sys)) if (f.type === 'image' && !/^data:image\//.test(c.values[f.key] || '')) delete c.values[f.key];
  return c;
}

let state = load();
/** Personaggi che si possono fissare in cima. */
export const MAX_PINNED = 3;
const pinnedCount = () => state.characters.filter((c) => c.pinned).length;
// fissati prima che ci fosse il limite: restano i modificati per ultimi
state.characters.filter((c) => c.pinned).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(MAX_PINNED).forEach((c) => { delete c.pinned; });
let timer = null;
const listeners = new Set();
// personaggi nuovi creati o aperti in questa scheda del browser: solo questi si eliminano se restano vuoti,
// perché quelli di un'altra scheda potrebbero essere ancora aperti lì (dopo un giorno si considerano abbandonati)
const freshHere = new Set();
const FRESH_MAX = 24 * 60 * 60 * 1000;

function flush() {
  if (!timer) return; // niente da salvare
  clearTimeout(timer);
  timer = null;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    listeners.forEach((fn) => fn({ type: 'error', error: t('Impossibile salvare: spazio di archiviazione esaurito o non disponibile. Esporta un backup.') }));
  }
}
function persist() {
  clearTimeout(timer);
  timer = setTimeout(flush, 300);
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
// Modifiche fatte in un'altra scheda del browser: ricarica lo stato.
addEventListener('storage', (e) => {
  if (e.key === PARTY_KEY) { parties = loadParties(); listeners.forEach((fn) => fn({ type: 'external', party: true })); return; }
  if (e.key !== KEY || timer) return;
  state = load();
  listeners.forEach((fn) => fn({ type: 'external' }));
});

const now = () => Date.now();
const clone = (o) => structuredClone(o);

export const store = {
  onEvent(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  flush,

  // ---- introduzione del primo avvio (welcome.js): `intro` resta segnato finché non si chiude,
  // così ricompare se la pagina si ricarica o si ridisegna cambiando lingua
  needsIntro() { return !state.characters.length && (firstRun || !!state.settings?.intro); },
  startIntro() { this.setSetting('intro', true); },
  endIntro() { firstRun = false; this.setSetting('intro', undefined); },

  // ---- schede ---------------------------------------------------------
  // Si usano solo le schede incluse nell'app (D&D 5e e Generico): niente modelli personalizzati.
  systems() { return [...BUILTIN_SYSTEMS]; },
  system(id) { return BUILTIN_SYSTEMS.find((s) => s.id === id) || null; },

  // ---- personaggi ----------------------------------------------------
  /** Chi usa i file dell'archivio immagini: i personaggi e l'elenco degli sfondi caricati (per la pulizia). */
  fileOwners() { return [...state.characters, ...parties.flatMap((g) => g.characters), { values: state.settings?.sfondi || [] }]; },
  // prima i personaggi fissati in cima, poi gli altri; dentro ciascun gruppo i più recenti
  characters() { return [...state.characters].sort((a, b) => (!!b.pinned - !!a.pinned) || (b.updatedAt || 0) - (a.updatedAt || 0)); },

  /** Fissa o sgancia un personaggio in cima alla lista (senza cambiarne la data di modifica).
   *  Restituisce false se ce ne sono già MAX_PINNED. */
  setPinned(id, pinned) {
    const c = this.character(id);
    if (!c) return false;
    if (pinned && !c.pinned && pinnedCount() >= MAX_PINNED) return false;
    if (pinned) c.pinned = true; else delete c.pinned;
    persist();
    return true;
  },
  character(id) { return state.characters.find((c) => c.id === id) || null; },

  createCharacter(systemId, name) {
    const c = { id: `p_${uid()}`, name: name || t('Nuovo personaggio'), systemId, values: {}, createdAt: now(), updatedAt: now() };
    state.characters.push(c);
    persist();
    return c;
  },

  updateCharacter(id, patch) {
    const c = this.character(id);
    if (!c) return null;
    Object.assign(c, patch, { updatedAt: now() });
    persist();
    return c;
  },

  setValue(id, key, value) {
    const c = this.character(id);
    if (!c) return;
    if (value === undefined) delete c.values[key]; else c.values[key] = value;
    c.updatedAt = now();
    persist();
  },

  // ---- personaggi appena creati e lasciati vuoti -------------------------
  // Un personaggio nuovo viene "segnato" con com'era alla creazione: se lo lasci senza
  // cambiare niente (nome, valori), uscendo dalla scheda viene eliminato.
  markFresh(id) {
    const c = this.character(id);
    if (!c) return;
    freshHere.add(id);
    c.fresh = { name: c.name, values: valuesSnapshot(c.values) };
    persist();
  },
  /** Elimina i personaggi nuovi di questa scheda del browser rimasti intatti (tranne `exceptId`, quello aperto); toglie il segno agli altri. Restituisce quanti ne ha eliminati. */
  cleanupFresh(exceptId) {
    let removed = 0, changed = false;
    if (exceptId) freshHere.add(exceptId);
    for (const c of [...state.characters]) {
      if (!c.fresh || c.id === exceptId) continue;
      if (!freshHere.has(c.id) && now() - (c.createdAt || 0) < FRESH_MAX) continue; // è di un'altra scheda del browser
      if (isUntouched(c)) { state.characters = state.characters.filter((x) => x !== c); removed++; } else delete c.fresh;
      changed = true;
    }
    if (changed) persist();
    return removed;
  },

  duplicateCharacter(id) {
    const src = this.character(id);
    if (!src) return null;
    const c = { ...clone(src), id: `p_${uid()}`, name: `${src.name} (${t('copia')})`, createdAt: now(), updatedAt: now() };
    delete c.fresh; delete c.pinned;
    state.characters.push(c);
    persist();
    return c;
  },

  deleteCharacter(id) {
    state.characters = state.characters.filter((c) => c.id !== id);
    persist();
  },

  // ---- impostazioni --------------------------------------------------
  setting(k) { return state.settings?.[k]; },
  setSetting(k, v) { state.settings = { ...state.settings, [k]: v }; persist(); },

  // ---- export --------------------------------------------------------
  exportCharacter(id) {
    const c = this.character(id);
    const character = clone(c);
    delete character.fresh;
    return { format: FORMAT, formatVersion: FORMAT_VERSION, type: 'character', exportedAt: new Date().toISOString(), character };
  },
  exportAll() {
    return { format: FORMAT, formatVersion: FORMAT_VERSION, type: 'backup', exportedAt: new Date().toISOString(), characters: clone(state.characters).map(({ fresh, ...c }) => c), parties: clone(parties), settings: clone(state.settings) };
  },

  // ---- import --------------------------------------------------------
  /** Importa un personaggio o un backup. Eventuali modelli contenuti nei file vengono ignorati. */
  importData(data) {
    if (!data || typeof data !== 'object') throw new Error(t('File non valido'));
    if (data.format !== FORMAT) throw new Error(t('Questo file non è stato esportato da RPG Sheets'));
    if (data.type === 'system') throw new Error(t('Questo file contiene un modello di scheda: si possono importare solo personaggi e backup.'));

    const report = { characters: 0, parties: 0, warnings: [] };
    const importCharacter = (ch) => {
      const c = clone(ch);
      if (!this.system(c.systemId)) report.warnings.push(t('"{nome}": usa un modello di scheda non disponibile ({id})', { nome: c.name, id: c.systemId }));
      if (!c.id || this.character(c.id)) c.id = `p_${uid()}`;
      c.values = upgradeSpells(c.values || {});
      delete c.fresh;
      if (c.pinned && pinnedCount() >= MAX_PINNED) delete c.pinned;
      c.updatedAt = now();
      state.characters.push(c);
      report.characters++;
    };

    if (data.type === 'character') importCharacter(data.character);
    else if (data.type === 'backup') {
      (data.characters || []).forEach(importCharacter);
      // sfondo caricato dall'utente: si prende dal backup solo se qui non ce n'è già uno (uno solo alla volta)
      const more = (!state.settings?.sfondi?.length && Array.isArray(data.settings?.sfondi) ? data.settings.sfondi : [])
        .filter((b) => /^img:[\w-]+$/.test(b?.background))
        .slice(0, 1)
        .map((b) => ({ background: b.background, nome: String(b.nome || '') }));
      if (more.length) state.settings = { ...state.settings, sfondi: more };
      try { report.parties = this.importParties(data.parties); } catch (e) { report.warnings.push(e.message); }
    }
    else throw new Error(t('Tipo di file sconosciuto: {tipo}', { tipo: data.type }));

    persist();
    return report;
  },

  // ---- gruppi (personaggi degli altri, in sola lettura) ---------------------
  parties() { return parties; },
  party(id) { return parties.find((g) => g.id === id) || null; },
  createParty(name, game) {
    const g = { id: `g_${uid()}`, name, game, characters: [], createdAt: now(), updatedAt: now() };
    saveParties([...parties, g]);
    return g;
  },
  /** Cambia una parte del gruppo (note, scontro…). */
  updateParty(id, patch) { patchParty(id, patch); },
  /** Gruppi di un backup: quelli che ci sono già restano come sono. Restituisce quanti ne aggiunge. */
  importParties(list) {
    const fresh = (Array.isArray(list) ? list : [])
      .filter((g) => g && g.id && !this.party(String(g.id)) && ['fantasy', 'cyber'].includes(g.game) && Array.isArray(g.characters))
      .map((g) => {
        const characters = g.characters.filter((c) => c?.id && themeOf(c) === g.game).map((c) => partyCharacter(c, this.system(c.systemId)));
        const mine = (map, ok) => Object.fromEntries(Object.entries(map || {}).filter(([k, v]) => ok(v) && characters.some((c) => c.id === k)));
        return { id: String(g.id), name: String(g.name || t('Gruppo')).slice(0, 60), game: g.game, characters,
          notes: mine(g.notes, (v) => typeof v === 'string'), pf: mine(g.pf, Number.isFinite), createdAt: Number(g.createdAt) || now(), updatedAt: now() };
      });
    if (fresh.length) saveParties([...parties, ...fresh]);
    return fresh.length;
  },
  renameParty(id, name) { patchParty(id, { name }); },
  deleteParty(id) { saveParties(parties.filter((g) => g.id !== id)); },
  /**
   * Aggiunge a un gruppo i personaggi di un file. Lo stesso personaggio (stesso id) viene sostituito, ma non
   * da una versione più vecchia (`older`); quelli di un altro gioco non entrano (`other`).
   */
  addToParty(gid, data) {
    const group = this.party(gid);
    if (!group || !data || typeof data !== 'object') throw new Error(t('File non valido'));
    if (data.format !== FORMAT) throw new Error(t('Questo file non è stato esportato da RPG Sheets'));
    const list = (data.type === 'character' ? [data.character] : data.type === 'backup' ? data.characters || [] : [])
      .filter((c) => c && typeof c === 'object' && c.id);
    if (!list.length) throw new Error(t('Nel file non ci sono personaggi'));
    const r = { added: 0, updated: 0, older: [], other: [] };
    const next = [...group.characters];
    const fresh = []; // aggiornati: valgono i PF del file nuovo
    for (const src of list) {
      const c = { ...src, name: String(src.name || '').trim() || t('Senza nome') };
      const sys = this.system(c.systemId);
      if (!sys) throw new Error(t('"{nome}": usa un modello di scheda non disponibile ({id})', { nome: c.name, id: String(c.systemId) }));
      if (sys.theme !== group.game) { r.other.push(c.name); continue; }
      const ready = partyCharacter(c, sys);
      c.id = ready.id;
      const i = next.findIndex((x) => x.id === c.id);
      if (i < 0) { next.push(ready); r.added++; }
      else if ((c.updatedAt || 0) < (next[i].updatedAt || 0)) r.older.push(c.name);
      else { next[i] = ready; fresh.push(c.id); r.updated++; }
    }
    if (r.added || r.updated) patchParty(gid, { characters: next.sort((a, b) => a.name.localeCompare(b.name)), pf: without(group.pf, fresh) });
    return r;
  },
  removeFromParty(gid, id) {
    const g = this.party(gid);
    patchParty(gid, { characters: g.characters.filter((c) => c.id !== id), notes: without(g.notes, [id]), pf: without(g.pf, [id]), combat: g.combat && dropEntry(g.combat, id) });
  },

  _reset() { parties = []; state = empty(); persist(); flush(); },
};
