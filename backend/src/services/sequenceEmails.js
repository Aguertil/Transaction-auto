/**
 * Séquence d'e-mails d'accueil des nouveaux comptes ActeDeVente.fr.
 *
 *   J0  bienvenue          : envoyé dès l'inscription
 *   J1  remplissage-auto   : déposer ses documents, le formulaire se remplit tout seul
 *   J3  premier-dossier    : relance si aucun document généré
 *       ou lien-client     : sinon, faire remplir l'acheteur depuis son téléphone
 *   J7  apres-vente        : les démarches à ne pas oublier après la vente
 *   J14 avis               : demander son avis
 *
 * Un passage par jour (GitHub Actions → POST /api/cron/sequence-emails).
 * Chaque étape a une fenêtre de 3 jours : un compte ancien ne reçoit pas toute
 * la séquence d'un coup, et un jour raté (API endormie) est rattrapé.
 * Au plus un e-mail par compte et par passage, et 20 h d'écart au minimum.
 */
import crypto from 'crypto';
import User from '../models/User.js';
import Dossier from '../models/Dossier.js';
import Document from '../models/Document.js';
import { JWT_SECRET } from '../config/jwt.js';
import { SITE_URL, esc, layout, plain, sendEmail } from './email.js';

const JOUR = 24 * 3600 * 1000;
const FENETRE_JOURS = 3;
const ECART_MIN = 20 * 3600 * 1000;

export const API_PUBLIC_URL = () => (process.env.API_PUBLIC_URL || 'https://api.actedevente.fr').replace(/\/$/, '');

/** Étapes, dans l'ordre. `jour` = jours écoulés depuis l'inscription. */
export const ETAPES = [
  { id: 'bienvenue', jour: 0 },
  { id: 'remplissage-auto', jour: 1 },
  { id: 'j3', jour: 3 },
  { id: 'apres-vente', jour: 7 },
  { id: 'avis', jour: 14 }
];
const DUREE_SEQUENCE = ETAPES.at(-1).jour + FENETRE_JOURS;

/**
 * Rattrapage des comptes créés avant la mise en service : pour eux, la séquence
 * démarre à cette date (J0 = bienvenue au passage de ce jour-là), comme s'ils
 * venaient de s'inscrire. Les comptes plus récents gardent leur propre date.
 */
export const RATTRAPAGE_DEPUIS = () => new Date(process.env.SEQUENCE_RATTRAPAGE_DEPUIS || '2026-12-21T00:00:00Z');

/** Plafond d'e-mails par passage (offre gratuite de Resend : 100 par jour). */
const MAX_PAR_PASSAGE = () => parseInt(process.env.SEQUENCE_MAX_PAR_PASSAGE || '90', 10);
/** Pause entre deux envois (Resend accepte 2 requêtes par seconde). */
const PAUSE_MS = () => parseInt(process.env.SEQUENCE_PAUSE_MS || '600', 10);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Date de départ de la séquence pour ce compte. */
export function debutSequence(user) {
  const inscription = new Date(user.createdAt || 0).getTime();
  return Math.max(inscription, RATTRAPAGE_DEPUIS().getTime());
}

const utm = (campagne) => `utm_source=email&utm_medium=sequence&utm_campaign=${campagne}`;
const lien = (chemin, campagne) => `${SITE_URL}${chemin}${chemin.includes('?') ? '&' : '?'}${utm(campagne)}`;

/* ------------------------------------------------------------------ */
/* Désabonnement                                                       */
/* ------------------------------------------------------------------ */

export function signatureDesabonnement(userId) {
  return crypto.createHmac('sha256', JWT_SECRET).update(`desabonnement:${userId}`).digest('base64url');
}

export function verifierDesabonnement(userId, signature) {
  if (!userId || !signature) return false;
  const a = Buffer.from(signatureDesabonnement(String(userId)));
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const urlDesabonnement = (userId) =>
  `${API_PUBLIC_URL()}/api/emails/desabonnement?u=${encodeURIComponent(String(userId))}&t=${signatureDesabonnement(String(userId))}`;

/* ------------------------------------------------------------------ */
/* Contenu                                                             */
/* ------------------------------------------------------------------ */

const bonjour = (user) => (user.prenom?.trim() ? `Bonjour ${esc(user.prenom.trim())},` : 'Bonjour,');
const estPro = (user) => user.accountType === 'pro';

/** Contenu de chaque e-mail : { subject, preheader, paragraphs, liste?, button?, after? } */
export const CONTENUS = {
  bienvenue: (user) => ({
    subject: 'Bienvenue sur ActeDeVente.fr',
    preheader: 'Vos documents de vente de véhicule, prêts en quelques minutes.',
    paragraphs: [
      bonjour(user),
      'Merci d’avoir créé votre compte sur ActeDeVente.fr. Vous pouvez dès maintenant préparer tous les papiers d’une vente de véhicule, au bon format et sans rien oublier :',
    ],
    liste: [
      '<strong>Certificat de cession</strong> (CERFA 15776), à remettre à l’acheteur',
      '<strong>Mandat d’immatriculation</strong> (CERFA 13757)',
      '<strong>Facture</strong> ou <strong>attestation de vente</strong>, et <strong>contrat de vente</strong>',
      ...(estPro(user) ? ['<strong>Dossiers de vente</strong> : un dossier par véhicule, avec la liste des pièces à réunir'] : [])
    ],
    button: { label: 'Préparer ma première vente', url: lien('/generate', 'bienvenue') },
    after: [
      'Astuce : pas besoin de tout taper. Déposez la carte grise et les pièces d’identité, le formulaire se remplit tout seul. On vous montre comment demain.',
      'À très vite,<br>L’équipe ActeDeVente.fr'
    ]
  }),

  'remplissage-auto': (user) => ({
    subject: 'Ne tapez plus rien : déposez vos documents, tout se remplit tout seul',
    preheader: 'Carte grise, pièce d’identité, Kbis : une photo suffit.',
    paragraphs: [
      bonjour(user),
      'Recopier un numéro VIN de 17 caractères ou une adresse depuis une carte grise, c’est long, et une faute de frappe peut faire rejeter le dossier par l’ANTS. Sur ActeDeVente.fr, vous n’avez plus à le faire.',
      '<strong>Comment ça marche :</strong>'
    ],
    liste: [
      '<strong>Déposez vos documents d’un coup</strong> dans la zone « Déposez les pièces du dossier » : carte grise, pièces d’identité, Kbis, justificatif de domicile. Photo ou PDF, depuis votre ordinateur ou en photographiant directement avec votre téléphone.',
      '<strong>Chaque document est reconnu tout seul</strong>, puis lu : immatriculation, VIN, marque, modèle, date de 1<sup>re</sup> immatriculation, puissance, nom et adresse du titulaire, identité de l’acheteur…',
      '<strong>Tous les champs sont remplis automatiquement</strong>, et les pièces reçues sont cochées dans la liste du dossier.',
      '<strong>Les incohérences sont signalées</strong> : par exemple si le vendeur n’est pas le titulaire de la carte grise, ou si le nom de l’acheteur diffère de sa pièce d’identité.'
    ],
    button: { label: 'Essayer avec ma carte grise', url: lien('/generate', 'remplissage-auto') },
    after: [
      'Vos photos servent uniquement à la lecture : elles ne sont jamais conservées. Relisez simplement les champs avant de générer vos documents.',
      'L’équipe ActeDeVente.fr'
    ]
  }),

  'premier-dossier': (user) => ({
    subject: 'Votre acte de vente en 5 minutes',
    preheader: 'Il ne vous reste que quelques champs à vérifier.',
    paragraphs: [
      bonjour(user),
      'Vous n’avez pas encore généré de documents sur ActeDeVente.fr. Si la vente approche, voici le chemin le plus court :'
    ],
    liste: [
      'Cliquez sur <strong>+ Nouveau dossier</strong> et choisissez votre situation : vente entre particuliers, garage vers particulier, reprise…',
      'Déposez la <strong>carte grise</strong> et les <strong>pièces d’identité</strong> : les champs se remplissent tout seuls.',
      'Vérifiez, cochez les documents voulus, puis téléchargez-les en PDF, prêts à imprimer et à signer.'
    ],
    button: { label: 'Créer mon dossier', url: lien('/generate', 'premier-dossier') },
    after: [
      'Un blocage, une question sur un cas particulier (véhicule sans carte grise, cotitulaires, succession) ? Répondez à cet e-mail, on vous aide.',
      'L’équipe ActeDeVente.fr'
    ]
  }),

  'lien-client': (user) => ({
    subject: 'Laissez l’acheteur remplir sa partie depuis son téléphone',
    preheader: 'Un lien à envoyer, et son identité arrive dans votre dossier.',
    paragraphs: [
      bonjour(user),
      'Pour vos prochaines ventes, gagnez encore du temps : dans un dossier, cliquez sur <strong>Créer le lien client</strong> et envoyez-le à l’acheteur (SMS, WhatsApp, e-mail ou QR code).'
    ],
    liste: [
      'L’acheteur ouvre le lien sur son téléphone, sans créer de compte.',
      'Il photographie sa pièce d’identité et son justificatif de domicile : ses coordonnées se remplissent toutes seules.',
      'Tout arrive directement dans votre dossier. Le lien expire au bout de 7 jours et vous pouvez le désactiver à tout moment.'
    ],
    button: { label: 'Ouvrir mes dossiers', url: lien('/dashboard', 'lien-client') },
    after: ['L’équipe ActeDeVente.fr']
  }),

  'apres-vente': (user) => ({
    subject: 'Après la vente : 3 démarches à ne pas oublier',
    preheader: 'Déclaration de cession, code de cession, double du certificat.',
    paragraphs: [
      bonjour(user),
      'Une fois le certificat de cession signé, le vendeur a encore quelques obligations. Les oublier peut vous rendre responsable des amendes de l’acheteur :'
    ],
    liste: [
      '<strong>Déclarer la cession sur le site de l’ANTS dans les 15 jours</strong>. Vous obtenez alors un code de cession.',
      '<strong>Remettre le code de cession à l’acheteur</strong> : il en a besoin pour immatriculer le véhicule à son nom.',
      '<strong>Garder un exemplaire du certificat de cession</strong> signé par les deux parties, avec l’heure de la vente.'
    ],
    button: { label: 'Lire le guide du code de cession', url: lien('/blog/code-de-cession-ants', 'apres-vente') },
    after: [
      'Bon à savoir : la carte grise est barrée et signée « Vendu le … à … h », et remise à l’acheteur avec le certificat de situation administrative (non-gage) de moins de 15 jours.',
      'L’équipe ActeDeVente.fr'
    ]
  }),

  avis: (user) => ({
    subject: 'Une question rapide sur ActeDeVente.fr',
    preheader: 'Votre avis nous aide à améliorer le site.',
    paragraphs: [
      bonjour(user),
      'Nous aimerions savoir ce que vous pensez d’ActeDeVente.fr.',
      '<strong>Qu’est-ce qui vous a fait gagner du temps, et qu’est-ce qui vous a manqué ?</strong>',
      'Répondez directement à cet e-mail, même en une ligne : chaque réponse est lue, et c’est ce qui décide des prochaines améliorations.'
    ],
    after: [
      estPro(user)
        ? 'Vous êtes un professionnel ? Dites-nous aussi combien de ventes vous traitez par mois et les documents qui vous manquent.'
        : 'Et si le site vous a été utile, parlez-en autour de vous : c’est gratuit pour démarrer.',
      'Merci,<br>Mohamed, ActeDeVente.fr'
    ]
  })
};

/** Construit l'e-mail prêt à envoyer pour une étape (variante déjà choisie). */
export function construireEmail(user, variante) {
  const c = CONTENUS[variante](user);
  const unsubscribeUrl = urlDesabonnement(user._id);
  return {
    to: user.email,
    subject: c.subject,
    html: layout({ ...c, unsubscribeUrl }),
    text: plain({ ...c, unsubscribeUrl }),
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
    },
    tags: [{ name: 'sequence', value: variante }]
  };
}

/* ------------------------------------------------------------------ */
/* Choix de l'étape                                                    */
/* ------------------------------------------------------------------ */

/** Le compte a-t-il déjà généré des documents ? */
export async function aDejaGenere(userId) {
  const [docs, dossiers] = await Promise.all([
    Document.countDocuments({ userId }),
    Dossier.countDocuments({ userId, premiereGenerationAt: { $ne: null } })
  ]);
  return docs + dossiers > 0;
}

/**
 * Étape à envoyer maintenant à ce compte, ou null.
 * @returns {{ etape: string, jour: number } | null}
 */
export function etapeDue(user, now = new Date()) {
  if (!user?.email || user.isActive === false || user.role === 'admin') return null;
  if (user.emails?.desabonne) return null;
  const debut = debutSequence(user);
  const jours = Math.floor((now.getTime() - debut) / JOUR);
  if (jours < 0 || jours >= DUREE_SEQUENCE) return null;

  const envoyes = user.emails?.sequence || [];
  const dernier = envoyes.reduce((m, e) => Math.max(m, new Date(e.at).getTime()), 0);
  if (dernier && now.getTime() - dernier < ECART_MIN) return null;

  const dejaFaits = new Set(envoyes.map((e) => e.etape));
  const due = ETAPES.find((e) => !dejaFaits.has(e.id) && jours >= e.jour && jours < e.jour + FENETRE_JOURS);
  return due ? { etape: due.id, jour: due.jour } : null;
}

async function choisirVariante(user, etape, dejaGenere) {
  if (etape !== 'j3') return etape;
  return (await dejaGenere(user._id)) ? 'lien-client' : 'premier-dossier';
}

async function marquerEnvoye(user, etape, variante, now) {
  const entree = { etape, variante, at: now };
  await User.updateOne({ _id: user._id }, { $push: { 'emails.sequence': entree } });
  user.emails = { ...(user.emails || {}), sequence: [...(user.emails?.sequence || []), entree] };
}

/**
 * Envoie l'e-mail de bienvenue juste après l'inscription.
 * Ne lève jamais d'erreur (l'inscription ne doit pas échouer à cause d'un e-mail).
 */
export async function envoyerBienvenue(user, { send = sendEmail, now = new Date() } = {}) {
  try {
    if (etapeDue(user, now)?.etape !== 'bienvenue') return false;
    const ok = await send(construireEmail(user, 'bienvenue'));
    if (ok) await marquerEnvoye(user, 'bienvenue', 'bienvenue', now);
    return ok;
  } catch (error) {
    console.error('[sequence] bienvenue :', error.message);
    return false;
  }
}

/**
 * Passage quotidien : envoie l'étape due à chaque compte récent.
 * @returns {Promise<{candidats:number, envoyes:object[], echecs:object[], dryRun:boolean}>}
 */
export async function lancerSequence({ dryRun = false, now = new Date(), send = sendEmail, dejaGenere = aDejaGenere, findUsers } = {}) {
  const depuis = new Date(now.getTime() - DUREE_SEQUENCE * JOUR);
  // Pendant le rattrapage, tous les comptes sont concernés
  const enRattrapage = now.getTime() < RATTRAPAGE_DEPUIS().getTime() + DUREE_SEQUENCE * JOUR;
  const filtre = { isActive: { $ne: false }, role: { $ne: 'admin' }, 'emails.desabonne': { $ne: true } };
  if (!enRattrapage) filtre.createdAt = { $gte: depuis };
  const users = findUsers
    ? await findUsers(depuis)
    : await User.find(filtre)
      .select('email prenom nom accountType role isActive createdAt emails');

  const rapport = { dryRun, candidats: users.length, envoyes: [], echecs: [], reportes: 0 };
  const max = MAX_PAR_PASSAGE();
  for (const user of users) {
    const due = etapeDue(user, now);
    if (!due) continue;
    if (rapport.envoyes.length + rapport.echecs.length >= max) { rapport.reportes += 1; continue; }
    const variante = await choisirVariante(user, due.etape, dejaGenere);
    const ligne = { etape: variante, email: user.email };
    if (dryRun) { rapport.envoyes.push(ligne); continue; }
    if (send === sendEmail && rapport.envoyes.length + rapport.echecs.length > 0) await pause(PAUSE_MS());
    const ok = await send(construireEmail(user, variante));
    if (ok) {
      await marquerEnvoye(user, due.etape, variante, now);
      rapport.envoyes.push(ligne);
    } else {
      rapport.echecs.push(ligne);
    }
  }
  return rapport;
}

/** Toutes les variantes, dans l'ordre (aperçu et e-mail de test). */
export const VARIANTES = ['bienvenue', 'remplissage-auto', 'premier-dossier', 'lien-client', 'apres-vente', 'avis'];

/** Envoie toute la séquence à une adresse de test (sans rien enregistrer). */
export async function envoyerTest(to, { send = sendEmail } = {}) {
  const fictif = { _id: 'test', email: to, prenom: 'Mohamed', accountType: 'pro' };
  const resultats = [];
  for (const v of VARIANTES) {
    const email = construireEmail(fictif, v);
    resultats.push({ etape: v, ok: await send({ ...email, subject: `[Test] ${email.subject}` }) });
  }
  return resultats;
}
