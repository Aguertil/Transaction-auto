/** Dessin final d'une photo : plaques cachées, puis décor éventuel. */
import { emprise } from './calcul.js';

export const DECORS = {
  aucun: null,
  studio: { haut: '#f4f6f7', milieu: '#dfe4e7', sol: '#c9d0d4' },
  blanc: { haut: '#ffffff', milieu: '#ffffff', sol: '#ffffff' },
  sombre: { haut: '#3a444b', milieu: '#263037', sol: '#171e23' }
};

const toile = (l, h) => Object.assign(document.createElement('canvas'), { width: l, height: h });

function cacher(ctx, source, zone, mode) {
  const { width: L, height: H } = ctx.canvas;
  const [x, y, l, h] = [Math.floor(zone.x * L), Math.floor(zone.y * H), Math.ceil(zone.l * L), Math.ceil(zone.h * H)];
  if (l < 2 || h < 2) return;
  if (mode === 'masquer') {
    ctx.fillStyle = '#e9edef';
    ctx.fillRect(x, y, l, h);
    ctx.strokeStyle = '#9aa6ad';
    ctx.lineWidth = Math.max(1, h * 0.04);
    ctx.strokeRect(x + ctx.lineWidth / 2, y + ctx.lineWidth / 2, l - ctx.lineWidth, h - ctx.lineWidth);
    return;
  }
  // Réduit à 7 × 2 points puis agrandi : il ne reste aucune information à « déflouter »
  const petit = toile(7, 2);
  const p = petit.getContext('2d');
  p.imageSmoothingQuality = 'high';
  p.drawImage(source, x, y, l, h, 0, 0, 7, 2);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, l, h); ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(petit, 0, 0, 7, 2, x - l * 0.04, y - h * 0.15, l * 1.08, h * 1.3);
  ctx.restore();
}

export function dessiner(canvas, { image, zones, masque }, { plaque, decor }) {
  const { width: L, height: H } = image;
  canvas.width = L; canvas.height = H;
  const voiture = toile(L, H);
  const v = voiture.getContext('2d');
  v.drawImage(image, 0, 0);
  if (plaque !== 'laisser') for (const z of zones) cacher(v, image, z, plaque);

  const ctx = canvas.getContext('2d');
  const d = DECORS[decor];
  if (!d || !masque) { ctx.drawImage(voiture, 0, 0); return; }

  const { cote, opacite } = masque;
  const m = toile(cote, cote);
  const pixels = new ImageData(cote, cote);
  for (let i = 0; i < opacite.length; i += 1) pixels.data[i * 4 + 3] = opacite[i];
  m.getContext('2d').putImageData(pixels, 0, 0);
  v.globalCompositeOperation = 'destination-in';
  v.imageSmoothingQuality = 'high';
  v.drawImage(m, 0, 0, L, H);

  const e = emprise(opacite, cote) || { x: 0, y: 0, l: 1, h: 1 };
  const bas = (e.y + e.h) * H;
  const horizon = Math.min(0.95, (bas / H) * 0.82);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, d.haut); g.addColorStop(horizon * 0.8, d.milieu); g.addColorStop(horizon, d.sol); g.addColorStop(1, d.milieu);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, L, H);
  // Ombre douce sous le véhicule
  ctx.save();
  ctx.translate((e.x + e.l / 2) * L, bas - e.h * H * 0.06);
  ctx.scale((e.l * L) / 2 * 1.04, e.h * H * 0.13);
  const o = ctx.createRadialGradient(0, 0, 0.3, 0, 0, 1);
  o.addColorStop(0, 'rgba(0,0,0,.42)'); o.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = o;
  ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.drawImage(voiture, 0, 0);
}
