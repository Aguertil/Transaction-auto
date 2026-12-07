/**
 * Rangement des pièces déposées en vrac : à quelle pièce du dossier
 * correspond chaque fichier reconnu, et dans quelle partie du formulaire
 * vont les valeurs lues.
 */

export const TYPES_LABELS = {
  'carte-grise': 'Carte grise',
  cni: "Pièce d'identité",
  kbis: 'Extrait Kbis',
  domicile: 'Justificatif de domicile',
  'cg-etrangere': 'Carte grise étrangère',
  permis: 'Permis de conduire',
  'controle-technique': 'Contrôle technique',
  'non-gage': 'Certificat de non-gage',
  'facture-achat': "Facture d'achat",
  coc: 'Certificat de conformité (COC)',
  autre: 'Document non reconnu'
};

/** Pièces du dossier possibles pour chaque type reconnu, dans l'ordre de préférence. */
const CANDIDATES = {
  'carte-grise': ['carte-grise'],
  'cg-etrangere': ['cg-etrangere'],
  cni: ['cni-acheteur', 'cni-vendeur'],
  domicile: ['domicile-acheteur'],
  kbis: ['kbis-acheteur', 'kbis-vendeur'],
  permis: ['permis-acheteur'],
  'controle-technique': ['controle-technique'],
  'non-gage': ['non-gage'],
  'facture-achat': ['facture-achat'],
  coc: ['coc']
};


/** Type de lecture associé à une pièce du dossier (pour relire un fichier reclassé). */
export const TYPE_DE_PIECE = {
  'carte-grise': 'carte-grise',
  'cni-acheteur': 'cni',
  'cni-vendeur': 'cni',
  'domicile-acheteur': 'domicile',
  'kbis-vendeur': 'kbis',
  'kbis-acheteur': 'kbis'
};

const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

/** Ordre de traitement : le justificatif de domicile passe après la CNI (adresse plus récente). */
const ORDRE = { 'carte-grise': 0, kbis: 1, cni: 2, domicile: 3 };

const siren = (siret) => String(siret || '').replace(/\D/g, '').slice(0, 9);

/** Nom du titulaire de la carte grise (lu sur le document ou déjà saisi). */
function titulaireDe(documents, formData) {
  const cg = documents.find((d) => d.type === 'carte-grise');
  const t = cg?.champs?.titulaire || {};
  return norm([t.nom, t.prenom].filter(Boolean).join(' ') || cg?.champs?.vehicule?.titulaire || formData.vehicule?.titulaire);
}

/** La carte grise est au nom de la société du compte (véhicule du stock du garage). */
function carteGriseAuGarage(titulaire, formData) {
  if (formData.societe?.type !== 'pro') return false;
  const garage = norm(formData.societe?.raisonSociale);
  return Boolean(garage && titulaire && (titulaire.includes(garage) || garage.includes(titulaire)));
}

const PARCOURS_PAR_PARTIES = {
  'pro>particulier': 'vente-pro-particulier',
  'pro>pro': 'vente-pro-pro',
  'particulier>pro': 'reprise',
  'particulier>particulier': 'vente-particuliers'
};

/**
 * Déduit le type de vente des pièces déposées.
 *  - une CNI au nom du titulaire de la carte grise : vendeur particulier ;
 *  - un Kbis (du garage ou au nom du titulaire), ou une carte grise au nom
 *    du garage : vendeur professionnel ;
 *  - un Kbis d'une autre société : acheteur professionnel ;
 *  - une carte grise étrangère : véhicule importé de l'UE.
 * Renvoie null quand les pièces ne permettent pas de trancher.
 */
export function detecterTypeVente(documents, { formData = {} } = {}) {
  const titulaire = titulaireDe(documents, formData);
  const cnis = documents.filter((d) => d.type === 'cni');
  const kbis = documents.filter((d) => d.type === 'kbis');
  const sirenGarage = siren(formData.societe?.type === 'pro' ? formData.societe?.siret : '');
  const roles = new Map();
  const raisons = [];

  const cniTitulaire = titulaire
    ? cnis.find((d) => { const n = norm(d.champs?.client?.nom); return n && titulaire.includes(n); })
    : null;
  const kbisVendeur = kbis.find((d) => {
    const s = siren(d.champs?.societe?.siret);
    const rs = norm(d.champs?.societe?.raisonSociale);
    return (s && s === sirenGarage) || (rs && titulaire && (titulaire.includes(rs) || rs.includes(titulaire)));
  });
  const autresKbis = kbis.filter((d) => d !== kbisVendeur && siren(d.champs?.societe?.siret) !== siren(kbisVendeur?.champs?.societe?.siret));

  let vendeur = null;
  let acheteur = null;
  if (documents.some((d) => d.type === 'cg-etrangere')) {
    raisons.push('carte grise étrangère');
    return { parcours: 'import-ue', vendeur: 'pro', acheteur: 'particulier', roles, raisons };
  }
  if (cniTitulaire) {
    vendeur = 'particulier';
    roles.set(cniTitulaire, 'vendeur');
    raisons.push('pièce d’identité au nom du titulaire de la carte grise');
    if (kbis.length) {
      acheteur = 'pro';
      kbis.forEach((d) => roles.set(d, 'acheteur'));
      raisons.push('Kbis de la société acheteuse');
    } else {
      acheteur = 'particulier';
    }
  } else if (carteGriseAuGarage(titulaire, formData) && !kbis.length) {
    vendeur = 'pro';
    acheteur = 'particulier';
    cnis.forEach((d) => roles.set(d, 'acheteur'));
    raisons.push('carte grise au nom du garage');
  } else if (kbis.length) {
    vendeur = 'pro';
    const vend = kbisVendeur || (autresKbis.length === kbis.length ? kbis[0] : null);
    if (vend) roles.set(vend, 'vendeur');
    const acheteurs = kbis.filter((d) => d !== vend && siren(d.champs?.societe?.siret) !== siren(vend?.champs?.societe?.siret));
    acheteurs.forEach((d) => roles.set(d, 'acheteur'));
    acheteur = acheteurs.length ? 'pro' : 'particulier';
    raisons.push(acheteurs.length ? 'deux Kbis : vendeur et acheteur professionnels' : 'Kbis du vendeur');
  } else if (cnis.length >= 2) {
    vendeur = 'particulier';
    acheteur = 'particulier';
    raisons.push('deux pièces d’identité, sans Kbis');
  }
  if (!vendeur) return null;
  return { parcours: PARCOURS_PAR_PARTIES[`${vendeur}>${acheteur}`], vendeur, acheteur, roles, raisons };
}

/**
 * @param documents  réponse de /api/ocr/auto (documents[])
 * @param contexte   { wanted: ids des pièces du parcours, formData, detection }
 * @returns documents avec pieceId (ou null) et section ('societe' | 'client' | 'vehicule' | null)
 */
export function rangerPieces(documents, { wanted = [], formData = {}, detection = null } = {}) {
  const roleDe = (d) => detection?.roles?.get(documents[d.index]) || null;
  const prises = new Set();
  const titulaire = norm(
    documents.find((d) => d.type === 'carte-grise')?.champs?.vehicule?.titulaire || formData.vehicule?.titulaire
  );
  const siretVendeur = norm(formData.societe?.siret);

  const ranges = documents
    .map((d, index) => ({ ...d, index }))
    .sort((a, b) => (ORDRE[a.type] ?? 9) - (ORDRE[b.type] ?? 9))
    .map((d) => {
      let candidates = [...(CANDIDATES[d.type] || [])];

      const role = roleDe(d);
      if (role && (d.type === 'cni' || d.type === 'kbis')) {
        candidates = [`${d.type}-${role}`];
        const pieceId = wanted.includes(candidates[0]) && !prises.has(candidates[0]) ? candidates[0] : null;
        if (pieceId) prises.add(pieceId);
        const section = role === 'vendeur' ? 'societe' : 'client';
        return { ...d, pieceId, section };
      }

      if (d.type === 'cni') {
        const nom = norm(d.champs?.client?.nom);
        const estVendeur =
          (nom && titulaire.includes(nom)) || (nom && nom === norm(formData.societe?.nom));
        if (estVendeur) candidates = ['cni-vendeur', 'cni-acheteur'];
      }
      if (d.type === 'kbis') {
        const siret = norm(d.champs?.societe?.siret);
        if (siret && siretVendeur && siret.slice(0, 9) === siretVendeur.slice(0, 9)) {
          // Kbis du garage lui-même : jamais celui de l'acheteur
          candidates = ['kbis-vendeur'];
        }
      }

      const pieceId =
        candidates.find((id) => wanted.includes(id) && !prises.has(id)) ||
        candidates.find((id) => wanted.includes(id)) ||
        null;
      if (pieceId) prises.add(pieceId);
      const section = d.type === 'kbis' && candidates[0] === 'kbis-vendeur' ? 'societe' : sectionPour(d.type, pieceId);
      return { ...d, pieceId, section };
    });

  return ranges.sort((a, b) => a.index - b.index).map(({ index, ...d }) => d);
}

/** Partie du formulaire qui reçoit les valeurs lues. */
export function sectionPour(type, pieceId) {
  if (type === 'carte-grise' || type === 'cg-etrangere') return 'vehicule';
  if (type === 'cni') return pieceId === 'cni-vendeur' ? 'societe' : 'client';
  if (type === 'domicile') return 'client';
  if (type === 'kbis') return pieceId === 'kbis-acheteur' ? 'client' : 'societe';
  return null;
}

/** Valeurs à copier dans la section, depuis les champs lus sur le document. */
export function valeursPour(doc) {
  const c = doc.champs || {};
  const source = doc.type === 'carte-grise' || doc.type === 'cg-etrangere' ? c.vehicule : doc.type === 'kbis' ? c.societe : c.client;
  const valeurs = Object.fromEntries(
    Object.entries(source || {}).filter(([, v]) => v != null && v !== '')
  );
  // Une société acheteuse : le formulaire « client » passe en type pro
  if (doc.type === 'kbis' && doc.section === 'client') valeurs.type = 'pro';
  return valeurs;
}

/**
 * Applique les documents rangés au formulaire (sans le modifier en place).
 * Avec un type de vente détecté, les statuts des parties suivent, et un
 * vendeur particulier reçoit l'identité et l'adresse du titulaire de la
 * carte grise (complétées par sa pièce d'identité).
 */
export function appliquerAuFormulaire(formData, documents, { detection = null } = {}) {
  const next = { ...formData };
  if (detection) {
    next.societe = { ...next.societe, type: detection.vendeur };
    next.client = { ...next.client, type: detection.acheteur };
  }
  const ordre = [...documents].sort((a, b) => (ORDRE[a.type] ?? 9) - (ORDRE[b.type] ?? 9));
  for (const doc of ordre) {
    if (doc.type === 'controle-technique') {
      const km = doc.champs?.vehicule?.kilometrage;
      if (km && !next.vehicule?.kilometrage) next.vehicule = { ...next.vehicule, kilometrage: km };
      continue;
    }
    if (doc.type === 'carte-grise' && detection?.vendeur === 'particulier') {
      const t = doc.champs?.titulaire || {};
      const vide = (k) => !next.societe?.[k];
      const depuisCg = Object.fromEntries(
        ['nom', 'prenom', 'adresse', 'codePostal', 'ville'].filter((k) => t[k] && vide(k)).map((k) => [k, t[k]])
      );
      next.societe = { ...next.societe, ...depuisCg };
    }
    if (doc.type === 'cg-etrangere') {
      // Le titulaire du certificat étranger est le vendeur dans l'UE (quitus fiscal)
      const t = doc.champs?.titulaire || {};
      const nom = [t.prenom, t.nom].filter(Boolean).join(' ');
      const valeurs = { raisonSociale: nom, adresse: t.adresse, codePostal: t.codePostal, ville: t.ville, pays: t.pays };
      const ue = { ...next.vendeurUE };
      for (const [k, v] of Object.entries(valeurs)) if (v && !ue[k]) ue[k] = v;
      next.vendeurUE = ue;
    }
    if (!doc.section) continue;
    next[doc.section] = { ...next[doc.section], ...valeursPour(doc) };
  }
  return next;
}

/**
 * Quand le type de vente change, la société du compte change de côté :
 * vendeuse dans une vente, acheteuse dans une reprise.
 */
export function basculerParties(formData, detection) {
  if (!detection) return formData;
  const { societe = {}, client = {} } = formData;
  const garageVendeur = societe.type === 'pro' && societe.raisonSociale;
  if (detection.vendeur === 'particulier' && garageVendeur) {
    const vide = { type: 'particulier', nom: '', prenom: '', raisonSociale: '', siret: '', numeroTVA: '', adresse: '', codePostal: '', ville: '', telephone: '', email: '', dateNaissance: '', lieuNaissance: '' };
    // Reprise : le garage devient l'acheteur
    const nextClient = detection.acheteur === 'pro' && !client.raisonSociale ? { ...client, ...societe, type: 'pro' } : client;
    return { ...formData, societe: { ...societe, ...vide }, client: nextClient };
  }
  // Retour à une vente par le garage (après une reprise) : il redevient vendeur
  if (detection.vendeur === 'pro' && societe.type !== 'pro' && client.type === 'pro' && client.raisonSociale && detection.acheteur === 'particulier') {
    return { ...formData, societe: { ...client }, client: { type: 'particulier' } };
  }
  return formData;
}
