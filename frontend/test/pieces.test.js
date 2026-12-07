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

import { detecterTypeVente, basculerParties } from '../src/dossiers/pieces.js';

const cg = (nom, prenom = '') => doc('carte-grise', { vehicule: { immatriculation: 'AB-123-CD' }, titulaire: { nom, prenom, adresse: '3 rue du Pont', codePostal: '57000', ville: 'Metz' } });

test('détection : Kbis seul → vente garage à particulier', () => {
  const d = detecterTypeVente([cg('GARAGE TEST'), doc('kbis', { societe: { raisonSociale: 'GARAGE TEST', siret: '73282932000074' } }), doc('cni', { client: { nom: 'MARTIN' } })]);
  assert.equal(d.parcours, 'vente-pro-particulier');
});

test('détection : CNI au nom du titulaire, sans Kbis → vente entre particuliers', () => {
  const docs = [cg('DURAND', 'Paul'), doc('cni', { client: { nom: 'DURAND' } }), doc('cni', { client: { nom: 'MARTIN' } })];
  const d = detecterTypeVente(docs);
  assert.equal(d.parcours, 'vente-particuliers');
  const r = rangerPieces(docs, { wanted: ['carte-grise', 'cni-vendeur', 'cni-acheteur'], detection: d });
  assert.equal(r[1].pieceId, 'cni-vendeur');
  assert.equal(r[2].pieceId, 'cni-acheteur');
  const fd = appliquerAuFormulaire({ societe: { type: 'pro' }, client: {}, vehicule: {} }, r, { detection: d });
  assert.equal(fd.societe.type, 'particulier');
  assert.equal(fd.societe.nom, 'DURAND');
  assert.equal(fd.societe.adresse, '3 rue du Pont');
});

test('détection : CNI du titulaire + Kbis → reprise par le garage', () => {
  const docs = [cg('DURAND', 'Paul'), doc('cni', { client: { nom: 'DURAND' } }), doc('kbis', { societe: { raisonSociale: 'GARAGE TEST', siret: '73282932000074' } })];
  const d = detecterTypeVente(docs, { formData: { societe: { type: 'pro', siret: '73282932000074' } } });
  assert.equal(d.parcours, 'reprise');
  const avant = { societe: { type: 'pro', raisonSociale: 'GARAGE TEST', siret: '73282932000074', ville: 'Thionville' }, client: { type: 'particulier' }, vehicule: {} };
  const fd = basculerParties(avant, d);
  assert.equal(fd.client.raisonSociale, 'GARAGE TEST');
  assert.equal(fd.societe.raisonSociale, '');
});

test('détection : deux Kbis → vente entre professionnels', () => {
  const d = detecterTypeVente(
    [doc('kbis', { societe: { raisonSociale: 'GARAGE TEST', siret: '73282932000074' } }), doc('kbis', { societe: { raisonSociale: 'AUTO SUD', siret: '55210055400013' } })],
    { formData: { societe: { type: 'pro', siret: '73282932000074' } } }
  );
  assert.equal(d.parcours, 'vente-pro-pro');
});

test('détection : pièces insuffisantes → rien n’est changé', () => {
  assert.equal(detecterTypeVente([cg('DURAND'), doc('permis')]), null);
});

test('contrôle technique : le kilométrage remplit le champ vide', () => {
  const fd = appliquerAuFormulaire({ societe: {}, client: {}, vehicule: {} }, [{ type: 'controle-technique', champs: { vehicule: { kilometrage: '84500' } } }]);
  assert.equal(fd.vehicule.kilometrage, '84500');
});

test('carte grise au nom du garage et CNI de l’acheteur : vente pro à particulier', () => {
  const cg = { type: 'carte-grise', champs: { vehicule: { titulaire: 'MB AUTO' }, titulaire: { nom: 'MB AUTO' } } };
  const cni = { type: 'cni', champs: { client: { nom: 'HAMMOUCHAN', prenom: 'Ilhame' } } };
  const d = detecterTypeVente([cg, cni], { formData: { societe: { type: 'pro', raisonSociale: 'MB AUTO' } } });
  assert.equal(d.parcours, 'vente-pro-particulier');
  assert.equal(d.roles.get(cni), 'acheteur');
});

test('carte grise étrangère : ses champs remplissent le véhicule', () => {
  const cg = { type: 'cg-etrangere', champs: { vehicule: { marque: 'BMW', vin: 'WBA123' } } };
  const [r] = rangerPieces([cg], { wanted: ['cg-etrangere'] });
  assert.equal(r.section, 'vehicule');
  r.champs.titulaire = { nom: 'MÜLLER', prenom: 'Hans', adresse: 'Hauptstraße 5', codePostal: '80331', ville: 'München', pays: 'Allemagne' };
  const garage = { type: 'pro', raisonSociale: 'MB AUTO', siret: '12345678900011', numeroTVA: 'FR11123456789', adresse: '80 rue de Gandrange', codePostal: '57185', ville: 'Vitry-sur-Orne' };
  const detection = detecterTypeVente([r], { formData: { societe: garage } });
  assert.equal(detection.parcours, 'import-ue');
  assert.equal(detection.vendeur, 'particulier');
  const base = basculerParties({ societe: garage, client: {}, vehicule: {}, vendeurUE: {} }, detection);
  const fd = appliquerAuFormulaire(base, [r], { detection });
  assert.equal(fd.vehicule.marque, 'BMW');
  // Le titulaire allemand est le vendeur particulier
  assert.equal(fd.societe.type, 'particulier');
  assert.equal(fd.societe.nom, 'MÜLLER');
  assert.equal(fd.societe.prenom, 'Hans');
  assert.equal(fd.societe.ville, 'München');
  assert.equal(fd.societe.raisonSociale, '');
  // La partie « Vendeur UE » du quitus n'est pas remplie avec le particulier
  assert.deepEqual(fd.vendeurUE, {});
});
