import test from 'node:test';
import assert from 'node:assert/strict';
import { controlerDossier, etatChamp, siretValide, tvaFrValide } from '../src/dossiers/checks.js';

const base = {
  societe: { type: 'pro', raisonSociale: 'MB AUTO', siret: '94075111800013', numeroTVA: 'FR51940751118', codePostal: '57100' },
  client: { type: 'particulier', nom: 'Dupont', prenom: 'Jean', codePostal: '57000' },
  vehicule: { immatriculation: 'AB-123-CD', vin: 'VF1CR1JBH44199545', marque: 'Renault', datePremiereImmat: '2010-10-29' },
  vente: { dateVente: '2026-12-07' }
};
const niveaux = (r) => r.filter((x) => x.niveau !== 'ok');

test('SIRET (clé de Luhn) et TVA FR (clé)', () => {
  assert.equal(tvaFrValide('FR51940751118'), true);
  assert.equal(tvaFrValide('FR52940751118'), false);
  assert.equal(siretValide('73282932000074'), true);
  assert.equal(siretValide('73282932000075'), false);
});

test('dossier correct : aucune alerte', () => {
  const r = controlerDossier({ ...base, societe: { ...base.societe, siret: '73282932000074' } });
  assert.deepEqual(niveaux(r), []);
});

test('formats : VIN, plaque, dates, code postal', () => {
  const r = controlerDossier({
    ...base,
    client: { ...base.client, codePostal: '570' },
    vehicule: { ...base.vehicule, vin: 'VF1CR1JBH4419954', immatriculation: 'XX', dateCertificat: '2009-01-01' },
    vente: { dateVente: '2009-01-01' }
  });
  const fields = r.map((x) => x.field);
  for (const f of ['vehicule.vin', 'vehicule.immatriculation', 'vehicule.dateCertificat', 'vente.dateVente', 'client.codePostal']) {
    assert.ok(fields.includes(f), f);
  }
  assert.ok(controlerDossier({ ...base, vehicule: { ...base.vehicule, vin: 'VF1CR1JBH4419954O' } }).some((x) => /I, O ou Q/.test(x.message)));
});

test('plaques anciennes (FNI) acceptées', () => {
  const r = controlerDossier({ ...base, vehicule: { ...base.vehicule, immatriculation: '1234 AB 57' } });
  assert.equal(r.some((x) => x.field === 'vehicule.immatriculation'), false);
});

test('concordance carte grise : champs identiques, différents, titulaire', () => {
  const lectures = { 'carte-grise': { vehicule: { marque: 'RENAULT', vin: 'VF1CR1JBH44199546', titulaire: 'MB AUTO SASU' } } };
  const r = controlerDossier(base, lectures);
  assert.ok(r.some((x) => x.niveau === 'ok' && /1 champ/.test(x.message)));
  assert.ok(r.some((x) => x.field === 'vehicule.vin' && /lu sur la carte grise/.test(x.message)));
  assert.ok(r.some((x) => x.niveau === 'ok' && /titulaire/.test(x.message)));
  assert.equal(etatChamp('marque', base.vehicule, lectures), 'ok');
  assert.equal(etatChamp('vin', base.vehicule, lectures), 'diff');
  assert.equal(etatChamp('couleur', base.vehicule, lectures), null);

  const autre = controlerDossier(base, { 'carte-grise': { vehicule: { titulaire: 'MARTIN PAUL' } } });
  assert.ok(autre.some((x) => x.field === 'societe.raisonSociale' && /MARTIN PAUL/.test(x.message)));
});

test('pièce d’identité et justificatif au nom d’un tiers', () => {
  const lectures = {
    cni: { client: { nom: 'DUPONT', prenom: 'Jean-Marc' } },
    domicile: { client: { nom: 'MARTIN', prenom: 'Paul', codePostal: '57100' } }
  };
  const r = controlerDossier(base, lectures);
  assert.ok(r.some((x) => x.field === 'client.prenom'));
  assert.ok(r.some((x) => /hébergeant/.test(x.message)));
  assert.ok(r.some((x) => x.field === 'client.codePostal'));
  assert.ok(r.some((x) => x.niveau === 'ok' && /pièce d’identité/.test(x.message)));
});
