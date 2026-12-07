import mongoose from 'mongoose';

/**
 * Dossier de vente : une opération (un véhicule, un vendeur, un acheteur)
 * regroupant les données saisies, les pièces et les générations de documents.
 */
export const DOSSIER_STATUTS = ['a-completer', 'pret', 'genere', 'termine', 'archive'];

const generationSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    documents: [String]
  },
  { _id: false }
);

const dossierSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    parcours: { type: String, default: 'libre' },
    statut: { type: String, enum: DOSSIER_STATUTS, default: 'a-completer', index: true },
    // Statut posé à la main (terminé / archivé) : prioritaire sur le statut calculé
    statutManuel: { type: String, enum: [null, 'termine', 'archive'], default: null },
    societe: { type: mongoose.Schema.Types.Mixed, default: {} },
    client: { type: mongoose.Schema.Types.Mixed, default: {} },
    vehicule: { type: mongoose.Schema.Types.Mixed, default: {} },
    vente: { type: mongoose.Schema.Types.Mixed, default: {} },
    vendeurUE: { type: mongoose.Schema.Types.Mixed, default: {} },
    selectedDocuments: [String],
    generations: [generationSchema],
    // Date de la 1re génération : sert au décompte des dossiers gratuits du mois
    premiereGenerationAt: { type: Date, default: null },
    note: { type: String, default: '', maxlength: 2000 },
    // Pièces du parcours : { [pieceId]: { recu: true, at, source: 'garage' | 'client' | 'lecture' } }
    // Les fichiers eux-mêmes ne sont pas conservés (lus puis oubliés).
    pieces: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Valeurs lues automatiquement, par document : { 'carte-grise': { at, vehicule: {...} }, cni: { at, client: {...} } }
    lectures: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Lien envoyé au client pour qu'il saisisse ses informations depuis son téléphone
    lienClient: {
      tokenHash: { type: String, default: null, index: true, sparse: true },
      expiresAt: { type: Date, default: null },
      lastUseAt: { type: Date, default: null }
    },
    accountDeletedAt: { type: Date, default: undefined }
  },
  { timestamps: true, minimize: false }
);

dossierSchema.index({ userId: 1, updatedAt: -1 });

// RGPD : dossiers d'un compte supprimé effacés 6 mois après la suppression
dossierSchema.index(
  { accountDeletedAt: 1 },
  { name: 'deleted_account_dossiers_ttl_6_mois', expireAfterSeconds: 60 * 60 * 24 * 182 }
);

const Dossier = mongoose.model('Dossier', dossierSchema);

export default Dossier;
