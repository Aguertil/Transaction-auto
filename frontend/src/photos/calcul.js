/** Calculs purs de l'outil photo (testés dans test/photos.test.js). */

/** Redimensionnement « boîte aux lettres » : l'image entière, centrée dans un carré. */
export function cadrer(largeur, hauteur, cote) {
  const echelle = Math.min(cote / largeur, cote / hauteur);
  const l = Math.round(largeur * echelle);
  const h = Math.round(hauteur * echelle);
  return { echelle, l, h, x: Math.floor((cote - l) / 2), y: Math.floor((cote - h) / 2) };
}

/**
 * Sortie du détecteur (7 nombres par plaque : lot, x1, y1, x2, y2, classe, score)
 * → zones en proportion de l'image (0 à 1), avec une marge pour ne laisser dépasser aucun caractère.
 */
export function lirePlaques(sortie, cadre, largeur, hauteur, seuil = 0.2) {
  const zones = [];
  for (let i = 0; i + 6 < sortie.length; i += 7) {
    if (sortie[i + 6] < seuil) continue;
    const px = (v) => (v - cadre.x) / cadre.echelle;
    const py = (v) => (v - cadre.y) / cadre.echelle;
    const [x1, y1, x2, y2] = [px(sortie[i + 1]), py(sortie[i + 2]), px(sortie[i + 3]), py(sortie[i + 4])];
    const [mx, my] = [(x2 - x1) * 0.12, (y2 - y1) * 0.2];
    const borne = (v) => Math.min(1, Math.max(0, v));
    const zone = { x: borne((x1 - mx) / largeur), y: borne((y1 - my) / hauteur) };
    zone.l = borne((x2 + mx) / largeur) - zone.x;
    zone.h = borne((y2 + my) / hauteur) - zone.y;
    if (zone.l > 0 && zone.h > 0) zones.push(zone);
  }
  return zones;
}

/**
 * Masque brut du détourage → opacité 0-255 : étalé sur toute l'échelle, contours raffermis,
 * et seules les grandes formes gardées (les petits restes du décor disparaissent).
 */
export function nettoyerMasque(brut, cote) {
  let min = Infinity;
  let max = -Infinity;
  for (const v of brut) { if (v < min) min = v; if (v > max) max = v; }
  const n = cote * cote;
  const opacite = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i += 1) {
    const v = Math.min(1, Math.max(0, ((brut[i] - min) / (max - min || 1) - 0.2) / 0.6));
    opacite[i] = v * v * (3 - 2 * v) * 255;
  }
  const forme = new Int32Array(n);
  const tailles = [0];
  const pile = [];
  for (let d = 0; d < n; d += 1) {
    if (opacite[d] < 24 || forme[d]) continue;
    const id = tailles.length;
    let taille = 0;
    pile.push(d);
    forme[d] = id;
    while (pile.length) {
      const p = pile.pop();
      taille += 1;
      const x = p % cote;
      for (const q of [x > 0 ? p - 1 : -1, x < cote - 1 ? p + 1 : -1, p - cote, p + cote]) {
        if (q >= 0 && q < n && !forme[q] && opacite[q] >= 24) { forme[q] = id; pile.push(q); }
      }
    }
    tailles.push(taille);
  }
  const grande = Math.max(...tailles);
  for (let i = 0; i < n; i += 1) if (forme[i] && tailles[forme[i]] < grande * 0.08) opacite[i] = 0;
  return { opacite, part: grande / n };
}

/** Rectangle occupé par le véhicule, en proportion de l'image. */
export function emprise(opacite, cote) {
  let [x1, y1, x2, y2] = [cote, cote, -1, -1];
  for (let i = 0; i < opacite.length; i += 1) {
    if (opacite[i] < 128) continue;
    const x = i % cote;
    const y = (i - x) / cote;
    if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
  }
  return x2 < 0 ? null : { x: x1 / cote, y: y1 / cote, l: (x2 - x1 + 1) / cote, h: (y2 - y1 + 1) / cote };
}
