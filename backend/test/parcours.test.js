import test from 'node:test';
import assert from 'node:assert/strict';
import { PARCOURS, PIECES, getParcours, initialDataForParcours } from '../src/services/parcours.js';

const KNOWN_DOCS = ['cerfa-cession', 'cerfa-mandat', 'cerfa-13750', 'bdc-mb', 'facture', 'contrat', 'garantie', 'notice', 'pv-livraison', 'quitus-fiscal'];

test('chaque parcours ne cite que des documents et pièces connus', () => {
  for (const p of PARCOURS) {
    for (const d of p.documents) assert.ok(KNOWN_DOCS.includes(d), `${p.id}: ${d}`);
    for (const piece of [...p.pieces, ...p.piecesOptionnelles]) assert.ok(PIECES[piece], `${p.id}: ${piece}`);
  }
});

test('garantie seulement pour un vendeur pro, quitus seulement pour un acheteur particulier', () => {
  for (const p of PARCOURS) {
    if (p.documents.includes('garantie') || p.documents.includes('notice')) assert.equal(p.vendeur, 'pro', p.id);
    if (p.documents.includes('quitus-fiscal')) assert.equal(p.acheteur, 'particulier', p.id);
  }
});

test('identifiants uniques et parcours inconnu = dossier libre', () => {
  assert.equal(new Set(PARCOURS.map((p) => p.id)).size, PARCOURS.length);
  assert.equal(getParcours('nimporte').id, 'libre');
});

test('données initiales : statut des parties et documents', () => {
  const d = initialDataForParcours('reprise');
  assert.equal(d.societe.type, 'particulier');
  assert.equal(d.client.type, 'pro');
  assert.ok(d.selectedDocuments.includes('cerfa-cession'));
});
