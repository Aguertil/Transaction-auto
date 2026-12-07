/**
 * Prix de la carte grise (changement de titulaire d'un véhicule d'occasion).
 * Tarifs régionaux en vigueur au 7 décembre 2026, recoupés le 07/12/2026
 * (eplaque.fr, meilleur-transport.com ; taxe fixe et redevance :
 * service-public.gouv.fr F19211, vérifié le 08/09/2026).
 * À revoir à chaque changement régional (en général 1er janvier).
 */

export const TARIFS_VERIFIES_LE = '2026-12-07';
export const TAXE_FIXE = 11;
export const REDEVANCE_ACHEMINEMENT = 2.76;

export const REGIONS = [
  { id: 'ara', nom: 'Auvergne-Rhône-Alpes', cv: 43, deps: ['01', '03', '07', '15', '26', '38', '42', '43', '63', '69', '73', '74'] },
  { id: 'bfc', nom: 'Bourgogne-Franche-Comté', cv: 60, deps: ['21', '25', '39', '58', '70', '71', '89', '90'] },
  { id: 'bre', nom: 'Bretagne', cv: 60, deps: ['22', '29', '35', '56'] },
  { id: 'cvl', nom: 'Centre-Val de Loire', cv: 60, deps: ['18', '28', '36', '37', '41', '45'] },
  { id: 'cor', nom: 'Corse', cv: 53, deps: ['20', '2A', '2B'] },
  { id: 'ge', nom: 'Grand Est', cv: 60, deps: ['08', '10', '51', '52', '54', '55', '57', '67', '68', '88'] },
  { id: 'hdf', nom: 'Hauts-de-France', cv: 43, deps: ['02', '59', '60', '62', '80'], reductionElectrique: 0.5 },
  { id: 'idf', nom: 'Île-de-France', cv: 68.95, deps: ['75', '77', '78', '91', '92', '93', '94', '95'] },
  { id: 'nor', nom: 'Normandie', cv: 60, deps: ['14', '27', '50', '61', '76'] },
  { id: 'naq', nom: 'Nouvelle-Aquitaine', cv: 58, deps: ['16', '17', '19', '23', '24', '33', '40', '47', '64', '79', '86', '87'] },
  { id: 'occ', nom: 'Occitanie', cv: 59.5, deps: ['09', '11', '12', '30', '31', '32', '34', '46', '48', '65', '66', '81', '82'] },
  { id: 'pdl', nom: 'Pays de la Loire', cv: 51, deps: ['44', '49', '53', '72', '85'] },
  { id: 'paca', nom: 'Provence-Alpes-Côte d’Azur', cv: 60, deps: ['04', '05', '06', '13', '83', '84'] },
  { id: 'glp', nom: 'Guadeloupe', cv: 41, deps: ['971'] },
  { id: 'mtq', nom: 'Martinique', cv: 53, deps: ['972'] },
  { id: 'guf', nom: 'Guyane', cv: 42.5, deps: ['973'] },
  { id: 'reu', nom: 'La Réunion', cv: 60, deps: ['974'] },
  { id: 'myt', nom: 'Mayotte', cv: 30, deps: ['976'] }
];

/** Région à partir d'un code postal (5 chiffres). */
export function regionDuCodePostal(cp) {
  const s = String(cp || '').trim();
  if (!/^\d{5}$/.test(s)) return null;
  const dep = s.startsWith('97') ? s.slice(0, 3) : s.slice(0, 2);
  return REGIONS.find((r) => r.deps.includes(dep)) || null;
}

const arrondi = (n) => Math.round(n * 100) / 100;

/** Âge en années pleines à une date donnée. */
export function ageEnAnnees(datePremiereImmat, le = new Date()) {
  if (!datePremiereImmat) return null;
  const d = new Date(datePremiereImmat);
  if (Number.isNaN(d.getTime())) return null;
  let age = le.getFullYear() - d.getFullYear();
  const anniversairePasse = le.getMonth() > d.getMonth() || (le.getMonth() === d.getMonth() && le.getDate() >= d.getDate());
  if (!anniversairePasse) age -= 1;
  return age;
}

/**
 * @param {object} p
 * @param {string} p.regionId
 * @param {number} p.puissanceFiscale  chevaux fiscaux (case P.6)
 * @param {'voiture'|'moto'} [p.type]
 * @param {boolean} [p.electrique]      électrique ou hydrogène
 * @param {string} [p.datePremiereImmat] case B (AAAA-MM-JJ)
 */
export function calculerPrixCarteGrise({ regionId, puissanceFiscale, type = 'voiture', electrique = false, datePremiereImmat, le = new Date() }) {
  const region = REGIONS.find((r) => r.id === regionId);
  const cv = Number(puissanceFiscale);
  if (!region || !Number.isFinite(cv) || cv <= 0 || cv > 200) return null;

  const age = ageEnAnnees(datePremiereImmat, le);
  const plusDe10Ans = age != null && age >= 10;
  const reductions = [];
  let coef = 1;
  if (type === 'moto') {
    coef = 0.5;
    reductions.push('Moto : taxe régionale réduite de moitié');
  } else if (plusDe10Ans) {
    coef = 0.5;
    reductions.push('Véhicule de plus de 10 ans : taxe régionale réduite de moitié');
  }
  if (electrique && region.reductionElectrique) {
    coef *= 1 - region.reductionElectrique;
    reductions.push(`Électrique ou hydrogène en ${region.nom} : réduction de ${region.reductionElectrique * 100} %`);
  }

  const taxeRegionale = arrondi(cv * region.cv * coef);
  const total = arrondi(taxeRegionale + TAXE_FIXE + REDEVANCE_ACHEMINEMENT);
  return {
    region,
    cv,
    prixCv: arrondi(region.cv * coef),
    taxeRegionale,
    taxeFixe: TAXE_FIXE,
    redevance: REDEVANCE_ACHEMINEMENT,
    total,
    reductions,
    age
  };
}

export const euros = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
