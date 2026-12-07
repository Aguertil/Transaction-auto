import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStatut, missingFields, dossierTitle } from '../src/services/dossierStatus.js';

const complet = {
  societe: { type: 'pro', raisonSociale: 'MB AUTO', adresse: '1 rue X' },
  client: { type: 'particulier', nom: 'Dupont', prenom: 'Jean', adresse: '2 rue Y', codePostal: '57100', ville: 'THIONVILLE' },
  vehicule: { immatriculation: 'AB-123-CD', vin: 'VF1CR1JBH44199545', marque: 'RENAULT', modele: 'CLIO' },
  vente: { dateVente: '2026-12-07', prixTTC: '5900', lieuSignature: 'METZ' }
};

test('dossier vide : à compléter, avec la liste des manques', () => {
  assert.equal(computeStatut({}), 'a-completer');
  assert.ok(missingFields({}).length >= 6);
});

test('dossier complet : prêt, puis généré, puis statut manuel prioritaire', () => {
  assert.deepEqual(missingFields(complet), []);
  assert.equal(computeStatut(complet), 'pret');
  assert.equal(computeStatut({ ...complet, generations: [{ at: new Date() }] }), 'genere');
  assert.equal(computeStatut({ ...complet, generations: [{}], statutManuel: 'termine' }), 'termine');
});

test('acheteur pro : raison sociale demandée au lieu du nom', () => {
  const d = { ...complet, client: { type: 'pro', adresse: 'x' } };
  assert.ok(missingFields(d).some((m) => m.field === 'raisonSociale' && m.section === 'client'));
});

test('titre lisible', () => {
  const t = dossierTitle(complet);
  assert.equal(t.acheteur, 'DUPONT JEAN');
  assert.equal(t.immatriculation, 'AB-123-CD');
  assert.equal(dossierTitle({}).vehicule, 'Véhicule à renseigner');
});
