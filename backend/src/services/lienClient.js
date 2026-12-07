import crypto from 'crypto';

/** Durée de validité du lien envoyé au client. */
export const LIEN_CLIENT_JOURS = 7;

export const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

/** Champs que le client peut renseigner lui-même (acheteur particulier ou pro). */
export const CHAMPS_CLIENT = [
  'nom', 'prenom', 'raisonSociale', 'siret', 'dateNaissance', 'lieuNaissance',
  'adresse', 'codePostal', 'ville', 'telephone', 'email'
];

/** Pièces que le client peut fournir depuis son téléphone (lecture automatique). */
export const PIECES_CLIENT = {
  'cni-acheteur': 'cni',
  'domicile-acheteur': 'domicile',
  'kbis-acheteur': 'kbis'
};
