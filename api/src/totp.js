import { Router } from 'express';
import {
  AssociateSoftwareTokenCommand,
  GetUserCommand,
  SetUserMFAPreferenceCommand,
  VerifySoftwareTokenCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { requireCognitoAuth } from './auth.js';

const TOTP_SETTING = 'SOFTWARE_TOKEN_MFA';
const ISSUER = 'IDENTRA';

function respondToCognitoError(res, error, operation) {
  const knownErrors = {
    NotAuthorizedException: {
      status: 403,
      code: 'insufficient_scope',
      message:
        'Add aws.cognito.signin.user.admin to COGNITO_SCOPE in the API .env and allow it for the Cognito app client. Restart the API, then sign out and sign in again.',
    },
    SoftwareTokenMFANotFoundException: {
      status: 503,
      code: 'totp_not_enabled',
      message:
        'Authenticator apps are not enabled for this Cognito user pool.',
    },
    CodeMismatchException: {
      status: 400,
      code: 'invalid_code',
      message: 'The six-digit code is incorrect or has expired.',
    },
    TooManyRequestsException: {
      status: 429,
      code: 'too_many_requests',
      message: 'Too many requests. Wait a moment and try again.',
    },
    LimitExceededException: {
      status: 429,
      code: 'limit_exceeded',
      message: 'The Cognito request limit was reached. Try again later.',
    },
  };
  const failure = knownErrors[error?.name] ?? {
    status: 502,
    code: 'cognito_request_failed',
    message: 'Cognito could not complete the authenticator request.',
  };

  console.error(`Cognito TOTP ${operation} failed`, {
    category: error?.name ?? 'UnknownError',
  });
  return res.status(failure.status).json({
    error: 'TOTP operation failed',
    code: failure.code,
    message: failure.message,
  });
}

export function createTotpRouter({ verifier, cognitoClient }) {
  const router = Router();
  const requireSession = requireCognitoAuth(verifier, { sessionOnly: true });

  router.get('/status', requireSession, async (req, res) => {
    if (!cognitoClient) {
      return res.status(503).json({
        error: 'Service Unavailable',
        message: 'Cognito TOTP operations are not configured',
      });
    }

    try {
      const user = await cognitoClient.send(
        new GetUserCommand({ AccessToken: req.authToken }),
      );
      const methods = user.UserMFASettingList ?? [];
      const preferred = user.PreferredMfaSetting === TOTP_SETTING;
      return res.json({
        enabled: methods.includes(TOTP_SETTING) || preferred,
        preferred,
      });
    } catch (error) {
      return respondToCognitoError(res, error, 'status check');
    }
  });

  router.post('/associate', requireSession, async (req, res) => {
    if (!cognitoClient) {
      return res.status(503).json({
        error: 'Service Unavailable',
        message: 'Cognito TOTP operations are not configured',
      });
    }

    try {
      const result = await cognitoClient.send(
        new AssociateSoftwareTokenCommand({ AccessToken: req.authToken }),
      );
      if (!result.SecretCode) {
        console.error('Cognito TOTP association returned no secret code');
        return res.status(502).json({
          error: 'TOTP setup failed',
          message: 'Cognito did not return the authenticator setup details.',
        });
      }

      const accountName =
        req.user.email ??
        req.user.username ??
        req.user['cognito:username'] ??
        req.user.sub;
      const label = encodeURIComponent(`${ISSUER}:${accountName}`);
      const parameters = new URLSearchParams({
        secret: result.SecretCode,
        issuer: ISSUER,
        algorithm: 'SHA1',
        digits: '6',
        period: '30',
      });

      return res.json({
        otpauthUri: `otpauth://totp/${label}?${parameters.toString()}`,
      });
    } catch (error) {
      return respondToCognitoError(res, error, 'association');
    }
  });

  router.post('/verify', requireSession, async (req, res) => {
    if (!cognitoClient) {
      return res.status(503).json({
        error: 'Service Unavailable',
        message: 'Cognito TOTP operations are not configured',
      });
    }

    const userCode =
      typeof req.body?.userCode === 'string' ? req.body.userCode.trim() : '';
    if (!/^\d{6}$/.test(userCode)) {
      return res.status(400).json({
        error: 'Bad Request',
        code: 'invalid_code_format',
        message: 'Enter the six-digit code shown by your authenticator app.',
      });
    }

    try {
      const verification = await cognitoClient.send(
        new VerifySoftwareTokenCommand({
          AccessToken: req.authToken,
          UserCode: userCode,
          FriendlyDeviceName: ISSUER,
        }),
      );
      if (verification.Status !== 'SUCCESS') {
        return res.status(400).json({
          error: 'TOTP verification failed',
          code: 'invalid_code',
          message: 'The six-digit code is incorrect or has expired.',
        });
      }

      await cognitoClient.send(
        new SetUserMFAPreferenceCommand({
          AccessToken: req.authToken,
          SoftwareTokenMfaSettings: {
            Enabled: true,
            PreferredMfa: true,
          },
        }),
      );
      return res.json({ enabled: true, preferred: true });
    } catch (error) {
      return respondToCognitoError(res, error, 'verification');
    }
  });

  return router;
}
