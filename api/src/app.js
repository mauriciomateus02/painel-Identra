import express from 'express';
import cors from 'cors';
import session from 'express-session';
import { generators } from 'openid-client';
import { requireCognitoAuth } from './auth.js';
import { createTotpRouter } from './totp.js';

/**
 * Builds the Express application with Cognito login and protected routes.
 */
export function createApp({
  verifier,
  oidcClient,
  sessionSecret = process.env.SESSION_SECRET,
  corsOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:5174',
  callbackUrl = process.env.COGNITO_CALLBACK_URL ??
    'http://localhost:3001/auth/callback',
  frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5174',
  scope = process.env.COGNITO_SCOPE || 'openid email',
  cognitoLogoutUrl = process.env.COGNITO_LOGOUT_URL,
  cognitoClient,
}) {
  if (!sessionSecret) {
    throw new Error('SESSION_SECRET is required');
  }

  const app = express();
  const allowedOrigins = corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    }),
  );
  app.use(express.json());
  app.use(
    session({
      name: 'identra.sid',
      secret: sessionSecret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      },
    }),
  );

  if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'cognito-protected-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/auth/login', async (req, res, next) => {
    if (!oidcClient) {
      return res.status(503).json({
        error: 'Service Unavailable',
        message: 'Cognito login is not configured',
      });
    }

    try {
      const codeVerifier = generators.codeVerifier();
      const codeChallenge = await generators.codeChallenge(codeVerifier);
      const state = generators.state();
      const nonce = generators.nonce();

      req.session.oauth = { codeVerifier, state, nonce };
      req.session.cookie.maxAge = 10 * 60 * 1000;
      await new Promise((resolve, reject) => {
        req.session.save((error) => (error ? reject(error) : resolve()));
      });

      return res.redirect(
        oidcClient.authorizationUrl({
          response_type: 'code',
          redirect_uri: callbackUrl,
          scope,
          code_challenge: codeChallenge,
          code_challenge_method: 'S256',
          state,
          nonce,
        }),
      );
    } catch (error) {
      return next(error);
    }
  });

  app.get('/auth/callback', async (req, res) => {
    const oauthSession = req.session.oauth;
    if (!oidcClient || !oauthSession) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'OAuth callback is invalid or has expired',
      });
    }

    const callbackParameters = oidcClient.callbackParams(req);
    if (callbackParameters.state !== oauthSession.state) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'OAuth callback state is invalid',
      });
    }

    if (callbackParameters.error) {
      const errorMessages = {
        invalid_scope:
          'Requested OAuth scopes are not enabled for this Cognito app client',
        access_denied: 'Authentication was denied by the user',
      };
      return res.status(400).json({
        error: 'OAuth Authorization Error',
        code: callbackParameters.error,
        message:
          errorMessages[callbackParameters.error] ??
          'Cognito rejected the authorization request',
      });
    }

    let tokenSet;
    try {
      tokenSet = await oidcClient.callback(
        callbackUrl,
        callbackParameters,
        {
          state: oauthSession.state,
          nonce: oauthSession.nonce,
          code_verifier: oauthSession.codeVerifier,
        },
      );
    } catch (error) {
      const knownOAuthErrors = [
        'invalid_grant',
        'invalid_client',
        'unauthorized_client',
        'invalid_request',
      ];
      const oauthError = knownOAuthErrors.includes(error?.error)
        ? error.error
        : error?.name === 'RPError'
          ? 'oidc_response_invalid'
          : 'token_exchange_failed';
      const messages = {
        invalid_grant:
          'Authorization code expired or was already used, or PKCE/redirect URI did not match. Start login again.',
        invalid_client:
          'Cognito rejected the app client. Check its client ID and client authentication settings.',
        unauthorized_client:
          'Authorization code grant is not enabled for this Cognito app client.',
        invalid_request:
          'Cognito rejected the token request. Check the callback URL and OAuth app client settings.',
        oidc_response_invalid:
          'Cognito response validation failed. Start login again and verify the OIDC configuration.',
        token_exchange_failed:
          'Could not exchange the authorization code with Cognito. Check the API logs for the error category.',
      };

      console.error('Cognito callback failed', {
        category: oauthError,
        errorType: error?.name ?? 'UnknownError',
      });
      return res.status(oauthError === 'invalid_grant' ? 401 : 502).json({
        error: 'OAuth Callback Failed',
        code: oauthError,
        message: messages[oauthError],
      });
    }

    if (!tokenSet.access_token || !Number.isFinite(tokenSet.expires_in)) {
      return res.status(502).json({
        error: 'Bad Gateway',
        message: 'Cognito did not return a valid access token',
      });
    }

    try {
      await verifier.verify(tokenSet.access_token);
    } catch {
      console.error('Cognito access token failed API verification');
      return res.status(401).json({
        error: 'Unauthorized',
        message:
          'Cognito returned an access token that does not match the API User Pool or app client configuration',
      });
    }

    try {
      await new Promise((resolve, reject) => {
        req.session.regenerate((error) => (error ? reject(error) : resolve()));
      });
      req.session.accessToken = tokenSet.access_token;
      req.session.cookie.maxAge = tokenSet.expires_in * 1000;
      await new Promise((resolve, reject) => {
        req.session.save((error) => (error ? reject(error) : resolve()));
      });
    } catch {
      console.error('Could not create authenticated server session');
      return res.status(500).json({
        error: 'Internal Server Error',
        message: 'Cognito login succeeded but the API session could not be created',
      });
    }

    return res.redirect(frontendUrl);
  });

  app.get('/auth/session', async (req, res) => {
    if (!req.session.accessToken) {
      return res.status(401).json({
        authenticated: false,
        error: 'Unauthorized',
        message: 'No active session',
      });
    }

    try {
      const user = await verifier.verify(req.session.accessToken);
      return res.json({
        authenticated: true,
        user: {
          sub: user.sub,
          email: user.email,
          username: user.username ?? user['cognito:username'],
        },
      });
    } catch {
      return res.status(401).json({
        authenticated: false,
        error: 'Unauthorized',
        message: 'Session token is invalid or expired',
      });
    }
  });

  app.use('/auth/totp', createTotpRouter({ verifier, cognitoClient }));

  app.post('/auth/logout', (req, res) => {
    if (!cognitoLogoutUrl) {
      return res.status(503).json({
        error: 'Service Unavailable',
        message: 'Cognito logout is not configured',
      });
    }

    req.session.destroy((error) => {
      if (error) {
        return res.status(500).json({
          error: 'Internal Server Error',
          message: 'Could not end the session',
        });
      }

      res.clearCookie('identra.sid', {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      });
      return res.json({ logoutUrl: cognitoLogoutUrl });
    });
  });

  app.get('/api/protected', requireCognitoAuth(verifier), (req, res) => {
    res.json({
      message: 'Acesso autorizado via token válido do Amazon Cognito',
      claims: {
        sub: req.user.sub,
        iss: req.user.iss,
        client_id: req.user.client_id ?? req.user.aud,
        token_use: req.user.token_use,
        scope: req.user.scope,
        username: req.user.username ?? req.user['cognito:username'],
        exp: req.user.exp,
      },
    });
  });

  app.use((error, _req, res, _next) => {
    console.error('Authentication request failed');
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Authentication request failed',
    });
  });

  return app;
}

