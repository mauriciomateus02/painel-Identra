import { describe, expect, it, vi } from 'vitest';
import { createCognitoClient } from '../src/cognito.js';

describe('Configuração do cliente OIDC do Cognito', () => {
  it('usa PKCE sem autenticação de client quando não há secret', () => {
    const Client = vi.fn(function CognitoClient(metadata) {
      this.metadata = metadata;
    });

    createCognitoClient({ Client }, { clientId: 'public-client-id' });

    expect(Client).toHaveBeenCalledWith({
      client_id: 'public-client-id',
      token_endpoint_auth_method: 'none',
    });
  });

  it('usa client_secret_basic quando o App Client tem secret', () => {
    const Client = vi.fn(function CognitoClient(metadata) {
      this.metadata = metadata;
    });

    createCognitoClient(
      { Client },
      { clientId: 'confidential-client-id', clientSecret: 'test-secret' },
    );

    expect(Client).toHaveBeenCalledWith({
      client_id: 'confidential-client-id',
      client_secret: 'test-secret',
      token_endpoint_auth_method: 'client_secret_basic',
    });
  });
});
