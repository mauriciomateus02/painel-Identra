import { CognitoJwtVerifier } from 'aws-jwt-verify';

/**
 * Creates a Cognito JWT verifier that validates signature (via JWKS),
 * issuer (iss), audience/client_id, token_use, and expiration (exp).
 */
export function createCognitoVerifier({
  userPoolId,
  clientId,
}) {
  if (!userPoolId || !clientId) {
    throw new Error('COGNITO_USER_POOL_ID and COGNITO_APP_CLIENT_ID are required');
  }

  return CognitoJwtVerifier.create({
    userPoolId,
    tokenUse: 'access',
    clientId,
  });
}

/**
 * Express middleware that requires a valid Bearer JWT issued by Amazon Cognito.
 */
export function requireCognitoAuth(verifier, { sessionOnly = false } = {}) {
  return async (req, res, next) => {
    const authHeader = req.headers.authorization;
    let token = req.session?.accessToken;

    if (!sessionOnly && authHeader) {
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
          error: 'Unauthorized',
          message: 'Missing or malformed Authorization Bearer token',
        });
      }

      token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        return res.status(401).json({
          error: 'Unauthorized',
          message: 'Empty Bearer token',
        });
      }
    }

    if (!token) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication required',
      });
    }

    try {
      const payload = await verifier.verify(token);
      req.user = payload;
      req.authToken = token;
      return next();
    } catch {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid or expired Cognito token',
      });
    }
  };
}

