/**
 * Parcours proposés à la création d'un dossier : chacun fixe le statut du
 * vendeur et de l'acheteur, le lot de documents à générer et la liste des
 * pièces à réunir. Source unique, servie au site par GET /api/dossiers/parcours.
 */

export const PIECES = {
  'carte-grise': { label: 'Carte grise barrée et signée', ocr: 'carte-grise' },
  'cni-acheteur': { label: "Pièce d'identité de l'acheteur", ocr: 'cni' },
  'domicile-acheteur': { label: "Justificatif de domicile de l'acheteur (moins de 6 mois)", ocr: 'domicile' },
  'permis-acheteur': { label: "Permis de conduire de l'acheteur" },
  'cni-vendeur': { label: "Pièce d'identité du vendeur", ocr: 'cni' },
  'kbis-vendeur': { label: 'Extrait Kbis du vendeur (moins de 3 mois)', ocr: 'kbis' },
  'kbis-acheteur': { label: "Extrait Kbis de l'acheteur (moins de 3 mois)", ocr: 'kbis' },
  'controle-technique': { label: 'Contrôle technique de moins de 6 mois (véhicule de plus de 4 ans)' },
  'non-gage': { label: 'Certificat de situation administrative (non-gage) de moins de 15 jours' },
  'cg-etrangere': { label: 'Carte grise étrangère (recto et verso)' },
  'facture-achat': { label: "Facture d'achat ou acte de vente d'origine" },
  coc: { label: 'Certificat de conformité européen (COC)' }
};

export const PARCOURS = [
  {
    id: 'vente-pro-particulier',
    label: 'Vente garage → particulier',
    description: 'Vous vendez un véhicule de votre stock à un client particulier.',
    vendeur: 'pro',
    acheteur: 'particulier',
    documents: ['bdc-mb', 'facture', 'contrat', 'garantie', 'notice', 'cerfa-cession', 'cerfa-mandat', 'cerfa-13750', 'pv-livraison'],
    pieces: ['carte-grise', 'cni-acheteur', 'domicile-acheteur', 'permis-acheteur', 'controle-technique', 'non-gage'],
    piecesOptionnelles: ['kbis-vendeur']
  },
  {
    id: 'vente-pro-pro',
    label: 'Vente entre professionnels',
    description: 'Vous vendez à un autre garage ou marchand (revente, export, enchères).',
    vendeur: 'pro',
    acheteur: 'pro',
    documents: ['bdc-mb', 'facture', 'cerfa-cession', 'pv-livraison'],
    pieces: ['carte-grise', 'kbis-acheteur', 'non-gage'],
    piecesOptionnelles: ['controle-technique']
  },
  {
    id: 'reprise',
    label: 'Reprise ou achat à un particulier',
    description: "Vous rachetez le véhicule d'un particulier pour le revendre.",
    vendeur: 'particulier',
    acheteur: 'pro',
    documents: ['cerfa-cession', 'contrat', 'facture', 'pv-livraison'],
    pieces: ['carte-grise', 'cni-vendeur', 'non-gage'],
    piecesOptionnelles: ['controle-technique']
  },
  {
    id: 'vente-particuliers',
    label: 'Vente entre particuliers',
    description: 'Un particulier vend son véhicule à un autre particulier.',
    vendeur: 'particulier',
    acheteur: 'particulier',
    documents: ['cerfa-cession', 'contrat', 'pv-livraison'],
    pieces: ['carte-grise', 'cni-vendeur', 'cni-acheteur', 'controle-technique', 'non-gage'],
    piecesOptionnelles: []
  },
  {
    id: 'import-ue',
    label: "Véhicule importé de l'UE",
    description: 'Véhicule acheté dans un autre pays de l’UE, revendu ou immatriculé en France (quitus fiscal inclus).',
    vendeur: 'pro',
    acheteur: 'particulier',
    documents: ['facture', 'contrat', 'garantie', 'notice', 'quitus-fiscal', 'cerfa-mandat', 'cerfa-13750', 'pv-livraison'],
    pieces: ['cg-etrangere', 'facture-achat', 'cni-acheteur', 'domicile-acheteur', 'permis-acheteur', 'controle-technique'],
    piecesOptionnelles: ['coc']
  },
  {
    id: 'export',
    label: 'Vente à l’export',
    description: "L'acheteur emmène le véhicule hors de France.",
    vendeur: 'pro',
    acheteur: 'particulier',
    documents: ['bdc-mb', 'facture', 'contrat', 'cerfa-cession', 'pv-livraison'],
    pieces: ['carte-grise', 'cni-acheteur', 'non-gage'],
    piecesOptionnelles: []
  }
];

export const PARCOURS_LIBRE = {
  id: 'libre',
  label: 'Dossier libre',
  description: 'Choisissez vous-même les documents.',
  vendeur: null,
  acheteur: null,
  documents: [],
  pieces: ['carte-grise'],
  piecesOptionnelles: []
};

export function getParcours(id) {
  return PARCOURS.find((p) => p.id === id) || PARCOURS_LIBRE;
}

/** Données initiales d'un dossier créé depuis un parcours. */
export function initialDataForParcours(id) {
  const p = getParcours(id);
  const data = { parcours: p.id, selectedDocuments: [...p.documents] };
  if (p.vendeur) data.societe = { type: p.vendeur };
  if (p.acheteur) data.client = { type: p.acheteur };
  return data;
}
