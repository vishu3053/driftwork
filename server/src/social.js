// Sign in with Google or Apple.
//
// The app gets an ID token from Google or Apple and sends it here. We check its signature
// against the provider's public keys, its issuer, its audience (our own client IDs) and its expiry,
// then sign the user in. A verified email that already has an account is linked to it.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { db, transaction } from './db.js';
import { HttpError, NO_PASSWORD, publicUser, signToken } from './auth.js';

const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

const PROVIDERS = {
  google: {
    label: 'Google',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    // Web, iOS and Android OAuth client IDs from Google Cloud Console.
    audiences: () => list(process.env.GOOGLE_CLIENT_IDS),
    // The URL overrides exist only so tests can use their own keys.
    jwks: createRemoteJWKSet(new URL(process.env.GOOGLE_JWKS_URL || 'https://www.googleapis.com/oauth2/v3/certs')),
  },
  apple: {
    label: 'Apple',
    issuers: ['https://appleid.apple.com'],
    // The iOS bundle ID (com.driftwork.app) and, for web, the Services ID.
    audiences: () => list(process.env.APPLE_CLIENT_IDS),
    jwks: createRemoteJWKSet(new URL(process.env.APPLE_JWKS_URL || 'https://appleid.apple.com/auth/keys')),
  },
};

/** Which providers this server can verify, for the app's sign-in buttons. */
export const socialConfig = () =>
  Object.fromEntries(Object.entries(PROVIDERS).map(([key, p]) => [key, p.audiences().length > 0]));

const emailVerified = (claim) => claim === true || claim === 'true';

export async function socialSignIn(providerKey, { idToken, name }) {
  const provider = PROVIDERS[providerKey];
  if (!provider) throw new HttpError(404, 'Unknown sign-in provider.');
  const audiences = provider.audiences();
  if (!audiences.length) throw new HttpError(503, `${provider.label} sign-in isn't set up on this server.`);
  if (!idToken) throw new HttpError(400, 'Missing sign-in token.');

  let claims;
  try {
    ({ payload: claims } = await jwtVerify(String(idToken), provider.jwks, { issuer: provider.issuers, audience: audiences }));
  } catch {
    throw new HttpError(401, `${provider.label} sign-in failed. Please try again.`);
  }
  const subject = String(claims.sub || '');
  const email = String(claims.email || '').trim().toLowerCase();
  if (!subject) throw new HttpError(401, `${provider.label} sign-in failed. Please try again.`);

  const linked = db.prepare('SELECT user_id FROM identities WHERE provider = ? AND subject = ?').get(providerKey, subject);
  let user = linked && db.prepare('SELECT * FROM users WHERE id = ?').get(linked.user_id);

  if (!user) {
    if (!email || !emailVerified(claims.email_verified)) {
      throw new HttpError(400, `Your ${provider.label} account has no verified email, so we can't create an account with it.`);
    }
    const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const displayName = String(name || claims.name || email.split('@')[0]).trim().slice(0, 80) || 'Driftwork user';
    user = transaction(() => {
      let id = existing?.id;
      if (!id) {
        id = Number(
          db.prepare('INSERT INTO users (email, name, password_hash, created_at, email_verified) VALUES (?, ?, ?, ?, 1)')
            .run(email, displayName, NO_PASSWORD, Date.now()).lastInsertRowid,
        );
      } else {
        // The provider verified this email, so it's safe to link it to the existing account.
        db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(id);
      }
      db.prepare('INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?)').run(providerKey, subject, id, Date.now());
      return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    });
  }
  return { token: signToken(user), user: publicUser(user) };
}
