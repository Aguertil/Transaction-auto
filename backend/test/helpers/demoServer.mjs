/**
 * Serveur local sans MongoDB pour essayer l'espace connecté :
 *   node test/helpers/demoServer.mjs   (port 3001)
 * Affiche un jeton à mettre dans localStorage.token côté site.
 */
import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import User from '../../src/models/User.js';
import { JWT_SECRET } from '../../src/config/jwt.js';
import dossierRoutes from '../../src/routes/dossiers.js';
import documentRoutes from '../../src/routes/documents.js';
import depotRoutes from '../../src/routes/depot.js';
import billingRoutes from '../../src/routes/billing.js';
import { installMemoryModels } from './memoryModels.js';
import ocrRoutes from '../../src/routes/ocr.js';
import sharp from 'sharp';
import { setClientIa } from '../../src/services/documentIa.js';

// IA simulée (DEMO_IA_FAKE=1) : le type de pièce est codé dans la largeur de l'image
if (process.env.DEMO_IA_FAKE === '1') {
  const TYPES = { 401: 'carte-grise', 402: 'cni', 403: 'permis', 404: 'non-gage', 405: 'domicile', 406: 'autre', 407: 'cni', 408: 'controle-technique' };
  const LECTURES = {
    'carte-grise': { immatriculation: 'GH-456-JK', datePremiereImmat: '2018-05-02', titulaire: 'DURAND PAUL', marque: 'PEUGEOT', typeVarianteVersion: '', denominationCommerciale: '308', vin: 'VF3LBHNZ6JS123456', genreNational: 'VP', energie: 'GO', puissanceFiscale: '6', couleur: 'GRIS', numeroFormule: '2021AB12345', dateCertificat: '2021-03-10', titulaireNom: 'DURAND', titulairePrenom: 'Paul', titulaireAdresse: '3 rue du Pont', titulaireCodePostal: '57050', titulaireVille: 'Metz' },
    'controle-technique': { kilometrage: '84500', dateControle: '2026-11-02', immatriculation: 'GH-456-JK', resultat: 'favorable' },
    cni2: { nom: 'DURAND', prenom: 'Paul', dateNaissance: '1975-02-03', lieuNaissance: 'Metz', adresse: '', codePostal: '', ville: '', mrz: '' },
    cni: { nom: 'MARTIN', prenom: 'Léa', dateNaissance: '1990-07-13', lieuNaissance: 'Metz', adresse: '', codePostal: '', ville: '', mrz: '' },
    domicile: { nom: 'MARTIN', prenom: 'Léa', adresse: '12 rue des Lilas', codePostal: '57000', ville: 'Metz' }
  };
  setClientIa({
    messages: {
      create: async (params) => {
        const bloc = params.messages[0].content[0];
        const { width } = await sharp(Buffer.from(bloc.source.data, 'base64')).metadata();
        const type = TYPES[width] || 'autre';
        const classement = 'type' in params.output_config.format.schema.properties;
        await new Promise((r) => setTimeout(r, 600));
        const texte = JSON.stringify(classement ? { type } : LECTURES[width === 407 ? 'cni2' : type]);
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: texte }] };
      }
    }
  });
}

const user = new User({
  email: 'demo@example.test', nom: 'Démo', prenom: 'Garage', accountType: 'pro', isActive: true,
  societe: { raisonSociale: 'GARAGE DÉMO', siret: '12345678900011', adresse: '1 rue de la Gare', codePostal: '57000', ville: 'METZ', telephone: '0300000000' }
});
installMemoryModels([user]);

const app = express();
app.use(cors());
app.use(express.json());
app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/auth/me', (_req, res) => res.json({ user: user.toPublicJSON() }));
app.use('/api/dossiers', dossierRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/depot', depotRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/ocr', ocrRoutes);

const port = Number(process.env.PORT || 3001);
app.listen(port, () => {
  console.log(`Serveur de démonstration : http://localhost:${port}`);
  console.log(`TOKEN=${jwt.sign({ userId: String(user._id) }, JWT_SECRET)}`);
});
