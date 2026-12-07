/**
 * Offre affichée sur le site. Doit correspondre aux variables du serveur
 * OFFRE_PRIX_PRO_HT et OFFRE_DOSSIERS_GRATUITS (par défaut 19 et 3) et au
 * prix Stripe STRIPE_PRICE_ID.
 */
export const OFFRE = {
  // false = tout est gratuit (décision du 07/12/2026). Passer à true en même
  // temps que OFFRE_PAYANTE côté serveur.
  payant: false,
  prixProHT: 19,
  dossiersGratuitsParMois: 3
};
