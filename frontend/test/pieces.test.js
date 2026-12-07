import test from 'node:test';
import assert from 'node:assert/strict';
import { rangerPieces, appliquerAuFormulaire } from '../src/dossiers/pieces.js';

const doc = (type, champs = {}) => ({ type, champs: { societe: {}, client: {}, vehicule: {}, ...champs } });

test('chaque pièce reconnue est rangée dans la pièce du parcours', () => {
  const wanted = ['carte-grise', 'cni-acheteur', 'domicile-acheteur', 'permis-acheteur', 'controle-technique', 'non-gage', 'kbis-vendeur'];
  const r = rangerPieces(
    [doc('permis'), doc('carte-grise'), doc('cni'), doc('domicile'), doc('non-gage'), doc('autre')],
    { wanted }
  );
  assert.deepEqual(r.map((d) => d.pieceId), ['permis-acheteur', 'carte-grise', 'cni-acheteur', 'domicile-acheteur', 'non-gage', null]);
  assert.deepEqual(r.map((d) => d.section), [null, 'vehicule', 'client', 'client', null, null]);
});

test('vente entre particuliers : la CNI au nom du titulaire de la carte grise est celle du vendeur', () => {
  const wanted = ['carte-grise', 'cni-vendeur', 'cni-acheteur'];
  const r = rangerPieces(
    [
      doc('cni', { client: { nom: 'MARTIN' } }),
      doc('cni', { client: { nom: 'DURAND' } }),
      doc('carte-grise', { vehicule: { titulaire: 'DURAND PAUL' } })
    ],
    { wanted }
  );
  assert.equal(r[0].pieceId, 'cni-acheteur');
  assert.equal(r[1].pieceId, 'cni-vendeur');
  assert.equal(r[1].section, 'societe');
});

test('vente entre pros : le Kbis du garage reste côté vendeur, celui de l’acheteur va côté client', () => {
  const wanted = ['carte-grise', 'kbis-acheteur', 'non-gage'];
  const formData = { societe: { siret: '73282932000074' } };
  const r = rangerPieces(
    [doc('kbis', { societe: { siret: '73282932000074' } }), doc('kbis', { societe: { siret: '55210055400013', raisonSociale: 'AUTO SUD' } })],
    { wanted, formData }
  );
  assert.equal(r[0].section, 'societe');
  assert.equal(r[1].pieceId, 'kbis-acheteur');
  assert.equal(r[1].section, 'client');
  const fd = appliquerAuFormulaire({ societe: {}, client: { type: 'particulier' }, vehicule: {} }, r);
  assert.equal(fd.client.raisonSociale, 'AUTO SUD');
  assert.equal(fd.client.type, 'pro');
});

test('le justificatif de domicile passe après la CNI pour l’adresse', () => {
  const r = rangerPieces(
    [doc('domicile', { client: { adresse: '2 rue Neuve' } }), doc('cni', { client: { nom: 'MARTIN', adresse: '1 rue Ancienne' } })],
    { wanted: ['cni-acheteur', 'domicile-acheteur'] }
  );
  const fd = appliquerAuFormulaire({ societe: {}, client: {}, vehicule: {} }, r);
  assert.equal(fd.client.adresse, '2 rue Neuve');
  assert.equal(fd.client.nom, 'MARTIN');
});
