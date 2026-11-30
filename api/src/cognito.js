import { Issuer } from 'openid-client';

export function createCognitoClient(issuer, { clientId, clientSecret }) {
  const metadata = clientSecret
    ? {
        client_id: clientId,
        client_secret: clientSecret,
        token_endpoint_auth_method: 'client_secret_basic',
      }
    : {
        client_id: clientId,
        token_endpoint_auth_method: 'none',
      };

  return new issuer.Client(metadata);
}

export async function createCognitoOidcClient({
  issuerUrl,
  clientId,
  clientSecret,
}) {
  if (!issuerUrl || !clientId) {
    throw new Error('Cognito issuer URL and app client ID are required');
  }

  const issuer = await Issuer.discover(issuerUrl);
  return createCognitoClient(issuer, { clientId, clientSecret });
}
