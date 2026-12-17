import test from 'node:test';
import assert from 'node:assert/strict';
import { cadrer, emprise, lirePlaques, nettoyerMasque } from '../src/photos/calcul.js';

test('une plaque détectée revient au bon endroit de la photo, marge comprise', () => {
  const c = cadrer(1600, 1200, 640);
  assert.deepEqual(c, { echelle: 0.4, l: 640, h: 480, x: 0, y: 80 });
  // plaque de 400 à 800 px de large et de 900 à 1000 px de haut dans la photo
  const [z, ...reste] = lirePlaques([0, 160, 440, 320, 480, 0, 0.9, 0, 10, 100, 20, 110, 0, 0.05], c, 1600, 1200);
  assert.equal(reste.length, 0, 'score trop faible ignoré');
  assert.ok(z.x * 1600 < 400 && (z.x + z.l) * 1600 > 800);
  assert.ok(z.y * 1200 < 900 && (z.y + z.h) * 1200 > 1000);
  assert.ok(z.l * 1600 < 520, 'marge raisonnable');
});

test('une plaque au bord reste dans la photo', () => {
  const [z] = lirePlaques([0, 600, 520, 640, 560, 0, 0.9], cadrer(1600, 1200, 640), 1600, 1200);
  assert.ok(z.x + z.l <= 1 && z.y + z.h <= 1);
});

test('le masque garde le véhicule et retire les petits restes', () => {
  const cote = 40;
  const brut = new Float32Array(cote * cote);
  for (let y = 10; y < 30; y += 1) for (let x = 5; x < 35; x += 1) brut[y * cote + x] = 1;
  brut[2 * cote + 2] = 1;
  const { opacite, part } = nettoyerMasque(brut, cote);
  assert.equal(opacite[20 * cote + 20], 255);
  assert.equal(opacite[2 * cote + 2], 0);
  assert.ok(Math.abs(part - 600 / 1600) < 0.001);
  assert.deepEqual(emprise(opacite, cote), { x: 0.125, y: 0.25, l: 0.75, h: 0.5 });
});

test('image sans véhicule : pas d’emprise', () => {
  assert.equal(emprise(nettoyerMasque(new Float32Array(100), 10).opacite, 10), null);
});
