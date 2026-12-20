/**
 * Séquence d'e-mails d'accueil : choix de l'étape, contenu, envoi, désabonnement.
 * Sans base MongoDB : User.updateOne est remplacé, l'envoi est simulé.
 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import User from '../src/models/User.js';
import {
  etapeDue, lancerSequence, construireEmail, envoyerBienvenue, envoyerTest,
  urlDesabonnement, verifierDesabonnement, VARIANTES
} from '../src/services/sequenceEmails.js';
import { emailsRouter, cronRouter } from '../src/routes/emails.js';

// Rattrapage désactivé pour les tests généraux (date ancienne), testé à part plus bas
process.env.SEQUENCE_RATTRAPAGE_DEPUIS = '2020-01-01T00:00:00Z';
const JOUR = 24 * 3600 * 1000;
const NOW = new Date('2026-12-10T09:00:00Z');
const inscrit = (jours, extra = {}) => new User({
  email: `u${Math.random().toString(36).slice(2)}@example.test`,
  prenom: 'Léa',
  accountType: 'particulier',
  createdAt: new Date(NOW.getTime() - jours * JOUR - 3600 * 1000),
  ...extra
});

const updates = [];
before(() => {
  User.updateOne = async (filter, update) => { updates.push({ filter, update }); return { acknowledged: true }; };
});

test('étape due selon l’ancienneté du compte', () => {
  assert.equal(etapeDue(inscrit(0), NOW)?.etape, 'bienvenue');
  const u1 = inscrit(1, { emails: { sequence: [{ etape: 'bienvenue', at: new Date(NOW - JOUR) }] } });
  assert.equal(etapeDue(u1, NOW)?.etape, 'remplissage-auto');
  const u3 = inscrit(3, { emails: { sequence: ['bienvenue', 'remplissage-auto'].map((etape, i) => ({ etape, at: new Date(NOW - (3 - i) * JOUR) })) } });
  assert.equal(etapeDue(u3, NOW)?.etape, 'j3');
  assert.equal(etapeDue(inscrit(14, { emails: { sequence: [{ etape: 'apres-vente', at: new Date(NOW - 7 * JOUR) }] } }), NOW)?.etape, 'avis');
});

test('un compte ancien ne reçoit pas toute la séquence d’un coup', () => {
  assert.equal(etapeDue(inscrit(40), NOW), null, 'hors séquence');
  // Inscrit il y a 8 jours avant la mise en service : seule l'étape J7 est dans sa fenêtre
  assert.equal(etapeDue(inscrit(8), NOW)?.etape, 'apres-vente');
  assert.equal(etapeDue(inscrit(5), NOW)?.etape, 'j3');
});

test('pas d’envoi aux admins, comptes désactivés, désabonnés, ni deux e-mails en moins de 20 h', () => {
  assert.equal(etapeDue(inscrit(1, { role: 'admin' }), NOW), null);
  assert.equal(etapeDue(inscrit(1, { isActive: false }), NOW), null);
  assert.equal(etapeDue(inscrit(1, { emails: { desabonne: true } }), NOW), null);
  const recent = inscrit(1, { emails: { sequence: [{ etape: 'bienvenue', at: new Date(NOW - 3 * 3600 * 1000) }] } });
  assert.equal(etapeDue(recent, NOW), null);
});

test('l’e-mail J1 présente le remplissage automatique depuis les documents', () => {
  const mail = construireEmail(inscrit(1), 'remplissage-auto');
  assert.match(mail.subject, /déposez vos documents, tout se remplit tout seul/);
  assert.match(mail.text, /carte grise, pièces d’identité, Kbis, justificatif de domicile/);
  assert.match(mail.text, /remplis automatiquement/);
  assert.match(mail.html, /utm_campaign=remplissage-auto/);
  assert.match(mail.headers['List-Unsubscribe'], /\/api\/emails\/desabonnement\?u=/);
  assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
});

test('le prénom est échappé dans le HTML', () => {
  const mail = construireEmail(inscrit(0, { prenom: '<script>x</script>' }), 'bienvenue');
  assert.ok(!mail.html.includes('<script>x'));
  assert.match(mail.html, /&lt;script&gt;/);
});

test('passage quotidien : variante J3 selon les documents déjà générés, et enregistrement', async () => {
  const sans = inscrit(3, { emails: { sequence: [{ etape: 'remplissage-auto', at: new Date(NOW - 2 * JOUR) }] } });
  const avec = inscrit(3, { emails: { sequence: [{ etape: 'remplissage-auto', at: new Date(NOW - 2 * JOUR) }] } });
  const rien = inscrit(30);
  const envoyes = [];
  const rapport = await lancerSequence({
    now: NOW,
    findUsers: async () => [sans, avec, rien],
    dejaGenere: async (id) => String(id) === String(avec._id),
    send: async (m) => { envoyes.push(m); return true; }
  });
  assert.equal(rapport.candidats, 3);
  assert.deepEqual(rapport.envoyes.map((l) => l.etape), ['premier-dossier', 'lien-client']);
  assert.equal(envoyes.length, 2);
  assert.equal(sans.emails.sequence.at(-1).etape, 'j3');
  // Le lendemain : rien de plus pour ces comptes (J7 pas encore atteint)
  const second = await lancerSequence({ now: new Date(NOW.getTime() + JOUR), findUsers: async () => [sans, avec], dejaGenere: async () => false, send: async () => true });
  assert.equal(second.envoyes.length, 0);
});

test('simulation : rien n’est envoyé ni enregistré', async () => {
  const u = inscrit(1);
  let n = 0;
  const avant = updates.length;
  const rapport = await lancerSequence({ dryRun: true, now: NOW, findUsers: async () => [u], send: async () => { n += 1; return true; } });
  assert.equal(n, 0);
  assert.equal(rapport.envoyes.length, 1);
  assert.equal(updates.length, avant);
});

test('échec d’envoi : non enregistré, retenté au passage suivant', async () => {
  const u = inscrit(1, { emails: { sequence: [{ etape: 'bienvenue', at: new Date(NOW - JOUR) }] } });
  const r1 = await lancerSequence({ now: NOW, findUsers: async () => [u], send: async () => false });
  assert.equal(r1.echecs.length, 1);
  assert.equal(etapeDue(u, NOW)?.etape, 'remplissage-auto');
});

test('bienvenue envoyé à l’inscription, une seule fois', async () => {
  const u = inscrit(0);
  u.createdAt = NOW;
  let n = 0;
  assert.equal(await envoyerBienvenue(u, { now: NOW, send: async () => { n += 1; return true; } }), true);
  assert.equal(await envoyerBienvenue(u, { now: NOW, send: async () => { n += 1; return true; } }), false);
  assert.equal(n, 1);
});

test('envoi de test : toutes les variantes', async () => {
  const sujets = [];
  const res = await envoyerTest('admin@example.test', { send: async (m) => { sujets.push(m.subject); return true; } });
  assert.equal(res.length, VARIANTES.length);
  assert.ok(sujets.every((s) => s.startsWith('[Test] ')));
});

test('signature de désabonnement', () => {
  const u = inscrit(0);
  const url = new URL(urlDesabonnement(u._id));
  assert.ok(verifierDesabonnement(url.searchParams.get('u'), url.searchParams.get('t')));
  assert.ok(!verifierDesabonnement(url.searchParams.get('u'), 'faux'));
  assert.ok(!verifierDesabonnement(String(inscrit(0)._id), url.searchParams.get('t')));
});

let server;
let base;
before(async () => {
  const app = express();
  app.use('/api/cron', cronRouter);
  app.use('/api/emails', emailsRouter);
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server?.close());

test('route de désabonnement : page, puis confirmation « un clic »', async () => {
  const u = inscrit(0);
  const url = new URL(urlDesabonnement(u._id));
  const chemin = `${url.pathname}${url.search}`;
  let r = await fetch(base + chemin);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Confirmer le désabonnement/);
  r = await fetch(base + chemin, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
  assert.equal(r.status, 200);
  const last = updates.at(-1);
  assert.equal(String(last.filter._id), String(u._id));
  assert.equal(last.update.$set['emails.desabonne'], true);
  r = await fetch(`${base}/api/emails/desabonnement?u=${u._id}&t=faux`, { method: 'POST' });
  assert.equal(r.status, 400);
});

test('passage quotidien refusé sans jeton GitHub', async () => {
  let r = await fetch(`${base}/api/cron/sequence-emails`, { method: 'POST' });
  assert.equal(r.status, 401);
  r = await fetch(`${base}/api/cron/sequence-emails`, { method: 'POST', headers: { Authorization: 'Bearer eyJ.faux.jeton' } });
  assert.equal(r.status, 401);
});

test('rattrapage : les comptes existants démarrent la séquence à la date de rattrapage', async () => {
  process.env.SEQUENCE_RATTRAPAGE_DEPUIS = '2026-12-21T00:00:00Z';
  try {
    const jour0 = new Date('2026-12-21T09:00:00Z');
    const ancien = new User({ email: 'ancien@example.test', createdAt: new Date('2025-03-01T10:00:00Z') });
    const recent = new User({ email: 'recent@example.test', createdAt: new Date('2026-12-15T10:00:00Z') });
    assert.equal(etapeDue(ancien, new Date('2026-12-20T09:00:00Z')), null, 'rien avant la date');
    assert.equal(etapeDue(ancien, jour0)?.etape, 'bienvenue');
    assert.equal(etapeDue(recent, jour0)?.etape, 'bienvenue', 'inscrit avant la date : rattrapé aussi');
    // Passages quotidiens : toute la séquence, une étape à la fois
    const vus = [];
    for (let j = 0; j <= 16; j += 1) {
      const r = await lancerSequence({ now: new Date(jour0.getTime() + j * JOUR), findUsers: async () => [ancien], dejaGenere: async () => false, send: async () => true });
      vus.push(...r.envoyes.map((l) => l.etape));
    }
    assert.deepEqual(vus, ['bienvenue', 'remplissage-auto', 'premier-dossier', 'apres-vente', 'avis']);
  } finally {
    process.env.SEQUENCE_RATTRAPAGE_DEPUIS = '2020-01-01T00:00:00Z';
  }
});

test('plafond par passage : le surplus est reporté', async () => {
  process.env.SEQUENCE_MAX_PAR_PASSAGE = '2';
  try {
    const users = [inscrit(0), inscrit(0), inscrit(0)];
    const r = await lancerSequence({ now: NOW, findUsers: async () => users, send: async () => true });
    assert.equal(r.envoyes.length, 2);
    assert.equal(r.reportes, 1);
  } finally {
    delete process.env.SEQUENCE_MAX_PAR_PASSAGE;
  }
});
