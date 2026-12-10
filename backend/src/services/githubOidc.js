/**
 * Vérifie le jeton OIDC que GitHub Actions fournit à chaque exécution : l'API
 * sait ainsi que l'appel vient bien du workflow de ce dépôt, sans secret partagé
 * (même principe que les relances de ScreenAPI).
 * https://docs.github.com/actions/security-for-github-actions/security-hardening-your-deployments/about-security-hardening-with-openid-connect
 */
import { createPublicKey, verify } from 'crypto';

export const GITHUB_ISSUER = 'https://token.actions.githubusercontent.com';
export const SEQUENCE_AUDIENCE = 'actedevente-sequence-emails';

let cache = null;

async function githubKeys(fetchImpl, force = false) {
  if (!force && cache && Date.now() - cache.at < 3600_000) return cache.keys;
  const res = await fetchImpl(`${GITHUB_ISSUER}/.well-known/jwks`);
  if (!res.ok) throw new Error(`JWKS GitHub : HTTP ${res.status}`);
  const { keys } = await res.json();
  cache = { keys, at: Date.now() };
  return keys;
}

const json = (part) => JSON.parse(Buffer.from(part, 'base64url').toString());

/**
 * true si le jeton est signé par GitHub et correspond au dépôt, à l'audience,
 * à la branche et aux événements attendus.
 * @param {string} token
 * @param {{repository:string, audience:string, ref?:string, events?:string[]}} expect
 */
export async function verifyGithubOidc(token, expect, fetchImpl = fetch, now = Date.now()) {
  try {
    const [h, p, s] = String(token).split('.');
    if (!h || !p || !s) return false;
    const header = json(h);
    if (header.alg !== 'RS256' || !header.kid) return false;

    let jwk = (await githubKeys(fetchImpl)).find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await githubKeys(fetchImpl, true)).find((k) => k.kid === header.kid);
    if (!jwk) return false;
    const signed = verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'));
    if (!signed) return false;

    const claims = json(p);
    const t = Math.floor(now / 1000);
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== GITHUB_ISSUER) return false;
    if (!audiences.includes(expect.audience)) return false;
    if (!claims.exp || claims.exp < t - 30) return false;
    if (claims.nbf && claims.nbf > t + 30) return false;
    if (String(claims.repository || '').toLowerCase() !== expect.repository.toLowerCase()) return false;
    if (expect.ref && claims.ref !== expect.ref) return false;
    if (expect.events && !expect.events.includes(claims.event_name || '')) return false;
    return true;
  } catch (error) {
    console.error('[oidc] vérification impossible :', error.message);
    return false;
  }
}

/** Pour les tests : vide le cache des clés. */
export function resetGithubKeysCache() {
  cache = null;
}
