/**
 * Test des routes /api/dossiers sans base MongoDB : le modèle est remplacé
 * par un stockage en mémoire (find / findOne / save / deleteOne).
 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import User from '../src/models/User.js';
import { JWT_SECRET } from '../src/config/jwt.js';
import dossierRoutes from '../src/routes/dossiers.js';
import depotRoutes from '../src/routes/depot.js';
import { installMemoryModels } from './helpers/memoryModels.js';

const userA = new User({ email: 'a@example.test', accountType: 'pro', societe: { raisonSociale: 'GARAGE TEST', adresse: '1 rue du Test', codePostal: '57000', ville: 'METZ' }, isActive: true });
const userB = new User({ email: 'b@example.test', accountType: 'particulier', nom: 'Martin', prenom: 'Léa', isActive: true });

before(() => { installMemoryModels([userA, userB]); });

let server;
let base;
let depotBase;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/dossiers', dossierRoutes);
  app.use('/api/depot', depotRoutes);
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api/dossiers`;
  depotBase = `http://127.0.0.1:${server.address().port}/api/depot`;
});
after(() => server?.close());

const tokenFor = (u) => jwt.sign({ userId: String(u._id) }, JWT_SECRET);
const call = (u, method, path = '', body) => fetch(base + path, {
  method,
  headers: { 'Content-Type': 'application/json', ...(u ? { Authorization: `Bearer ${tokenFor(u)}` } : {}) },
  body: body ? JSON.stringify(body) : undefined
});

test('connexion obligatoire', async () => {
  const r = await call(null, 'GET');
  assert.equal(r.status, 401);
});

test('parcours disponibles', async () => {
  const r = await call(userA, 'GET', '/parcours');
  const data = await r.json();
  assert.ok(data.parcours.length >= 6);
  assert.ok(data.pieces['carte-grise']);
});

test('cycle complet : création depuis un parcours, saisie, génération, clôture', async () => {
  let r = await call(userA, 'POST', '', { parcours: 'vente-pro-particulier' });
  assert.equal(r.status, 201);
  let { dossier } = await r.json();
  assert.equal(dossier.statut, 'a-completer');
  assert.equal(dossier.societe.raisonSociale, 'GARAGE TEST', 'société du compte reprise comme vendeur');
  assert.ok(dossier.selectedDocuments.includes('garantie'));

  r = await call(userA, 'PUT', `/${dossier.id}`, {
    client: { type: 'particulier', nom: 'Dupont', prenom: 'Jean', adresse: '2 rue Y', codePostal: '57100', ville: 'THIONVILLE', $where: 'x' },
    vehicule: { immatriculation: 'AB-123-CD', vin: 'VF1CR1JBH44199545', marque: 'RENAULT', modele: 'CLIO' },
    vente: { dateVente: '2026-12-07', prixTTC: '5900', lieuSignature: 'METZ' }
  });
  ({ dossier } = await r.json());
  assert.equal(dossier.statut, 'pret');
  assert.equal(dossier.client.$where, undefined, 'clés dangereuses retirées');

  r = await call(userA, 'POST', `/${dossier.id}/generate`, {});
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/zip');
  const zip = Buffer.from(await r.arrayBuffer());
  assert.equal(zip.subarray(0, 2).toString(), 'PK');

  r = await call(userA, 'GET', `/${dossier.id}`);
  ({ dossier } = await r.json());
  assert.equal(dossier.statut, 'genere');
  assert.equal(dossier.generations.length, 1);

  r = await call(userA, 'POST', `/${dossier.id}/statut`, { statut: 'termine' });
  ({ dossier } = await r.json());
  assert.equal(dossier.statut, 'termine');

  r = await call(userA, 'GET', '?statut=termine');
  const list = await r.json();
  assert.equal(list.dossiers.length, 1);
  assert.equal(list.dossiers[0].titre.acheteur, 'DUPONT JEAN');
  assert.equal(list.compteurs.termine, 1);
});

test('un utilisateur ne voit pas les dossiers des autres', async () => {
  const r1 = await call(userA, 'POST', '', { parcours: 'export' });
  const { dossier } = await r1.json();
  assert.equal((await call(userB, 'GET', `/${dossier.id}`)).status, 404);
  assert.equal((await call(userB, 'PUT', `/${dossier.id}`, { note: 'x' })).status, 404);
  assert.equal((await call(userB, 'DELETE', `/${dossier.id}`)).status, 404);
  assert.equal((await call(userB, 'GET', '/pas-un-id')).status, 404);
});

test('reprise : le garage devient acheteur ; compte particulier : vendeur laissé vide', async () => {
  let r = await call(userA, 'POST', '', { parcours: 'reprise' });
  let { dossier } = await r.json();
  assert.equal(dossier.client.raisonSociale, 'GARAGE TEST');
  assert.equal(dossier.societe.type, 'particulier');

  r = await call(userB, 'POST', '', { parcours: 'vente-particuliers' });
  ({ dossier } = await r.json());
  assert.ok(!dossier.societe.nom, 'le nom du compte ne préremplit pas le vendeur');
});

test('dupliquer garde le garage, pas le client', async () => {
  let r = await call(userA, 'POST', '', { parcours: 'vente-pro-particulier', client: { type: 'particulier', nom: 'Client' } });
  const { dossier } = await r.json();
  r = await call(userA, 'POST', `/${dossier.id}/dupliquer`);
  const copy = (await r.json()).dossier;
  assert.equal(copy.societe.raisonSociale, 'GARAGE TEST');
  assert.equal(copy.client.nom, undefined);
});

test('lien client : pièces, saisie par le client, expiration et désactivation', async () => {
  let r = await call(userA, 'POST', '', { parcours: 'vente-pro-particulier' });
  let { dossier } = await r.json();

  r = await call(userA, 'PUT', `/${dossier.id}/pieces/carte-grise`, { recu: true });
  ({ dossier } = await r.json());
  assert.equal(dossier.pieces['carte-grise'].recu, true);
  assert.equal((await call(userA, 'PUT', `/${dossier.id}/pieces/inconnue`, { recu: true })).status, 400);

  r = await call(userA, 'POST', `/${dossier.id}/lien-client`);
  const { token, dossier: withLink } = await r.json();
  assert.ok(token.length >= 30);
  assert.equal(withLink.lienClient.actif, true);
  assert.equal(withLink.lienClient.tokenHash, undefined, 'empreinte du jeton jamais renvoyée');

  const depot = (path, method = 'GET', body) => fetch(`${depotBase}/${token}${path}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined
  });
  r = await depot('');
  const info = await r.json();
  assert.equal(info.vendeur, 'GARAGE TEST');
  assert.deepEqual(info.pieces.map((p) => p.id), ['cni-acheteur', 'domicile-acheteur']);
  assert.equal(info.dejaRempli, false);
  assert.equal(JSON.stringify(info).includes('a@example.test'), false);

  r = await depot('', 'POST', { nom: 'Durand', prenom: 'Zoé', type: 'pro', ville: 'METZ', $set: 'x' });
  assert.equal(r.status, 200);
  r = await call(userA, 'GET', `/${dossier.id}`);
  ({ dossier } = await r.json());
  assert.equal(dossier.client.nom, 'Durand');
  assert.equal(dossier.client.type, 'particulier', 'le client ne change pas son statut');

  assert.equal((await fetch(`${depotBase}/mauvais-jeton-mauvais-jeton-123`)).status, 404);

  await call(userA, 'DELETE', `/${dossier.id}/lien-client`);
  assert.equal((await depot('')).status, 404);
});

test('offre désactivée par défaut', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_x';
  process.env.STRIPE_PRICE_ID = 'price_x';
  const { paiementActif } = await import('../src/services/offre.js');
  assert.equal(paiementActif(), false);
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_PRICE_ID;
});

test('offre payante : 3 dossiers gratuits par mois quand le paiement est actif, régénération gratuite, Pro illimité', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_x';
  process.env.STRIPE_PRICE_ID = 'price_x';
  process.env.OFFRE_PAYANTE = 'true';
  const userC = new User({ email: 'c@example.test', accountType: 'pro', societe: { raisonSociale: 'GARAGE C', adresse: 'x' }, isActive: true });
  installMemoryModels([userA, userB, userC]);
  try {
    const ids = [];
    for (let n = 0; n < 4; n += 1) {
      const r = await call(userC, 'POST', '', { parcours: 'vente-pro-pro', selectedDocuments: ['cerfa-cession'] });
      ids.push((await r.json()).dossier.id);
    }
    for (const id of ids.slice(0, 3)) assert.equal((await call(userC, 'POST', `/${id}/generate`, {})).status, 200);
    const refus = await call(userC, 'POST', `/${ids[3]}/generate`, {});
    assert.equal(refus.status, 402);
    assert.equal((await refus.json()).code, 'QUOTA');
    assert.equal((await call(userC, 'POST', `/${ids[0]}/generate`, {})).status, 200, 'régénérer un dossier déjà compté reste gratuit');

    userC.role = 'premium';
    userC.subscriptionExpiresAt = new Date(Date.now() + 86400000);
    assert.equal((await call(userC, 'POST', `/${ids[3]}/generate`, {})).status, 200);
  } finally {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_PRICE_ID;
    delete process.env.OFFRE_PAYANTE;
  }
});
