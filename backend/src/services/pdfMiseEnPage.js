/**
 * Mise en page commune des documents créés par le site (contrat, garantie,
 * notice, procès-verbal) : même en-tête, mêmes titres de section, texte en
 * pleine largeur, pied de page avec l'identité du vendeur et la pagination.
 */
import PDFKitDoc from 'pdfkit';
import { partyDisplayName, partySiret, isPro, isParticulier } from '../utils/party.js';

export const COULEUR = '#1a365d';
const GRIS = '#555555';
const MARGE = 50;
const LARGEUR = 595.28 - MARGE * 2; // A4

/** Crée un document ; resolve(buffer) une fois terminé par terminer(). */
export function nouveauDocument() {
  const doc = new PDFKitDoc({ size: 'A4', margins: { top: 45, bottom: 52, left: MARGE, right: MARGE }, bufferPages: true });
  const buffers = [];
  const fini = new Promise((resolve, reject) => {
    doc.on('data', (b) => buffers.push(b));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);
  });
  doc.font('Helvetica').fontSize(10).fillColor('#000000');
  return { doc, fini };
}

/** « 84500 » → « 84 500 km » */
export function formatKm(km) {
  const n = parseInt(String(km ?? '').replace(/\D/g, ''), 10);
  return Number.isNaN(n) ? '' : `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} km`;
}

/** « 73282932000074 » → « 732 829 320 00074 » */
export function formatSiret(siret) {
  const s = String(siret || '').replace(/\s/g, '');
  return /^\d{14}$/.test(s) ? `${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6, 9)} ${s.slice(9)}` : s;
}

export function formatDate(date) {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
}

/** Titre du document, puis sous-titre, référence et date sur une ligne grise. */
export function entete(doc, { titre, sousTitre, reference, date }) {
  doc.font('Helvetica-Bold').fontSize(18).fillColor(COULEUR).text(titre, MARGE, doc.y, { width: LARGEUR });
  const meta = [sousTitre, reference, date ? `Date : ${date}` : ''].filter(Boolean).join('   ·   ');
  if (meta) doc.font('Helvetica').fontSize(9.5).fillColor(GRIS).text(meta, MARGE, doc.y + 3, { width: LARGEUR });
  doc.fillColor('#000000').font('Helvetica').fontSize(10);
  doc.x = MARGE;
  doc.moveDown(0.9);
}

/** Titre de section : petites capitales bleues et filet. */
export function section(doc, titre) {
  if (doc.y > doc.page.height - doc.page.margins.bottom - 60) doc.addPage();
  doc.moveDown(0.35);
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(COULEUR).text(titre.toUpperCase(), MARGE, doc.y, { width: LARGEUR, characterSpacing: 0.3 });
  const y = doc.y + 2;
  doc.moveTo(MARGE, y).lineTo(MARGE + LARGEUR, y).lineWidth(0.5).strokeColor('#cbd5e1').stroke();
  doc.y = y + 6;
  doc.font('Helvetica').fontSize(10).fillColor('#000000');
}

/** Paragraphe en pleine largeur, justifié. */
export function paragraphe(doc, texte, { taille = 9.5, gras = false, couleur = '#000000', espace = 0.35 } = {}) {
  doc.font(gras ? 'Helvetica-Bold' : 'Helvetica').fontSize(taille).fillColor(couleur)
    .text(texte, MARGE, doc.y, { width: LARGEUR, align: 'justify', lineGap: 1.5 });
  doc.font('Helvetica').fillColor('#000000');
  doc.moveDown(espace);
}

/** Liste à puces. */
export function puces(doc, items, { taille = 9.5 } = {}) {
  doc.font('Helvetica').fontSize(taille).fillColor('#000000');
  for (const item of items.filter(Boolean)) {
    const y = doc.y;
    doc.text('•', MARGE + 4, y, { width: 10, lineBreak: false });
    doc.text(item, MARGE + 14, y, { width: LARGEUR - 14, align: 'left', lineGap: 1.5 });
  }
  doc.moveDown(0.35);
}

/** Lignes « libellé : valeur », sur une ou deux colonnes. */
export function tableau(doc, lignes, { largeurLibelle = 120, colonnes = 2 } = {}) {
  const remplies = lignes.filter(([, v]) => v != null && v !== '');
  const col = colonnes === 2 ? (LARGEUR - 20) / 2 : LARGEUR;
  const parLigne = colonnes === 2 ? 2 : 1;
  doc.fontSize(9.5);
  for (let i = 0; i < remplies.length; i += parLigne) {
    const y = doc.y;
    let yMax = y + 13;
    remplies.slice(i, i + parLigne).forEach(([libelle, valeur], j) => {
      const x = MARGE + j * (col + 20);
      doc.font('Helvetica').fillColor(GRIS).text(libelle, x, y, { width: largeurLibelle });
      doc.font('Helvetica-Bold').fillColor('#000000').text(String(valeur), x + largeurLibelle, y, { width: col - largeurLibelle });
      yMax = Math.max(yMax, doc.y);
    });
    doc.y = yMax;
  }
  doc.font('Helvetica').fontSize(10).fillColor('#000000');
  doc.x = MARGE;
  doc.moveDown(0.3);
}

function lignesPartie(p = {}) {
  const l = [];
  if (isPro(p)) {
    if (partySiret(p)) l.push(`SIRET : ${formatSiret(partySiret(p))}`);
    if (p.numeroTVA) {
      if (l.length) l[l.length - 1] += ` · TVA ${p.numeroTVA}`;
      else l.push(`TVA ${p.numeroTVA}`);
    }
    const representant = [p.prenom, p.nom].filter(Boolean).join(' ');
    if (representant) l.push(`Représentée par ${representant}`);
  } else if (p.dateNaissance) {
    l.push(`Né(e) le ${formatDate(p.dateNaissance)}${p.lieuNaissance ? ` à ${p.lieuNaissance}` : ''}`);
  }
  const cpVille = [p.codePostal, p.ville].filter(Boolean).join(' ');
  const adresse = [p.adresse, cpVille].filter(Boolean).join(', ');
  if (adresse) l.push(adresse);
  const contact = [p.telephone ? `Tél. ${p.telephone}` : '', p.email].filter(Boolean).join(' · ');
  if (contact) l.push(contact);
  return l;
}

/** Vendeur et acheteur côte à côte. */
export function parties(doc, vendeur, acheteur, { titres = ['Le vendeur', "L'acheteur"] } = {}) {
  const y = doc.y;
  const col = (LARGEUR - 20) / 2;
  let yMax = y;
  [[vendeur, MARGE, titres[0]], [acheteur, MARGE + col + 20, titres[1]]].forEach(([p, x, titre]) => {
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(GRIS).text(titre.toUpperCase(), x, y, { width: col, characterSpacing: 0.4 });
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#000000').text(partyDisplayName(p) || '—', x, doc.y + 2, { width: col });
    doc.font('Helvetica').fontSize(9.5).fillColor('#000000').text(lignesPartie(p).join('\n'), x, doc.y + 1, { width: col, lineGap: 1 });
    yMax = Math.max(yMax, doc.y);
  });
  doc.x = MARGE;
  doc.y = yMax;
  doc.moveDown(0.6);
}

/** « Fait à …, le … » puis les deux signatures, gardés ensemble sur la page. */
export function signatures(doc, { lieu, date, gauche, droite, exemplaires }) {
  const besoin = 100;
  if (doc.y + besoin > doc.page.height - doc.page.margins.bottom) doc.addPage();
  doc.moveDown(0.5);
  const fait = [exemplaires ? `Fait en ${exemplaires} exemplaires` : 'Fait', lieu ? `à ${lieu}` : '', date ? `le ${date}` : '']
    .filter(Boolean)
    .join(', ')
    .replace('Fait, à', 'Fait à')
    .replace('Fait, le', 'Fait le');
  doc.font('Helvetica').fontSize(10).fillColor('#000000').text(fait, MARGE, doc.y, { width: LARGEUR });
  doc.moveDown(0.7);
  const y = doc.y;
  const col = (LARGEUR - 40) / 2;
  [[gauche, MARGE], [droite, MARGE + col + 40]].forEach(([c, x]) => {
    if (!c) return;
    doc.font('Helvetica-Bold').fontSize(10).text(c.titre, x, y, { width: col });
    if (c.mention) doc.font('Helvetica').fontSize(8.5).fillColor(GRIS).text(c.mention, x, y + 13, { width: col });
    doc.fillColor('#000000');
    doc.moveTo(x, y + 58).lineTo(x + col, y + 58).lineWidth(0.5).strokeColor('#000000').stroke();
    doc.font('Helvetica').fontSize(9).text(c.nom || '', x, y + 62, { width: col });
  });
  doc.x = MARGE;
  doc.y = y + 78;
}

/** Case à cocher dessinée suivie d'un libellé. */
export function caseACocher(doc, libelle, { x = MARGE, largeur = LARGEUR } = {}) {
  const y = doc.y;
  doc.rect(x, y + 1, 8, 8).lineWidth(0.7).strokeColor('#000000').stroke();
  doc.font('Helvetica').fontSize(10).fillColor('#000000').text(libelle, x + 14, y, { width: largeur - 14 });
  doc.y = Math.max(doc.y, y + 12) + 2;
}

/** Pied de page sur chaque page, puis fin du document. */
export function terminer(doc, vendeur = {}) {
  const ident = [
    partyDisplayName(vendeur),
    isPro(vendeur) && partySiret(vendeur) ? `SIRET ${formatSiret(partySiret(vendeur))}` : '',
    [vendeur.adresse, [vendeur.codePostal, vendeur.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  ]
    .filter(Boolean)
    .join(' · ');
  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i += 1) {
    doc.switchToPage(i);
    const bas = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 38;
    doc.moveTo(MARGE, y - 6).lineTo(MARGE + LARGEUR, y - 6).lineWidth(0.5).strokeColor('#e2e8f0').stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748b');
    doc.text(ident, MARGE, y, { width: LARGEUR - 70, lineBreak: false, ellipsis: true });
    doc.text(`Page ${i - start + 1} / ${count}`, MARGE + LARGEUR - 70, y, { width: 70, align: 'right', lineBreak: false });
    doc.page.margins.bottom = bas;
  }
  doc.end();
}

export { isPro, isParticulier, partyDisplayName };
