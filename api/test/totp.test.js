import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {
  SetUserMFAPreferenceCommand,
  VerifySoftwareTokenCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { createApp } from '../src/app.js';

const sessionSecret = 'test-session-secret';

async function createAuthenticatedAgent(cognitoClient) {
  const verifier = {
    verify: vi.fn().mockResolvedValue({
      sub: 'user-123',
      email: 'user@example.com',
      token_use: 'access',
    }),
  };
  const oidcClient = {
    authorizationUrl: vi.fn(
      (params) =>
        `https://cognito.example/authorize?${new URLSearchParams(params)}`,
    ),
    callbackParams: vi.fn((req) => req.query),
    callback: vi.fn(async () => ({
      access_token: 'test-access-token',
      expires_in: 3600,
    })),
  };
  const app = createApp({
    verifier,
    oidcClient,
    cognitoClient,
    sessionSecret,
    callbackUrl: 'http://localhost:3001/auth/callback',
    frontendUrl: 'http://localhost:5174',
  });
  const agent = request.agent(app);
  const login = await agent.get('/auth/login').expect(302);
  const state = new URL(login.headers.location).searchParams.get('state');
  await agent
    .get(`/auth/callback?code=one-time-code&state=${encodeURIComponent(state)}`)
    .expect(302);

  return { agent, verifier };
}

describe('API TOTP', () => {
  it('associa um autenticador e retorna uma URI de provisioning sem expor o token', async () => {
    const cognitoClient = {
      send: vi.fn(async (command) => {
        if (command.constructor.name === 'GetUserCommand') {
          return { UserMFASettingList: [], PreferredMfaSetting: null };
        }
        return { SecretCode: 'JBSWY3DPEHPK3PXP' };
      }),
    };
    const { agent } = await createAuthenticatedAgent(cognitoClient);

    const status = await agent.get('/auth/totp/status').expect(200);
    expect(status.body).toEqual({ enabled: false, preferred: false });

    const setup = await agent.post('/auth/totp/associate').expect(200);
    const uri = new URL(setup.body.otpauthUri);
    expect(uri.protocol).toBe('otpauth:');
    expect(uri.searchParams.get('secret')).toBe('JBSWY3DPEHPK3PXP');
    expect(uri.searchParams.get('issuer')).toBe('IDENTRA');
    expect(JSON.stringify(setup.body)).not.toContain('test-access-token');

    await request(createApp({
      verifier: { verify: vi.fn().mockResolvedValue({ sub: 'user-123' }) },
      cognitoClient,
      sessionSecret,
    }))
      .get('/auth/totp/status')
      .set('Authorization', 'Bearer test-access-token')
      .expect(401);
  });

  it.each([
    {
      UserMFASettingList: ['SOFTWARE_TOKEN_MFA'],
      PreferredMfaSetting: 'SOFTWARE_TOKEN_MFA',
    },
    {
      UserMFASettingList: [],
      PreferredMfaSetting: 'SOFTWARE_TOKEN_MFA',
    },
  ])('reconhece TOTP que já está configurado no Cognito', async (user) => {
    const cognitoClient = { send: vi.fn().mockResolvedValue(user) };
    const { agent } = await createAuthenticatedAgent(cognitoClient);

    await agent
      .get('/auth/totp/status')
      .expect(200, { enabled: true, preferred: true });
  });

  it('verifica o código antes de ativar TOTP como método preferencial', async () => {
    const cognitoClient = {
      send: vi.fn(async (command) => {
        if (command instanceof VerifySoftwareTokenCommand) {
          return { Status: 'SUCCESS' };
        }
        return {};
      }),
    };
    const { agent } = await createAuthenticatedAgent(cognitoClient);

    await agent
      .post('/auth/totp/verify')
      .send({ userCode: '123456' })
      .expect(200, { enabled: true, preferred: true });

    const verification = cognitoClient.send.mock.calls[0][0];
    expect(verification.input.UserCode).toBe('123456');
    const preference = cognitoClient.send.mock.calls[1][0];
    expect(preference).toBeInstanceOf(SetUserMFAPreferenceCommand);
    expect(preference.input.SoftwareTokenMfaSettings).toEqual({
      Enabled: true,
      PreferredMfa: true,
    });
  });

  it('rejeita códigos malformados sem chamar o Cognito', async () => {
    const cognitoClient = { send: vi.fn() };
    const { agent } = await createAuthenticatedAgent(cognitoClient);

    await agent
      .post('/auth/totp/verify')
      .send({ userCode: '12345x' })
      .expect(400);

    expect(cognitoClient.send).not.toHaveBeenCalled();
  });
});
