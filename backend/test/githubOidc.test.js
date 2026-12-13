/** Vérification du jeton OIDC de GitHub Actions avec une clé de test. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'crypto';
import { verifyGithubOidc, resetGithubKeysCache, GITHUB_ISSUER, SEQUENCE_AUDIENCE } from '../src/services/githubOidc.js';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
const fakeFetch = async () => ({ ok: true, json: async () => ({ keys: [jwk] }) });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Date.now();
const jeton = (claims, kid = 'k1') => {
  const hp = `${b64({ alg: 'RS256', kid })}.${b64(claims)}`;
  return `${hp}.${sign('RSA-SHA256', Buffer.from(hp), privateKey).toString('base64url')}`;
};
const bons = {
  iss: GITHUB_ISSUER, aud: SEQUENCE_AUDIENCE, exp: Math.floor(now / 1000) + 300,
  repository: 'Aguertil/Transaction-auto', ref: 'refs/heads/main', event_name: 'schedule'
};
const attendu = { repository: 'aguertil/transaction-auto', audience: SEQUENCE_AUDIENCE, ref: 'refs/heads/main', events: ['schedule', 'workflow_dispatch'] };

test('jeton valide accepté', async () => {
  resetGithubKeysCache();
  assert.equal(await verifyGithubOidc(jeton(bons), attendu, fakeFetch, now), true);
});

test('jetons refusés : autre dépôt, autre branche, expiré, autre audience, événement, signature', async () => {
  resetGithubKeysCache();
  for (const autre of [
    { repository: 'pirate/Transaction-auto' }, { ref: 'refs/heads/dev' },
    { exp: Math.floor(now / 1000) - 600 }, { aud: 'autre' }, { event_name: 'pull_request' }, { iss: 'https://exemple.test' }
  ]) {
    assert.equal(await verifyGithubOidc(jeton({ ...bons, ...autre }), attendu, fakeFetch, now), false, JSON.stringify(autre));
  }
  const [h, p] = jeton(bons).split('.');
  const falsifie = `${h}.${b64({ ...bons, repository: 'x/y' })}.${jeton(bons).split('.')[2]}`;
  assert.equal(await verifyGithubOidc(falsifie, attendu, fakeFetch, now), false);
  assert.equal(await verifyGithubOidc(jeton(bons, 'inconnue'), attendu, fakeFetch, now), false);
  assert.ok(p);
});
