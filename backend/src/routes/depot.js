/**
 * Espace public du client (lien envoyé par le garage, valable 7 jours) :
 * le client saisit ses informations et peut photographier ses pièces pour
 * un préremplissage automatique. Les fichiers sont lus puis oubliés.
 */
import express from 'express';
import multer from 'multer';
import Dossier from '../models/Dossier.js';
import { processDocument, mergeExtractedData, analyserFichier } from '../services/documentOcr.js';
import { hashToken, CHAMPS_CLIENT, PIECES_CLIENT } from '../services/lienClient.js';
import { PIECES, getParcours } from '../services/parcours.js';
import { computeStatut } from '../services/dossierStatus.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => {
    const ok = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'].includes(file.mimetype);
    cb(ok ? null : new Error('Format non supporté. Utilisez une photo (JPG, PNG) ou un PDF.'), ok);
  }
});

async function findByToken(req, res) {
  const token = String(req.params.token || '');
  if (token.length < 20 || token.length > 100) {
    res.status(404).json({ error: 'Lien invalide ou expiré' });
    return null;
  }
  const dossier = await Dossier.findOne({ 'lienClient.tokenHash': hashToken(token) });
  if (!dossier || !dossier.lienClient?.expiresAt || dossier.lienClient.expiresAt < new Date()
    || ['termine', 'archive'].includes(dossier.statut)) {
    res.status(404).json({ error: 'Lien invalide ou expiré' });
    return null;
  }
  return dossier;
}

/** Pièces du parcours que le client peut fournir lui-même. */
function piecesPourClient(dossier) {
  const p = getParcours(dossier.parcours);
  return [...p.pieces, ...p.piecesOptionnelles]
    .filter((id) => PIECES_CLIENT[id])
    .filter((id) => id !== 'kbis-acheteur' || dossier.client?.type === 'pro')
    .map((id) => ({ id, label: PIECES[id].label, recu: !!dossier.pieces?.[id]?.recu }));
}

/** GET /api/depot/:token — ce que le client doit voir (sans ses données déjà saisies) */
router.get('/:token', async (req, res) => {
  try {
    const dossier = await findByToken(req, res);
    if (!dossier) return;
    const s = dossier.societe || {};
    const v = dossier.vehicule || {};
    const filledCount = CHAMPS_CLIENT.filter((k) => dossier.client?.[k]).length;
    res.json({
      vendeur: s.type === 'pro' ? s.raisonSociale : [s.prenom, s.nom].filter(Boolean).join(' '),
      vehicule: [v.marque, v.modele].filter(Boolean).join(' '),
      acheteurPro: dossier.client?.type === 'pro',
      dejaRempli: filledCount > 0,
      pieces: piecesPourClient(dossier),
      expiresAt: dossier.lienClient.expiresAt
    });
  } catch (error) {
    console.error('Erreur dépôt client:', error);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

/** POST /api/depot/:token/lecture — photos des pièces → champs proposés au client */
router.post('/:token/lecture', upload.any(), async (req, res) => {
  try {
    const dossier = await findByToken(req, res);
    if (!dossier) return;
    // Photos déposées en vrac (champ « auto ») ou rangées par pièce
    const files = (req.files || []).filter((f) => f.fieldname === 'auto' || PIECES_CLIENT[f.fieldname]);
    if (!files.length) return res.status(400).json({ error: 'Aucune photo reçue' });

    const pieceDuType = Object.fromEntries(
      Object.entries(PIECES_CLIENT).map(([pieceId, type]) => [type, pieceId])
    );
    const attendues = new Set(piecesPourClient(dossier).map((p) => p.id));
    const analyses = await Promise.all(
      files.map(async (f) => {
        const r = f.fieldname === 'auto'
          ? await analyserFichier(f.buffer, f.mimetype, f.originalname)
          : await processDocument(f.buffer, f.mimetype, PIECES_CLIENT[f.fieldname]);
        const pieceId = f.fieldname === 'auto' ? pieceDuType[r.documentType] : f.fieldname;
        return { ...r, pieceId: attendues.has(pieceId) ? pieceId : null };
      })
    );
    const results = analyses.filter((r) => r.pieceId);
    const merged = mergeExtractedData(results);
    // Un Kbis remplit la partie « société » : ici, c'est l'acheteur
    const fromKbis = merged.societe || {};
    const propose = {};
    for (const k of CHAMPS_CLIENT) {
      const val = merged.client?.[k] || (dossier.client?.type === 'pro' ? fromKbis[k] : undefined);
      if (val) propose[k] = String(val).slice(0, 200);
    }

    const pieces = { ...(dossier.pieces || {}) };
    for (const r of results) pieces[r.pieceId] = { recu: true, at: new Date(), source: 'client' };
    dossier.pieces = pieces;
    dossier.markModified('pieces');
    dossier.lienClient.lastUseAt = new Date();
    await dossier.save();

    res.json({
      champs: propose,
      pieces: piecesPourClient(dossier),
      reconnues: analyses.map((r) => ({ type: r.documentType, pieceId: r.pieceId }))
    });
  } catch (error) {
    console.error('Erreur lecture dépôt client:', error);
    res.status(500).json({ error: 'Lecture impossible. Vous pouvez saisir vos informations à la main.' });
  }
});

/** POST /api/depot/:token — le client envoie ses informations */
router.post('/:token', async (req, res) => {
  try {
    const dossier = await findByToken(req, res);
    if (!dossier) return;
    const body = req.body || {};
    const client = { ...(dossier.client || {}) };
    let n = 0;
    for (const k of CHAMPS_CLIENT) {
      if (typeof body[k] === 'string' && body[k].trim()) {
        client[k] = body[k].trim().slice(0, 200);
        n += 1;
      }
    }
    if (!n) return res.status(400).json({ error: 'Aucune information reçue' });
    dossier.client = client;
    dossier.markModified('client');
    dossier.lienClient.lastUseAt = new Date();
    dossier.statut = computeStatut(dossier);
    await dossier.save();
    res.json({ ok: true });
  } catch (error) {
    console.error('Erreur dépôt client:', error);
    res.status(500).json({ error: 'Envoi impossible, réessayez.' });
  }
});

export default router;
