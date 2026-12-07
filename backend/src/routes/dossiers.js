import express from 'express';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { authenticateToken } from '../middleware/auth.js';
import Dossier from '../models/Dossier.js';
import Document from '../models/Document.js';
import { generateAllDocuments } from '../services/documentGenerator.js';
import { computeStatut, missingFields, dossierTitle } from '../services/dossierStatus.js';
import { PARCOURS, PARCOURS_LIBRE, PIECES, initialDataForParcours } from '../services/parcours.js';
import { hashToken, LIEN_CLIENT_JOURS } from '../services/lienClient.js';
import { peutGenerer, offre } from '../services/offre.js';

const router = express.Router();
router.use(authenticateToken);

const SECTIONS = ['societe', 'client', 'vehicule', 'vente', 'vendeurUE'];

/** Garde uniquement les valeurs simples (texte, nombre, booléen) d'une section. */
function cleanSection(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('$') || k.includes('.')) continue;
    if (typeof v === 'string') out[k] = v.slice(0, 500);
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return out;
}

function applyBody(dossier, body = {}) {
  for (const s of SECTIONS) {
    if (body[s] !== undefined) {
      dossier[s] = cleanSection(body[s]);
      dossier.markModified(s);
    }
  }
  if (typeof body.parcours === 'string') dossier.parcours = body.parcours.slice(0, 50);
  if (Array.isArray(body.selectedDocuments)) {
    dossier.selectedDocuments = body.selectedDocuments.filter((t) => typeof t === 'string').slice(0, 20);
  }
  if (typeof body.note === 'string') dossier.note = body.note.slice(0, 2000);
  if (body.lectures && typeof body.lectures === 'object' && !Array.isArray(body.lectures)) {
    const lectures = { ...(dossier.lectures || {}) };
    for (const docType of ['carte-grise', 'cni', 'domicile', 'kbis']) {
      const l = body.lectures[docType];
      if (!l || typeof l !== 'object') continue;
      lectures[docType] = {
        at: new Date(),
        societe: cleanSection(l.societe),
        client: cleanSection(l.client),
        vehicule: cleanSection(l.vehicule)
      };
    }
    dossier.lectures = lectures;
    dossier.markModified('lectures');
  }
}

function serialize(d) {
  const obj = d.toObject ? d.toObject() : d;
  const lien = obj.lienClient || {};
  return {
    ...obj,
    lienClient: { actif: !!(lien.tokenHash && lien.expiresAt && new Date(lien.expiresAt) > new Date()), expiresAt: lien.expiresAt || null, lastUseAt: lien.lastUseAt || null },
    id: String(obj._id),
    titre: dossierTitle(obj),
    manquants: missingFields(obj)
  };
}

async function findOwned(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).json({ error: 'Dossier introuvable' });
    return null;
  }
  const dossier = await Dossier.findOne({ _id: req.params.id, userId: req.user._id });
  if (!dossier) res.status(404).json({ error: 'Dossier introuvable' });
  return dossier;
}

/** GET /api/dossiers/parcours — parcours proposés et pièces associées */
router.get('/parcours', (_req, res) => {
  res.json({ parcours: [...PARCOURS, PARCOURS_LIBRE], pieces: PIECES });
});

/** GET /api/dossiers?statut=pret — liste + compteurs par statut */
router.get('/', async (req, res) => {
  try {
    const filter = { userId: req.user._id };
    const statut = typeof req.query.statut === 'string' ? req.query.statut : '';
    if (statut === 'en-cours') filter.statut = { $in: ['a-completer', 'pret', 'genere'] };
    else if (statut) filter.statut = statut;
    else filter.statut = { $ne: 'archive' };

    const [dossiers, counts] = await Promise.all([
      Dossier.find(filter).sort({ updatedAt: -1 }).limit(200)
        .select('parcours statut statutManuel client vehicule societe vente generations updatedAt createdAt'),
      Dossier.aggregate([
        { $match: { userId: req.user._id } },
        { $group: { _id: '$statut', n: { $sum: 1 } } }
      ])
    ]);
    const compteurs = Object.fromEntries(counts.map((c) => [c._id, c.n]));
    res.json({
      dossiers: dossiers.map((d) => {
        const o = d.toObject();
        return {
          id: String(o._id),
          parcours: o.parcours,
          statut: o.statut,
          titre: dossierTitle(o),
          nbGenerations: (o.generations || []).length,
          updatedAt: o.updatedAt,
          createdAt: o.createdAt
        };
      }),
      compteurs
    });
  } catch (error) {
    console.error('Erreur liste dossiers:', error);
    res.status(500).json({ error: 'Erreur lors de la récupération des dossiers' });
  }
});

/** POST /api/dossiers — crée un dossier (brouillon) */
router.post('/', async (req, res) => {
  try {
    const count = await Dossier.countDocuments({ userId: req.user._id, statut: { $ne: 'archive' } });
    if (count >= 1000) {
      return res.status(429).json({ error: 'Trop de dossiers ouverts : archivez les anciens.' });
    }
    const dossier = new Dossier({ userId: req.user._id });
    // Création depuis un parcours : statuts des parties et documents préremplis
    if (typeof req.body?.parcours === 'string') {
      applyBody(dossier, initialDataForParcours(req.body.parcours));
    }
    applyBody(dossier, req.body);
    // Compte pro : la société du compte devient le vendeur pro (vente) ou
    // l'acheteur pro (reprise auprès d'un particulier)
    if (req.user.accountType === 'pro' && req.user.societe?.raisonSociale) {
      const sc = req.user.societe;
      const company = {
        type: 'pro',
        raisonSociale: sc.raisonSociale || '', siret: sc.siret || '', numeroTVA: sc.numeroTVA || '',
        adresse: sc.adresse || '', codePostal: sc.codePostal || '', ville: sc.ville || '',
        telephone: sc.telephone || '', email: req.user.email || ''
      };
      if (dossier.societe?.type === 'pro' && !dossier.societe.raisonSociale) {
        dossier.societe = { ...company, ...dossier.societe };
      } else if (dossier.societe?.type === 'particulier' && dossier.client?.type === 'pro' && !dossier.client.raisonSociale) {
        dossier.client = { ...company, ...dossier.client };
      }
    }
    // Compte particulier qui vend son véhicule : il est le vendeur
    if (req.user.accountType !== 'pro' && dossier.societe?.type === 'particulier' && !dossier.societe.nom) {
      dossier.societe = {
        nom: req.user.nom || '', prenom: req.user.prenom || '', email: req.user.email || '',
        ...dossier.societe
      };
    }
    dossier.statut = computeStatut(dossier);
    await dossier.save();
    res.status(201).json({ dossier: serialize(dossier) });
  } catch (error) {
    console.error('Erreur création dossier:', error);
    res.status(500).json({ error: 'Erreur lors de la création du dossier' });
  }
});

/** GET /api/dossiers/:id */
router.get('/:id', async (req, res) => {
  const dossier = await findOwned(req, res);
  if (dossier) res.json({ dossier: serialize(dossier) });
});

/** PUT /api/dossiers/:id — enregistre les données saisies */
router.put('/:id', async (req, res) => {
  try {
    const dossier = await findOwned(req, res);
    if (!dossier) return;
    applyBody(dossier, req.body);
    dossier.statut = computeStatut(dossier);
    await dossier.save();
    res.json({ dossier: serialize(dossier) });
  } catch (error) {
    console.error('Erreur enregistrement dossier:', error);
    res.status(500).json({ error: "Erreur lors de l'enregistrement du dossier" });
  }
});

/** POST /api/dossiers/:id/statut { statut: 'termine' | 'archive' | null } */
router.post('/:id/statut', async (req, res) => {
  try {
    const dossier = await findOwned(req, res);
    if (!dossier) return;
    const wanted = req.body?.statut ?? null;
    if (![null, 'termine', 'archive'].includes(wanted)) {
      return res.status(400).json({ error: 'Statut invalide' });
    }
    dossier.statutManuel = wanted;
    dossier.statut = computeStatut(dossier);
    await dossier.save();
    res.json({ dossier: serialize(dossier) });
  } catch (error) {
    console.error('Erreur statut dossier:', error);
    res.status(500).json({ error: 'Erreur lors du changement de statut' });
  }
});

/** POST /api/dossiers/:id/dupliquer — nouveau dossier avec la même société, pratique pour un garage */
router.post('/:id/dupliquer', async (req, res) => {
  try {
    const source = await findOwned(req, res);
    if (!source) return;
    // On garde le côté professionnel (le garage), pas le client ni le véhicule
    const proSeller = source.societe?.type === 'pro';
    const proBuyer = !proSeller && source.client?.type === 'pro';
    const copy = new Dossier({
      userId: req.user._id,
      parcours: source.parcours,
      societe: proSeller ? source.societe : { type: source.societe?.type || 'particulier' },
      client: proBuyer ? source.client : { type: source.client?.type || 'particulier' },
      selectedDocuments: source.selectedDocuments
    });
    copy.statut = computeStatut(copy);
    await copy.save();
    res.status(201).json({ dossier: serialize(copy) });
  } catch (error) {
    console.error('Erreur duplication dossier:', error);
    res.status(500).json({ error: 'Erreur lors de la duplication' });
  }
});

/** PUT /api/dossiers/:id/pieces/:pieceId { recu: true|false } — coche une pièce reçue */
router.put('/:id/pieces/:pieceId', async (req, res) => {
  try {
    const dossier = await findOwned(req, res);
    if (!dossier) return;
    const { pieceId } = req.params;
    if (!PIECES[pieceId]) return res.status(400).json({ error: 'Pièce inconnue' });
    const pieces = { ...(dossier.pieces || {}) };
    if (req.body?.recu) pieces[pieceId] = { recu: true, at: new Date(), source: req.body.source === 'lecture' ? 'lecture' : 'garage' };
    else delete pieces[pieceId];
    dossier.pieces = pieces;
    dossier.markModified('pieces');
    await dossier.save();
    res.json({ dossier: serialize(dossier) });
  } catch (error) {
    console.error('Erreur pièce dossier:', error);
    res.status(500).json({ error: 'Erreur lors de la mise à jour de la pièce' });
  }
});

/**
 * POST /api/dossiers/:id/lien-client — crée (ou remplace) le lien à envoyer au client.
 * Le jeton n'est renvoyé qu'une fois ; seule son empreinte est conservée.
 */
router.post('/:id/lien-client', async (req, res) => {
  try {
    const dossier = await findOwned(req, res);
    if (!dossier) return;
    const token = crypto.randomBytes(24).toString('base64url');
    dossier.lienClient = {
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + LIEN_CLIENT_JOURS * 24 * 3600 * 1000),
      lastUseAt: null
    };
    await dossier.save();
    res.status(201).json({ token, dossier: serialize(dossier) });
  } catch (error) {
    console.error('Erreur lien client:', error);
    res.status(500).json({ error: 'Erreur lors de la création du lien' });
  }
});

/** DELETE /api/dossiers/:id/lien-client — désactive le lien */
router.delete('/:id/lien-client', async (req, res) => {
  try {
    const dossier = await findOwned(req, res);
    if (!dossier) return;
    dossier.lienClient = { tokenHash: null, expiresAt: null, lastUseAt: null };
    await dossier.save();
    res.json({ dossier: serialize(dossier) });
  } catch (error) {
    console.error('Erreur lien client:', error);
    res.status(500).json({ error: 'Erreur lors de la désactivation du lien' });
  }
});

/** DELETE /api/dossiers/:id */
router.delete('/:id', async (req, res) => {
  try {
    const dossier = await findOwned(req, res);
    if (!dossier) return;
    await dossier.deleteOne();
    res.json({ ok: true });
  } catch (error) {
    console.error('Erreur suppression dossier:', error);
    res.status(500).json({ error: 'Erreur lors de la suppression' });
  }
});

/** POST /api/dossiers/:id/generate — génère le ZIP à partir des données enregistrées */
router.post('/:id/generate', async (req, res) => {
  try {
    const dossier = await findOwned(req, res);
    if (!dossier) return;
    if (req.body && Object.keys(req.body).length) applyBody(dossier, req.body);

    const selected = (dossier.selectedDocuments || []).length
      ? dossier.selectedDocuments
      : undefined;
    const data = {
      societe: dossier.societe || {},
      client: dossier.client || {},
      vehicule: dossier.vehicule || {},
      vente: dossier.vente || {},
      vendeurUE: dossier.vendeurUE || {},
      options: { selectedDocuments: selected, editable: !!req.body?.editable }
    };

    const droit = await peutGenerer(req.user, dossier);
    if (!droit.ok) {
      await dossier.save();
      return res.status(402).json({
        error: 'Dossiers gratuits du mois utilisés',
        message: `Vous avez utilisé vos ${droit.gratuits} dossiers gratuits ce mois-ci. Passez à l’offre Pro (${offre().prixProHT} € HT/mois, dossiers illimités) pour générer celui-ci. Vos données sont enregistrées.`,
        code: 'QUOTA'
      });
    }

    const zip = await generateAllDocuments(data);

    if (!dossier.premiereGenerationAt) dossier.premiereGenerationAt = new Date();
    dossier.generations.push({ at: new Date(), documents: selected || [] });
    if (dossier.generations.length > 50) dossier.generations = dossier.generations.slice(-50);
    dossier.statut = computeStatut(dossier);
    await dossier.save();

    // Statistiques d'administration (même enregistrement qu'avant les dossiers)
    try {
      await Document.insertMany((selected || []).map((type) => ({
        userId: req.user._id,
        source: 'account',
        type,
        fileName: `document-${type}.pdf`,
        clientData: data.client,
        vehiculeData: data.vehicule,
        societeData: data.societe,
        venteData: data.vente,
        vendeurUEData: data.vendeurUE
      })), { ordered: false });
    } catch (dbError) {
      console.warn('Erreur enregistrement documents:', dbError.message);
    }

    const immat = String(data.vehicule.immatriculation || 'dossier').replace(/[^A-Za-z0-9-]/g, '');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="documents-${immat || 'dossier'}.zip"`);
    res.send(zip);
  } catch (error) {
    console.error('Erreur génération dossier:', error);
    res.status(500).json({ error: 'Erreur lors de la génération des documents', message: error.message });
  }
});

export default router;
