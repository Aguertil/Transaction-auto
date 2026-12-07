import express from 'express';
import User from '../models/User.js';
import { authenticateToken } from '../middleware/auth.js';
import { getStripe } from '../services/stripeBilling.js';
import { getFrontendBaseUrl } from '../config/frontend.js';
import { offre, paiementActif, estPro, dossiersUtilisesCeMois } from '../services/offre.js';

const router = express.Router();

/**
 * GET /api/billing/offre — état de l'offre pour le compte connecté
 */
router.get('/offre', authenticateToken, async (req, res) => {
  try {
    const o = offre();
    res.json({
      paiementActif: paiementActif(),
      pro: estPro(req.user),
      prixProHT: o.prixProHT,
      dossiersGratuitsParMois: o.dossiersGratuitsParMois,
      utilisesCeMois: await dossiersUtilisesCeMois(req.user._id),
      abonnement: req.user.stripeSubscriptionStatus || null,
      expireLe: req.user.subscriptionExpiresAt || null,
      portail: Boolean(req.user.stripeCustomerId)
    });
  } catch (error) {
    console.error('offre:', error);
    res.status(500).json({ error: 'Erreur lors de la lecture de l’offre' });
  }
});

/**
 * POST /api/billing/create-checkout-session
 * Crée une session Stripe Checkout (abonnement) et renvoie l'URL de paiement.
 */
router.post('/create-checkout-session', authenticateToken, async (req, res) => {
  try {
    const priceId = process.env.STRIPE_PRICE_ID;
    const stripe = getStripe();
    const frontendUrl = getFrontendBaseUrl();

    if (!stripe || !priceId) {
      return res.status(503).json({
        error: 'Paiement non configuré',
        message: 'STRIPE_SECRET_KEY et STRIPE_PRICE_ID doivent être définis sur le serveur'
      });
    }


    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ error: 'Utilisateur introuvable' });
    }

    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { userId: user._id.toString() }
      });
      customerId = customer.id;
      user.stripeCustomerId = customerId;
      await user.save();
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${frontendUrl}/dashboard?checkout=success`,
      cancel_url: `${frontendUrl}/dashboard?checkout=cancel`,
      metadata: { userId: user._id.toString() },
      subscription_data: {
        metadata: { userId: user._id.toString() }
      },
      allow_promotion_codes: true,
      locale: 'fr',
      tax_id_collection: { enabled: true },
      billing_address_collection: 'auto',
      customer_update: { address: 'auto', name: 'auto' }
    });

    if (!session.url) {
      return res.status(500).json({ error: 'Session Stripe sans URL' });
    }

    res.json({ url: session.url });
  } catch (error) {
    console.error('create-checkout-session:', error);
    res.status(500).json({
      error: 'Impossible de créer la session de paiement',
      message: error.message
    });
  }
});

/**
 * POST /api/billing/create-portal-session
 * Portail client Stripe (modifier carte, annuler, etc.)
 */
router.post('/create-portal-session', authenticateToken, async (req, res) => {
  try {
    const stripe = getStripe();
    const frontendUrl = getFrontendBaseUrl();

    if (!stripe) {
      return res.status(503).json({ error: 'Stripe non configuré' });
    }


    const user = await User.findById(req.user._id);
    if (!user?.stripeCustomerId) {
      return res.status(400).json({
        error: 'Aucun client Stripe',
        message: 'Abonnez-vous d’abord via le bouton Premium.'
      });
    }

    const portal = await stripe.billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: `${frontendUrl}/dashboard`
    });

    res.json({ url: portal.url });
  } catch (error) {
    console.error('create-portal-session:', error);
    res.status(500).json({
      error: 'Impossible d’ouvrir le portail de facturation',
      message: error.message
    });
  }
});

export default router;
