/**
 * Calcul du statut d'un dossier de vente et des informations manquantes.
 * Module sans dépendance : testé dans backend/test/dossierStatus.test.js
 */

const filled = (v) => v != null && String(v).trim() !== '';

/** Champs indispensables pour générer les documents d'une vente. */
export function missingFields(d = {}) {
  const missing = [];
  const s = d.societe || {};
  const c = d.client || {};
  const v = d.vehicule || {};
  const vente = d.vente || {};

  if (s.type === 'pro') {
    if (!filled(s.raisonSociale)) missing.push({ section: 'societe', field: 'raisonSociale', label: 'Raison sociale du vendeur' });
  } else if (!filled(s.nom)) {
    missing.push({ section: 'societe', field: 'nom', label: 'Nom du vendeur' });
  }
  if (!filled(s.adresse)) missing.push({ section: 'societe', field: 'adresse', label: 'Adresse du vendeur' });

  if (c.type === 'pro') {
    if (!filled(c.raisonSociale)) missing.push({ section: 'client', field: 'raisonSociale', label: "Raison sociale de l'acheteur" });
  } else {
    if (!filled(c.nom)) missing.push({ section: 'client', field: 'nom', label: "Nom de l'acheteur" });
    if (!filled(c.prenom)) missing.push({ section: 'client', field: 'prenom', label: "Prénom de l'acheteur" });
  }
  if (!filled(c.adresse)) missing.push({ section: 'client', field: 'adresse', label: "Adresse de l'acheteur" });
  if (!filled(c.codePostal)) missing.push({ section: 'client', field: 'codePostal', label: "Code postal de l'acheteur" });
  if (!filled(c.ville)) missing.push({ section: 'client', field: 'ville', label: "Ville de l'acheteur" });

  if (!filled(v.immatriculation)) missing.push({ section: 'vehicule', field: 'immatriculation', label: 'Immatriculation (A)' });
  if (!filled(v.vin)) missing.push({ section: 'vehicule', field: 'vin', label: 'Numéro VIN (E)' });
  if (!filled(v.marque)) missing.push({ section: 'vehicule', field: 'marque', label: 'Marque (D.1)' });
  if (!filled(v.modele)) missing.push({ section: 'vehicule', field: 'modele', label: 'Modèle' });

  if (!filled(vente.dateVente)) missing.push({ section: 'vente', field: 'dateVente', label: 'Date de la vente' });
  if (!filled(vente.prixTTC)) missing.push({ section: 'vente', field: 'prixTTC', label: 'Prix de vente' });
  if (!filled(vente.lieuSignature)) missing.push({ section: 'vente', field: 'lieuSignature', label: 'Lieu de signature' });
  return missing;
}

/**
 * Statut affiché :
 * - statut posé à la main (terminé, archivé) en priorité ;
 * - « généré » dès qu'au moins une génération a eu lieu ;
 * - « prêt » si rien ne manque, sinon « à compléter ».
 */
export function computeStatut(d = {}) {
  if (d.statutManuel) return d.statutManuel;
  if (Array.isArray(d.generations) && d.generations.length > 0) return 'genere';
  return missingFields(d).length === 0 ? 'pret' : 'a-completer';
}

/** Libellé court du dossier pour les listes : acheteur + véhicule. */
export function dossierTitle(d = {}) {
  const c = d.client || {};
  const v = d.vehicule || {};
  const acheteur = c.type === 'pro'
    ? c.raisonSociale
    : [c.nom, c.prenom].filter(filled).join(' ');
  const vehicule = [v.marque, v.modele || v.denominationCommerciale].filter(filled).join(' ');
  return {
    acheteur: filled(acheteur) ? String(acheteur).toUpperCase() : 'Acheteur à renseigner',
    vehicule: filled(vehicule) ? vehicule : 'Véhicule à renseigner',
    immatriculation: v.immatriculation || ''
  };
}
