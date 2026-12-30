// Promemoria delle azioni in combattimento (D&D): cosa si può fare nel proprio turno, in breve e con
// parole nostre (non il testo dei manuali). Le regole del 2024 hanno qualche azione in più o diversa.

const COMMON = {
  attacco: ['Attacco', 'Fai un attacco con un\'arma o a mani nude. Con un privilegio come Attacco extra ne fai più di uno.'],
  scatto: ['Scatto', 'Per questo turno ti muovi in più quanto la tua velocità.'],
  disimpegno: ['Disimpegno', 'Per il resto del turno, muovendoti non provochi attacchi di opportunità.'],
  schivata: ['Schivata', 'Fino al tuo prossimo turno gli attacchi contro di te hanno svantaggio, se vedi chi attacca, e hai vantaggio ai tiri salvezza su Destrezza. Finisce se sei incapacitato.'],
  aiuto: ['Aiuto', 'Dai una mano a un alleato: ha vantaggio alla prossima prova del compito in cui lo aiuti, o al prossimo attacco contro un nemico vicino a te.'],
  nascondersi: ['Nascondersi', 'Prova di Destrezza (Furtività) per non farti vedere. Ti serve qualcosa dietro cui nasconderti.'],
  preparare: ['Preparare', 'Scegli cosa farai e cosa deve succedere perché tu lo faccia. Quando succede, agisci con la reazione (o non fai nulla).'],
};

const V2014 = [
  COMMON.attacco,
  ['Lanciare un incantesimo', 'Lanci un incantesimo che richiede 1 azione.'],
  COMMON.scatto, COMMON.disimpegno, COMMON.schivata, COMMON.aiuto, COMMON.nascondersi, COMMON.preparare,
  ['Cercare', 'Cerchi qualcosa con attenzione: di solito una prova di Saggezza (Percezione) o di Intelligenza (Indagare).'],
  ['Usare un oggetto', 'Usi un oggetto che richiede un\'azione, o interagisci con un secondo oggetto nello stesso turno.'],
];

const V2024 = [
  COMMON.attacco,
  ['Magia', 'Lanci un incantesimo che richiede 1 azione, oppure usi un oggetto magico o un privilegio magico.'],
  COMMON.scatto, COMMON.disimpegno, COMMON.schivata, COMMON.aiuto, COMMON.nascondersi,
  ['Influenzare', 'Provi a convincere o spaventare una creatura: di solito una prova di Carisma (o di Saggezza con gli animali).'],
  COMMON.preparare,
  ['Cercare', 'Cerchi qualcosa o capisci una situazione con una prova di Saggezza (Intuizione, Medicina, Percezione o Sopravvivenza).'],
  ['Studiare', 'Ricordi o ragioni su qualcosa con una prova di Intelligenza (Arcano, Indagare, Natura, Religione o Storia).'],
  ['Usare un oggetto', 'Usi un oggetto non magico che richiede un\'azione, o interagisci con un secondo oggetto nello stesso turno.'],
];

// oltre all'azione, nel turno
const EXTRA = [
  ['Movimento', 'Ti muovi fino alla tua velocità, anche in più tratti prima e dopo l\'azione.'],
  ['Azione bonus', 'Solo se un privilegio, un incantesimo o un oggetto te la dà. Una per turno.'],
  ['Reazione', 'Una per round, anche nel turno degli altri: per esempio un attacco di opportunità quando un nemico si allontana.'],
  ['Interagire con un oggetto', 'Una volta per turno, senza usare l\'azione: estrarre un\'arma, aprire una porta, raccogliere qualcosa.'],
  ['Parlare', 'Qualche parola o un gesto breve non costa nulla.'],
];

/** { actions, extra } per la scheda `sysId`: [nome, testo]. */
export const actionsFor = (sysId) => ({ actions: sysId === 'dnd2024' ? V2024 : V2014, extra: EXTRA });
