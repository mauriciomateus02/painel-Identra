import 'dotenv/config';
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { createApp } from './app.js';
import { createCognitoVerifier } from './auth.js';
import { createCognitoOidcClient } from './cognito.js';

const port = Number(process.env.PORT ?? 3001);
const corsOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:5174';
const userPoolId = process.env.COGNITO_USER_POOL_ID;
const clientId = process.env.COGNITO_APP_CLIENT_ID;
const clientSecret = process.env.COGNITO_APP_CLIENT_SECRET;
const region =
  process.env.COGNITO_REGION || userPoolId?.split('_')[0];
if (!region) {
  throw new Error('COGNITO_REGION or a valid COGNITO_USER_POOL_ID is required');
}

const callbackUrl =
  process.env.COGNITO_CALLBACK_URL ?? `http://localhost:${port}/auth/callback`;
const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5174';

const verifier = createCognitoVerifier({ userPoolId, clientId });
const cognitoClient = new CognitoIdentityProviderClient({ region });
const issuerUrl =
  process.env.COGNITO_AUTHORITY ??
  `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;

const oidcClient = await createCognitoOidcClient({
  issuerUrl,
  clientId,
  clientSecret,
});
const authorizationEndpoint = oidcClient.issuer.metadata.authorization_endpoint;
const cognitoDomain =
  process.env.COGNITO_DOMAIN ||
  (authorizationEndpoint ? new URL(authorizationEndpoint).origin : undefined);
if (!cognitoDomain) {
  throw new Error(
    'Set COGNITO_DOMAIN or configure an authorization endpoint in Cognito discovery',
  );
}

const cognitoLogoutUrl = new URL('/logout', cognitoDomain);
cognitoLogoutUrl.searchParams.set('client_id', clientId);
cognitoLogoutUrl.searchParams.set(
  'logout_uri',
  process.env.COGNITO_LOGOUT_URI ?? frontendUrl,
);

const app = createApp({
  verifier,
  oidcClient,
  corsOrigin,
  callbackUrl,
  frontendUrl,
  cognitoLogoutUrl: cognitoLogoutUrl.toString(),
  cognitoClient,
});

app.listen(port, () => {
  console.log(`API protegida rodando em http://localhost:${port}`);
});

