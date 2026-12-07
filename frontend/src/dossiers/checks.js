/**
 * Contrôles du dossier : formats (VIN, plaque, dates, SIRET, TVA) et
 * concordance entre ce qui a été lu sur les pièces et ce qui est saisi.
 * Module pur, testé par frontend/test/checks.test.js (node --test).
 */

/** Champs véhicule, dans l'ordre et avec les codes de la carte grise. */
export const CHAMPS_CARTE_GRISE = [
  { key: 'immatriculation', code: 'A', label: 'Immatriculation', required: true },
  { key: 'datePremiereImmat', code: 'B', label: 'Date de 1re immatriculation', type: 'date' },
  { key: 'dateCertificat', code: 'I', label: 'Date du certificat actuel', type: 'date' },
  { key: 'vin', code: 'E', label: 'Numéro d’identification (VIN)', required: true },
  { key: 'marque', code: 'D.1', label: 'Marque', required: true },
  { key: 'typeVarianteVersion', code: 'D.2', label: 'Type, variante, version' },
  { key: 'denominationCommerciale', code: 'D.3', label: 'Dénomination commerciale' },
  { key: 'modele', code: '', label: 'Modèle (tel qu’affiché sur les documents)', required: true },
  { key: 'genreNational', code: 'J.1', label: 'Genre national (VP, CTTE…)' },
  { key: 'energie', code: 'P.3', label: 'Énergie (ES, GO, EL…)' },
  { key: 'puissanceFiscale', code: 'P.6', label: 'Puissance fiscale (CV)', type: 'number' },
  { key: 'couleur', code: 'R', label: 'Couleur' },
  { key: 'numeroFormule', code: '', label: 'N° de formule (en haut de la carte grise)' },
  { key: 'kilometrage', code: '', label: 'Kilométrage au compteur', type: 'number' }
];

const DOC_LABEL = { 'carte-grise': 'la carte grise', cni: 'la pièce d’identité', domicile: 'le justificatif de domicile', kbis: 'le Kbis' };

export const norm = (v) => String(v ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]/g, '');

const filled = (v) => v != null && String(v).trim() !== '';

function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

export function siretValide(siret) {
  const d = String(siret || '').replace(/\s/g, '');
  return /^\d{14}$/.test(d) && luhn(d);
}

export function tvaFrValide(tva) {
  const t = String(tva || '').replace(/\s/g, '').toUpperCase();
  const m = t.match(/^FR(\d{2})(\d{9})$/);
  if (!m) return false;
  return Number(m[1]) === (12 + 3 * (Number(m[2]) % 97)) % 97;
}

export const PLAQUE_SIV = /^[A-Z]{2}-?\d{3}-?[A-Z]{2}$/;
export const PLAQUE_FNI = /^\d{1,4}\s?[A-Z]{1,3}\s?(\d{2}|2A|2B|97\d)$/;

const dateOf = (v) => (filled(v) ? new Date(v) : null);

/** Les mots du nom saisi se retrouvent-ils dans le nom lu ? */
function nomConcorde(lu, saisi) {
  const mots = String(saisi || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .split(/[^A-Z0-9]+/).filter((m) => m.length > 1);
  const cible = norm(lu);
  return mots.length > 0 && mots.every((m) => cible.includes(m));
}

/**
 * @returns {{ niveau: 'ok'|'alerte'|'erreur', message: string, field?: string }[]}
 */
export function controlerDossier(fd = {}, lectures = {}) {
  const out = [];
  const v = fd.vehicule || {};
  const s = fd.societe || {};
  const c = fd.client || {};
  const vente = fd.vente || {};

  // Formats
  if (filled(v.vin)) {
    const vin = norm(v.vin);
    if (vin.length !== 17) out.push({ niveau: 'erreur', field: 'vehicule.vin', message: `Le VIN doit faire 17 caractères (${vin.length} saisis).` });
    else if (/[IOQ]/.test(vin)) out.push({ niveau: 'alerte', field: 'vehicule.vin', message: 'Le VIN ne contient jamais les lettres I, O ou Q : vérifiez (souvent 1 ou 0).' });
  }
  if (filled(v.immatriculation)) {
    const p = String(v.immatriculation).toUpperCase().trim();
    if (!PLAQUE_SIV.test(p) && !PLAQUE_FNI.test(p)) {
      out.push({ niveau: 'alerte', field: 'vehicule.immatriculation', message: 'Immatriculation au format inhabituel (attendu AB-123-CD) : normal pour une plaque étrangère.' });
    }
  }
  const b = dateOf(v.datePremiereImmat);
  const i = dateOf(v.dateCertificat);
  const dv = dateOf(vente.dateVente);
  if (b && b > new Date()) out.push({ niveau: 'erreur', field: 'vehicule.datePremiereImmat', message: 'La date de 1re immatriculation (B) est dans le futur.' });
  if (b && i && i < b) out.push({ niveau: 'erreur', field: 'vehicule.dateCertificat', message: 'La date du certificat (I) est antérieure à la 1re immatriculation (B).' });
  if (b && dv && dv < b) out.push({ niveau: 'erreur', field: 'vente.dateVente', message: 'La date de vente est antérieure à la 1re immatriculation.' });
  for (const [sec, label] of [['societe', 'vendeur'], ['client', 'acheteur']]) {
    const cp = fd[sec]?.codePostal;
    if (filled(cp) && !/^\d{5}$/.test(String(cp).trim())) {
      out.push({ niveau: 'alerte', field: `${sec}.codePostal`, message: `Code postal du ${label} : 5 chiffres attendus.` });
    }
  }
  if (s.type === 'pro' && filled(s.siret) && !siretValide(s.siret)) {
    out.push({ niveau: 'alerte', field: 'societe.siret', message: 'Le SIRET du vendeur semble erroné (14 chiffres, clé de contrôle).' });
  }
  if (s.type === 'pro' && filled(s.numeroTVA) && /^FR/i.test(String(s.numeroTVA).trim()) && !tvaFrValide(s.numeroTVA)) {
    out.push({ niveau: 'alerte', field: 'societe.numeroTVA', message: 'Le n° de TVA intracommunautaire du vendeur semble erroné (clé de contrôle).' });
  }

  // Concordance carte grise ↔ formulaire
  const cg = lectures['carte-grise']?.vehicule || {};
  let identiques = 0;
  for (const champ of CHAMPS_CARTE_GRISE) {
    const lu = cg[champ.key];
    const saisi = v[champ.key];
    if (!filled(lu) || !filled(saisi)) continue;
    if (norm(lu) === norm(saisi)) identiques += 1;
    else {
      out.push({
        niveau: 'alerte',
        field: `vehicule.${champ.key}`,
        message: `${champ.code ? `${champ.code} ` : ''}${champ.label} : « ${saisi} » saisi, « ${lu} » lu sur la carte grise.`
      });
    }
  }
  if (identiques > 0) out.push({ niveau: 'ok', message: `${identiques} champ(s) du véhicule identiques à la carte grise lue.` });

  // Titulaire de la carte grise = vendeur ?
  if (filled(cg.titulaire)) {
    const vendeurNom = s.type === 'pro' ? s.raisonSociale : s.nom;
    if (filled(vendeurNom)) {
      if (nomConcorde(cg.titulaire, vendeurNom)) out.push({ niveau: 'ok', message: 'Le vendeur est bien le titulaire de la carte grise (C.1).' });
      else {
        out.push({
          niveau: 'alerte',
          field: s.type === 'pro' ? 'societe.raisonSociale' : 'societe.nom',
          message: `Titulaire de la carte grise (C.1) : « ${cg.titulaire} ». Si le vendeur n’est pas ce titulaire, prévoyez le justificatif (déclaration d’achat du garage, succession, mandat…).`
        });
      }
    }
  }

  // Pièce d'identité ↔ acheteur
  const cni = lectures.cni?.client || {};
  for (const k of ['nom', 'prenom', 'dateNaissance']) {
    const concorde = k === 'nom' ? nomConcorde(cni[k], c[k]) : norm(cni[k]) === norm(c[k]);
    if (filled(cni[k]) && filled(c[k]) && !concorde) {
      const label = { nom: 'Nom', prenom: 'Prénom', dateNaissance: 'Date de naissance' }[k];
      out.push({ niveau: 'alerte', field: `client.${k}`, message: `${label} de l’acheteur : « ${c[k]} » saisi, « ${cni[k]} » lu sur ${DOC_LABEL.cni}.` });
    }
  }
  if (filled(cni.nom) && filled(c.nom) && nomConcorde(cni.nom, c.nom)) {
    out.push({ niveau: 'ok', message: 'Identité de l’acheteur conforme à la pièce d’identité lue.' });
  }

  // Justificatif de domicile
  const dom = lectures.domicile?.client || {};
  if (filled(dom.nom) && filled(cni.nom) && !nomConcorde(dom.nom, cni.nom)) {
    out.push({
      niveau: 'alerte',
      message: `Le justificatif de domicile est au nom de « ${[dom.prenom, dom.nom].filter(Boolean).join(' ')} » : s’il s’agit d’un hébergeant, ajoutez son attestation d’hébergement et sa pièce d’identité.`
    });
  }
  if (filled(dom.codePostal) && filled(c.codePostal) && norm(dom.codePostal) !== norm(c.codePostal)) {
    out.push({ niveau: 'alerte', field: 'client.codePostal', message: `Code postal de l’acheteur : « ${c.codePostal} » saisi, « ${dom.codePostal} » lu sur ${DOC_LABEL.domicile}.` });
  }
  return out;
}

/** État d'un champ véhicule par rapport à la carte grise lue : 'ok', 'diff' ou null. */
export function etatChamp(key, vehicule = {}, lectures = {}) {
  const lu = lectures['carte-grise']?.vehicule?.[key];
  const saisi = vehicule[key];
  if (!filled(lu) || !filled(saisi)) return null;
  return norm(lu) === norm(saisi) ? 'ok' : 'diff';
}
