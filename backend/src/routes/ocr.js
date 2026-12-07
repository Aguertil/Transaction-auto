import express from 'express';
import multer from 'multer';
import { processDocument, mergeExtractedData, analyserFichier } from '../services/documentOcr.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

// Lecture réservée aux comptes connectés (elle a un coût par document)
router.use(authenticateToken);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 12 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/tiff',
      'image/bmp',
      'image/heic',
      'application/pdf'
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Format non supporté. Utilisez JPG, PNG, WEBP ou PDF.'));
    }
  }
});

const DOCUMENT_TYPES = new Set(['carte-grise', 'kbis', 'cni', 'domicile']);

/**
 * POST /api/ocr/extract
 * Corps multipart : fichiers nommés selon le type (carte-grise, kbis, cni, domicile)
 * ou champ "documents" JSON : [{ field, type }]
 */
router.post('/extract', upload.any(), async (req, res) => {
  try {
    const files = req.files || [];
    if (!files.length) {
      return res.status(400).json({ error: 'Aucun fichier reçu' });
    }

    let typeMap = {};
    if (req.body.typeMap) {
      try {
        typeMap = JSON.parse(req.body.typeMap);
      } catch {
        return res.status(400).json({ error: 'typeMap JSON invalide' });
      }
    }

    const tasks = files.map((file) => {
      const documentType = typeMap[file.fieldname] || file.fieldname;
      if (!DOCUMENT_TYPES.has(documentType)) {
        throw new Error(`Type de document invalide: ${documentType}`);
      }
      return processDocument(file.buffer, file.mimetype, documentType);
    });

    const results = await Promise.all(tasks);
    const merged = mergeExtractedData(results);

    res.json({
      success: true,
      data: {
        societe: merged.societe,
        client: merged.client,
        vehicule: merged.vehicule
      },
      extractedFields: merged.extractedFields,
      warnings: merged.warnings,
      documents: results.map((r) => ({
        type: r.documentType,
        method: r.method,
        ocrConfidence: r.confidence,
        fieldConfidence: r.data.confidence,
        textPreview: r.textPreview,
        // Valeurs lues sur ce document seul : servent au contrôle de concordance
        champs: { societe: r.data.societe || {}, client: r.data.client || {}, vehicule: r.data.vehicule || {}, titulaire: r.data.titulaire || {} }
      }))
    });
  } catch (error) {
    console.error('Erreur OCR:', error);
    res.status(500).json({
      error: 'Erreur lors de la lecture des documents',
      message: error.message
    });
  }
});

/**
 * POST /api/ocr/auto
 * Plusieurs fichiers d'un coup, sans préciser leur type : chaque pièce est
 * reconnue, puis lue si c'est une carte grise, une pièce d'identité, un Kbis
 * ou un justificatif de domicile.
 */
router.post('/auto', upload.any(), async (req, res) => {
  try {
    const files = req.files || [];
    if (!files.length) {
      return res.status(400).json({ error: 'Aucun fichier reçu' });
    }
    // Nom d'origine en UTF-8 (multer le décode en latin1)
    const nom = (f) => Buffer.from(f.originalname || '', 'latin1').toString('utf8');

    const results = await Promise.all(
      files.map(async (f) => {
        try {
          return { fichier: nom(f), ...(await analyserFichier(f.buffer, f.mimetype, nom(f))) };
        } catch (error) {
          console.error('Lecture impossible:', nom(f), error.message);
          return { fichier: nom(f), documentType: 'autre', data: {}, method: 'erreur', erreur: true };
        }
      })
    );
    const merged = mergeExtractedData(results.filter((r) => !r.erreur));

    res.json({
      success: true,
      data: { societe: merged.societe, client: merged.client, vehicule: merged.vehicule },
      extractedFields: merged.extractedFields,
      warnings: merged.warnings,
      documents: results.map((r) => ({
        fichier: r.fichier,
        type: r.documentType,
        method: r.method,
        erreur: !!r.erreur,
        ocrConfidence: r.confidence,
        textPreview: r.textPreview || '',
        champs: { societe: r.data.societe || {}, client: r.data.client || {}, vehicule: r.data.vehicule || {}, titulaire: r.data.titulaire || {} }
      }))
    });
  } catch (error) {
    console.error('Erreur OCR auto:', error);
    res.status(500).json({ error: 'Erreur lors de la lecture des documents', message: error.message });
  }
});

export default router;
