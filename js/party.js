// Riepilogo dei personaggi per chi conduce il gioco: da una scheda ai pochi valori che servono
// a vederli tutti insieme. Solo lettura e nessun calcolo nuovo: sono i numeri della scheda
// (le percezioni "passive" sono 10 + il bonus, come nella scheda).
import { Engine, allFields } from './engine.js';
import { t, tValues } from './i18n.js';

const signed = (n) => (n >= 0 ? `+${n}` : `−${-n}`);

/**
 * { sub, groups: [{ title, note?, items: [{ label, text, num }] }], texts: [{ label, text }] }
 * Due personaggi con lo stesso gioco hanno sempre gli stessi gruppi e le stesse voci (per la tabella).
 * `plain` toglie la formattazione dai testi (richtext.js, che nei test non si può caricare).
 */
export function partySummary(sys, values, plain = String) {
  const e = new Engine(sys, values || {});
  const fields = new Map(allFields(sys).map((f) => [f.key, f]));
  const get = (name) => { const r = e.safe(() => e.resolve(name)); return r.ok ? r.value : null; };
  const name = (key) => t(fields.get(key)?.label || key).replace(/\s*\([^()]*\)$/, ''); // "Percezione (Sag)" → "Percezione"
  const item = (label, v, fmt = String) => {
    const s = v === null || v === undefined ? '' : String(v).trim();
    const num = s !== '' && Number.isFinite(Number(s)) ? Number(s) : null;
    return { label, text: s === '' ? '—' : num === null ? s : fmt(num), num };
  };
  const val = (key, fmt, label) => item(label || name(key), get(key), fmt);
  const text = (key) => ({ label: name(key), text: plain(values?.[key] || '') });

  if (fields.has('ca')) { // D&D
    const n = values?.multiclasse ? Math.min(4, Math.max(2, Number(values.n_classi) || 2)) : 1;
    const sfx = Array.from({ length: n }, (_, i) => (i ? `_${i + 1}` : ''));
    const classes = sfx.map((x) => String(values?.[`classe${x}`] ?? '').trim()).filter(Boolean).map((x) => tValues(x));
    // ladri e guerrieri lanciano solo con certe sottoclassi: senza incantesimi nell'elenco, niente CD
    const casts = (x) => (Number(get(`liv_inc${x}`)) > 0 && !/^(Ladro|Guerriero)$/.test(values?.[`classe${x}`] || '')) || (Array.isArray(values?.[`incantesimi${x}`]) && values[`incantesimi${x}`].length > 0);
    const dcs = [...new Set(sfx.filter(casts).map((x) => get(`cd_inc${x}`)).filter((v) => v !== null))];
    const passive = (key, label) => { const v = get(key); return item(label, v === null ? null : 10 + Number(v)); };
    const skills = allFields(sys).filter((f) => f.type === 'skill' && !f.key.startsWith('ts_') && Number(values?.[f.key]) > 0);
    return {
      sub: [classes.join(' / '), `${t('Livello')} ${get('livello_tot') ?? ''}`].filter(Boolean).join(' · '),
      groups: [
        { title: t('In gioco'), items: [val('ca'), val('pf_max', String, t('PF massimi')), val('velocita'), val('iniziativa', signed),
          val('perc_passiva'), passive('indagare', t('Indagare passiva')), passive('intuizione', t('Intuizione passiva')),
          { label: t('CD incantesimi'), text: dcs.join(' / ') || '—', num: dcs.length ? Math.max(...dcs) : null }] },
        { title: t('Tiri salvezza'), items: ['for', 'des', 'cos', 'int', 'sag', 'car'].map((k) => val(`ts_${k}`, signed)) },
      ],
      texts: [text('lingue'), text('comp_strumenti'),
        { label: t('Abilità con competenza'), text: skills.map((f) => `${name(f.key)} ${signed(Number(get(f.key)) || 0)}`).join(', ') }],
    };
  }
  // Cyberpunk RED
  const ware = (Array.isArray(values?.cyberware) ? values.cyberware : []).map((r) => String(r?.nome || '').trim()).filter(Boolean);
  return {
    sub: [tValues(String(values?.ruolo || '').trim()), `${t('Rango')} ${get('rango') ?? ''}`].filter(Boolean).join(' · '),
    groups: [
      { title: t('In gioco'), items: [val('pf_max', String, t('PF massimi')), val('sp_testa_max', String, t('SP testa')), val('sp_corpo_max', String, t('SP corpo')),
        val('movimento'), val('iniziativa'), val('ts_morte')] },
      { title: t('Statistiche'), items: ['int', 'rif', 'des', 'tec', 'fre', 'vol', 'fort', 'mov', 'cor', 'emp'].map((k) => val(k)) },
      { title: t('Abilità'), items: ['percezione', 'percezione_umana', 'concentrazione', 'furtivita', 'schivare', 'persuasione'].map((k) => val(k)) },
    ],
    texts: [{ label: t('Cyberware'), text: ware.join(', ') }],
  };
}

/** Il valore più alto di ogni colonna, da evidenziare: solo se non è uguale per tutti. */
export function bestOf(items) {
  const nums = items.map((x) => x.num).filter((x) => x !== null);
  const max = Math.max(...nums);
  return nums.length > 1 && nums.some((x) => x !== max) ? max : null;
}
