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

const port = Number(process.env.PORT || 3001);
app.listen(port, () => {
  console.log(`Serveur de démonstration : http://localhost:${port}`);
  console.log(`TOKEN=${jwt.sign({ userId: String(user._id) }, JWT_SECRET)}`);
});
