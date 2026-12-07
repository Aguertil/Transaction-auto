import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDocumentText } from '../src/services/documentOcr.js';

const TEXTE = `CERTIFICAT D'IMMATRICULATION
A AB-123-CD
B 29/10/2010
C.1 DUPONT JEAN
D.1 RENAULT
D.2 CR1JBH
D.3 CLIO
E VF1CR1JBH44199545
J.1 VP
P.3 ES
P.6 5
R NOIR`;

test('carte grise : titulaire (C.1), puissance fiscale (P.6) et énergie (P.3)', () => {
  const { vehicule } = parseDocumentText('carte-grise', TEXTE);
  assert.equal(vehicule.immatriculation, 'AB-123-CD');
  assert.equal(vehicule.vin, 'VF1CR1JBH44199545');
  assert.equal(vehicule.marque, 'RENAULT');
  assert.equal(vehicule.titulaire, 'DUPONT JEAN');
  assert.equal(vehicule.puissanceFiscale, '5');
  assert.equal(vehicule.energie, 'ES');
});
