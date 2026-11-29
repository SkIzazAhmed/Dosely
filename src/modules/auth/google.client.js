'use strict';

/**
 * Thin wrapper around Google's OpenID Connect endpoints (openid-client v5).
 *
 *   authorizationUrl({ state, nonce, codeChallenge }) → URL to send the browser to
 *   exchangeCode({ params, codeVerifier, state, nonce }) → verified ID-token claims
 *       { sub, email, email_verified, name, ... }
 *
 * Uses the authorization-code flow with PKCE (S256), state and nonce. The ID
 * token's signature, issuer, audience, expiry and nonce are checked by
 * openid-client. Google's discovery document is fetched once, on first use.
 *
 * Tests swap the provider with _setProviderForTests() so they never call Google.
 */

const config = require('../../config');
const { AppError } = require('../../shared/errors');

const GOOGLE_ISSUER = 'https://accounts.google.com';
const SCOPE = 'openid email profile';

let settings = { ...config.google };
let clientPromise = null;
let testProvider = null;

function isConfigured() {
  return Boolean(testProvider || (settings.clientId && settings.clientSecret && settings.redirectUri));
}

async function client() {
  if (!clientPromise) {
    const { Issuer } = require('openid-client');
    clientPromise = Issuer.discover(GOOGLE_ISSUER)
      .then((issuer) => new issuer.Client({
        client_id: settings.clientId,
        client_secret: settings.clientSecret,
        redirect_uris: [settings.redirectUri],
        response_types: ['code'],
      }))
      .catch((err) => {
        clientPromise = null; // retry discovery next time
        throw err;
      });
  }
  return clientPromise;
}

async function authorizationUrl({ state, nonce, codeChallenge }) {
  if (testProvider) return testProvider.authorizationUrl({ state, nonce, codeChallenge });
  let c;
  try {
    c = await client();
  } catch (err) {
    throw new AppError('OAUTH_PROVIDER_ERROR', 'Could not reach Google; try again', { reason: String(err.message).slice(0, 200) });
  }
  return c.authorizationUrl({
    scope: SCOPE,
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
}

/** @returns {Promise<{sub:string, email?:string, email_verified?:boolean, name?:string}>} */
async function exchangeCode({ params, codeVerifier, state, nonce }) {
  try {
    if (testProvider) return await testProvider.exchangeCode({ params, codeVerifier, state, nonce });
    const c = await client();
    const tokenSet = await c.callback(settings.redirectUri, params, { code_verifier: codeVerifier, state, nonce });
    return tokenSet.claims();
  } catch (err) {
    // bad/expired/reused code, PKCE or nonce mismatch, bad ID-token signature, Google unreachable…
    throw new AppError('OAUTH_PROVIDER_ERROR', undefined, { reason: String(err.error || err.message).slice(0, 200) });
  }
}

/**
 * Tests only: use the real openid-client against a local issuer (token endpoint
 * + JWKS served by the test), instead of discovering accounts.google.com.
 */
function _useIssuerForTests(metadata, overrides = {}) {
  const { Issuer } = require('openid-client');
  testProvider = null;
  settings = { ...config.google, ...overrides };
  const issuer = new Issuer(metadata);
  clientPromise = Promise.resolve(new issuer.Client({
    client_id: settings.clientId,
    client_secret: settings.clientSecret,
    redirect_uris: [settings.redirectUri],
    response_types: ['code'],
  }));
}

/** Tests only: replace Google with a fake ({ authorizationUrl, exchangeCode }), or null to restore. */
function _setProviderForTests(provider, overrides = {}) {
  testProvider = provider;
  settings = { ...config.google, ...overrides };
  clientPromise = null;
}

function allowedRedirects() {
  return settings.allowedRedirects;
}

/** This server's own origin (from GOOGLE_REDIRECT_URI) — its own pages are always allowed redirects. */
function ownOrigin() {
  try {
    return new URL(settings.redirectUri).origin;
  } catch {
    return null;
  }
}

module.exports = { isConfigured, authorizationUrl, exchangeCode, allowedRedirects, ownOrigin, _setProviderForTests, _useIssuerForTests };
