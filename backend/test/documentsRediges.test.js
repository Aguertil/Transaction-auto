import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFParse } from 'pdf-parse';
import { generateSingleDocument } from '../src/services/documentGenerator.js';
import { formatKm, formatSiret } from '../src/services/pdfMiseEnPage.js';

const base = () => ({
  societe: { type: 'pro', raisonSociale: 'GARAGE TEST', siret: '73282932000074', adresse: '1 rue A', codePostal: '57100', ville: 'Thionville' },
  client: { type: 'particulier', nom: 'MARTIN', prenom: 'Léa', adresse: '8 rue B', codePostal: '57000', ville: 'Metz' },
  vehicule: { marque: 'PEUGEOT', modele: '308', immatriculation: 'GH-456-JK', vin: 'VF3LBHNZ6JS123456', datePremiereImmat: '2018-05-02', kilometrage: '84500' },
  vente: { dateVente: '2026-12-07', dateSignature: '2026-12-07', lieuSignature: 'Thionville', prixTTC: '12490', modePaiement: 'Virement' },
  options: { selectedDocuments: [] }
});

async function texte(type, data) {
  const parser = new PDFParse({ data: await generateSingleDocument(type, data) });
  const { text, total } = await parser.getText();
  await parser.destroy();
  return { text: text.replace(/\s+/g, ' '), pages: total };
}

test('mise en forme du kilométrage et du SIRET', () => {
  assert.equal(formatKm('84500'), '84 500 km');
  assert.equal(formatKm(''), '');
  assert.equal(formatSiret('73282932000074'), '732 829 320 00074');
});

test('contrat pro → particulier : garantie légale de 2 ans, présomption de 12 mois, sur une page', async () => {
  const { text, pages } = await texte('contrat', base());
  assert.match(text, /pendant deux ans à compter de la délivrance/);
  assert.match(text, /douze premiers mois/);
  assert.doesNotMatch(text, /garantie légale de conformité de 12 mois/);
  assert.match(text, /84 500 km/);
  assert.equal(pages, 1);
});

test('contrat entre particuliers : seulement la garantie des vices cachés', async () => {
  const data = base();
  data.societe = { type: 'particulier', nom: 'DURAND', prenom: 'Paul', adresse: '2 rue C', codePostal: '57000', ville: 'Metz' };
  const { text } = await texte('contrat', data);
  assert.match(text, /n'est pas tenu de la garantie légale de conformité/);
  assert.doesNotMatch(text, /garantie commerciale de trois mois/);
});

test('garantie commerciale : signatures à la fin, encadré légal, prix et durée', async () => {
  const { text } = await texte('garantie', base());
  assert.match(text, /du 07\/12\/2026 au 06\/03\/2027 inclus/);
  assert.match(text, /sans supplément/);
  assert.match(text, /sans préjudice de la garantie légale de conformité/);
  assert.match(text, /amende civile d'un montant maximal de 300 000 euros/);
  assert.ok(text.lastIndexOf('Le bénéficiaire') > text.indexOf('Exclusions'.toUpperCase()));
});

test('notice : plus de « 12 mois » comme durée de la garantie', async () => {
  const { text } = await texte('notice', base());
  assert.doesNotMatch(text, /Durée: 12 mois/);
  assert.match(text, /délai de deux ans à compter de la délivrance/);
});

test('bon de commande : numéro propre, pas de « vendu en l’état »', async () => {
  const data = base();
  data.vente.numeroFacture = 'F-2026-0142';
  const { text, pages } = await texte('bdc-mb', data);
  assert.match(text, /N° BC-2026-0142/);
  assert.doesNotMatch(text, /vendu en l'état/);
  assert.equal(pages, 1);
});

test('procès-verbal de livraison sur une page', async () => {
  const { text, pages } = await texte('pv-livraison', base());
  assert.match(text, /sous réserve des observations/);
  assert.equal(pages, 1);
});
