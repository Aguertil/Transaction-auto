import test from 'node:test';
import assert from 'node:assert/strict';
import { calculerPrixCarteGrise, regionDuCodePostal, ageEnAnnees, REGIONS } from '../src/content/tarifsCarteGrise.js';

const LE = new Date('2026-12-07');

test('code postal → région (métropole, Corse, outre-mer)', () => {
  assert.equal(regionDuCodePostal('57100').id, 'ge');
  assert.equal(regionDuCodePostal('75011').id, 'idf');
  assert.equal(regionDuCodePostal('20000').id, 'cor');
  assert.equal(regionDuCodePostal('97400').id, 'reu');
  assert.equal(regionDuCodePostal('5710'), null);
});

test('chaque département de métropole a une seule région', () => {
  const deps = REGIONS.flatMap((r) => r.deps);
  assert.equal(new Set(deps).size, deps.length);
  for (let d = 1; d <= 95; d += 1) {
    if (d === 20) continue;
    assert.ok(deps.includes(String(d).padStart(2, '0')), `département ${d}`);
  }
});

test('voiture de 5 CV en Grand Est, moins de 10 ans', () => {
  const r = calculerPrixCarteGrise({ regionId: 'ge', puissanceFiscale: 5, datePremiereImmat: '2020-06-01', le: LE });
  assert.equal(r.taxeRegionale, 300);
  assert.equal(r.total, 313.76);
});

test('plus de 10 ans : moitié prix ; Île-de-France 7 CV', () => {
  const r = calculerPrixCarteGrise({ regionId: 'idf', puissanceFiscale: 7, datePremiereImmat: '2010-10-29', le: LE });
  assert.equal(r.taxeRegionale, 241.33);
  assert.equal(ageEnAnnees('2016-12-08', LE), 9);
  assert.equal(ageEnAnnees('2016-12-07', LE), 10);
});

test('électrique : réduction seulement en Hauts-de-France ; moto moitié prix', () => {
  assert.equal(calculerPrixCarteGrise({ regionId: 'hdf', puissanceFiscale: 4, electrique: true, le: LE }).taxeRegionale, 86);
  assert.equal(calculerPrixCarteGrise({ regionId: 'ara', puissanceFiscale: 4, electrique: true, le: LE }).taxeRegionale, 172);
  assert.equal(calculerPrixCarteGrise({ regionId: 'ge', puissanceFiscale: 4, type: 'moto', le: LE }).taxeRegionale, 120);
});

test('entrées invalides', () => {
  assert.equal(calculerPrixCarteGrise({ regionId: 'xx', puissanceFiscale: 5 }), null);
  assert.equal(calculerPrixCarteGrise({ regionId: 'ge', puissanceFiscale: 0 }), null);
});
