/**
 * E-mails de la séquence d'accueil :
 *   POST /api/cron/sequence-emails        passage quotidien (GitHub Actions, jeton OIDC)
 *        ?dry=1                           simulation : liste ce qui partirait, sans rien envoyer
 *        ?test=adresse                    envoie toute la séquence à une adresse d'admin
 *   GET  /api/emails/desabonnement        page de confirmation
 *   POST /api/emails/desabonnement        désabonnement (bouton ou « un clic » de la messagerie)
 */
import express from 'express';
import User from '../models/User.js';
import { SEQUENCE_AUDIENCE, verifyGithubOidc } from '../services/githubOidc.js';
import { envoyerTest, lancerSequence, verifierDesabonnement } from '../services/sequenceEmails.js';
import { SITE_URL, esc } from '../services/email.js';

export const cronRouter = express.Router();
export const emailsRouter = express.Router();

async function autorise(req) {
  const jeton = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jeton) return false;
  return verifyGithubOidc(jeton, {
    repository: process.env.SEQUENCE_REPOSITORY || 'Aguertil/Transaction-auto',
    audience: SEQUENCE_AUDIENCE,
    ref: 'refs/heads/main',
    events: ['schedule', 'workflow_dispatch']
  });
}

/** Adresses autorisées pour l'envoi de test : admins du site et adresse de réponse. */
async function adresseDeTestAutorisee(adresse) {
  const a = String(adresse || '').trim().toLowerCase();
  if (!a) return false;
  const env = [process.env.ADMIN_EMAIL, process.env.EMAILS_REPONSE || 'mbauto057@gmail.com']
    .filter(Boolean).map((e) => e.toLowerCase());
  if (env.includes(a)) return true;
  return Boolean(await User.findOne({ email: a, role: 'admin' }));
}

const masquer = (email) => email.replace(/^(.).*(@.*)$/, '$1…$2');

cronRouter.post('/sequence-emails', async (req, res) => {
  if (!(await autorise(req))) return res.status(401).json({ error: 'Non autorisé' });
  try {
    if (req.query.test) {
      if (!(await adresseDeTestAutorisee(req.query.test))) {
        return res.status(400).json({ error: 'Adresse de test non autorisée (admin uniquement)' });
      }
      const resultats = await envoyerTest(String(req.query.test).trim());
      return res.json({ test: masquer(String(req.query.test)), resultats });
    }
    const rapport = await lancerSequence({ dryRun: req.query.dry === '1' });
    console.log(`[sequence] ${rapport.dryRun ? 'simulation : ' : ''}${rapport.envoyes.length} envoyé(s), ${rapport.echecs.length} échec(s), ${rapport.reportes} reporté(s), ${rapport.candidats} compte(s)`);
    // Pas d'adresses complètes dans la réponse (journaux de GitHub Actions)
    res.json({
      ...rapport,
      envoyes: rapport.envoyes.map((l) => ({ ...l, email: masquer(l.email) })),
      echecs: rapport.echecs.map((l) => ({ ...l, email: masquer(l.email) }))
    });
  } catch (error) {
    console.error('[sequence] erreur :', error);
    res.status(500).json({ error: 'Erreur pendant l’envoi de la séquence' });
  }
});

const page = (titre, corps) => `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(titre)} · ActeDeVente.fr</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#f4f6f5;margin:0;padding:48px 16px">
<main style="max-width:480px;margin:auto;background:#fff;border:1px solid #e2e8e6;border-radius:8px;padding:28px 32px">
<p style="margin:0 0 16px;font-weight:700;color:#007f72">ActeDeVente.fr</p><h1 style="font-size:20px;margin:0 0 12px">${esc(titre)}</h1>${corps}
<p style="margin:24px 0 0"><a href="${SITE_URL}" style="color:#007f72">Retour au site</a></p></main></body></html>`;

emailsRouter.get('/desabonnement', (req, res) => {
  const { u, t } = req.query;
  if (!verifierDesabonnement(u, t)) {
    return res.status(400).type('html').send(page('Lien invalide', '<p>Ce lien de désabonnement n’est pas valide. Écrivez-nous en répondant à l’un de nos e-mails.</p>'));
  }
  res.type('html').send(page('Ne plus recevoir nos conseils par e-mail ?',
    `<p>Vous ne recevrez plus les e-mails de conseils d’ActeDeVente.fr. Votre compte et vos documents restent inchangés.</p>
<form method="post"><input type="hidden" name="u" value="${esc(u)}"><input type="hidden" name="t" value="${esc(t)}">
<button type="submit" style="background:#007f72;color:#fff;border:0;border-radius:6px;padding:12px 22px;font-size:15px;font-weight:600;cursor:pointer">Confirmer le désabonnement</button></form>`));
});

emailsRouter.post('/desabonnement', express.urlencoded({ extended: false }), async (req, res) => {
  // « Un clic » (RFC 8058) : paramètres dans l'URL ; bouton de la page : dans le formulaire
  const u = req.query.u || req.body?.u;
  const t = req.query.t || req.body?.t;
  if (!verifierDesabonnement(u, t)) return res.status(400).type('html').send(page('Lien invalide', '<p>Ce lien de désabonnement n’est pas valide.</p>'));
  try {
    await User.updateOne({ _id: u }, { $set: { 'emails.desabonne': true, 'emails.desabonneAt': new Date() } });
    res.type('html').send(page('C’est fait', '<p>Vous ne recevrez plus nos e-mails de conseils.</p>'));
  } catch (error) {
    console.error('[sequence] désabonnement :', error.message);
    res.status(500).type('html').send(page('Erreur', '<p>Réessayez dans quelques minutes.</p>'));
  }
});
