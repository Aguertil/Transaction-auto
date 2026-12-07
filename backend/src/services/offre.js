/**
 * Offre payante : abonnement Pro illimité ; sans abonnement, un nombre de
 * dossiers gratuits par mois civil. Désactivé tant que OFFRE_PAYANTE n'est
 * pas à « true » (décision du 07/12/2026 : gratuit pour l'instant) ; il faut
 * aussi le paiement Stripe configuré, sinon personne ne pourrait payer.
 */
import Dossier from '../models/Dossier.js';

export const offre = () => ({
  dossiersGratuitsParMois: Number(process.env.OFFRE_DOSSIERS_GRATUITS || 3),
  prixProHT: Number(process.env.OFFRE_PRIX_PRO_HT || 19)
});

export const paiementActif = () => process.env.OFFRE_PAYANTE === 'true'
  && Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID);

export function estPro(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'premium') return false;
  return !user.subscriptionExpiresAt || new Date(user.subscriptionExpiresAt) > new Date();
}

export function debutDuMois(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** Dossiers dont la 1re génération a eu lieu ce mois-ci (les régénérations sont gratuites). */
export async function dossiersUtilisesCeMois(userId) {
  return Dossier.countDocuments({ userId, premiereGenerationAt: { $gte: debutDuMois() } });
}

/** Le dossier peut-il être généré ? { ok, raison, utilises, gratuits } */
export async function peutGenerer(user, dossier) {
  const { dossiersGratuitsParMois } = offre();
  if (!paiementActif() || estPro(user) || dossier.premiereGenerationAt) {
    return { ok: true };
  }
  const utilises = await dossiersUtilisesCeMois(user._id);
  if (utilises < dossiersGratuitsParMois) return { ok: true, utilises, gratuits: dossiersGratuitsParMois };
  return { ok: false, utilises, gratuits: dossiersGratuitsParMois };
}
