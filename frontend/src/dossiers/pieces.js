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

/**
 * @param documents  réponse de /api/ocr/auto (documents[])
 * @param contexte   { wanted: ids des pièces du parcours, formData }
 * @returns documents avec pieceId (ou null) et section ('societe' | 'client' | 'vehicule' | null)
 */
export function rangerPieces(documents, { wanted = [], formData = {} } = {}) {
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
  if (type === 'carte-grise') return 'vehicule';
  if (type === 'cni') return pieceId === 'cni-vendeur' ? 'societe' : 'client';
  if (type === 'domicile') return 'client';
  if (type === 'kbis') return pieceId === 'kbis-acheteur' ? 'client' : 'societe';
  return null;
}

/** Valeurs à copier dans la section, depuis les champs lus sur le document. */
export function valeursPour(doc) {
  const c = doc.champs || {};
  const source = doc.type === 'carte-grise' ? c.vehicule : doc.type === 'kbis' ? c.societe : c.client;
  const valeurs = Object.fromEntries(
    Object.entries(source || {}).filter(([, v]) => v != null && v !== '')
  );
  // Une société acheteuse : le formulaire « client » passe en type pro
  if (doc.type === 'kbis' && doc.section === 'client') valeurs.type = 'pro';
  return valeurs;
}

/** Applique les documents rangés au formulaire (sans le modifier en place). */
export function appliquerAuFormulaire(formData, documents) {
  const next = { ...formData };
  const ordre = [...documents].sort((a, b) => (ORDRE[a.type] ?? 9) - (ORDRE[b.type] ?? 9));
  for (const doc of ordre) {
    if (!doc.section) continue;
    next[doc.section] = { ...next[doc.section], ...valeursPour(doc) };
  }
  return next;
}
