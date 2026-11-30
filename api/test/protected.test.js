import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const sessionSecret = 'test-session-secret';

describe('API Protegida - Validação de Token Cognito', () => {
  it('permite acesso à rota pública /health sem token (200)', async () => {
    const mockVerifier = { verify: vi.fn() };
    const app = createApp({ verifier: mockVerifier, sessionSecret });

    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('permite chamadas CORS da origem local configurada', async () => {
    const mockVerifier = { verify: vi.fn() };
    const app = createApp({
      verifier: mockVerifier,
      sessionSecret,
      corsOrigin: 'http://localhost:5174',
    });

    const res = await request(app)
      .get('/health')
      .set('Origin', 'http://localhost:5174');

    expect(res.headers['access-control-allow-origin']).toBe(
      'http://localhost:5174',
    );
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('1) Acesso autorizado com token válido do Cognito (200)', async () => {
    const mockVerifier = {
      verify: vi.fn().mockResolvedValue({
        sub: 'user-123',
        iss: 'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_MCGl44ZQG',
        client_id: '6oaek3jr8jpg2olcpu12omdi67',
        token_use: 'access',
        scope: 'openid email phone',
        username: 'aluno@teste.com',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    };
    const app = createApp({ verifier: mockVerifier, sessionSecret });

    const res = await request(app)
      .get('/api/protected')
      .set('Authorization', 'Bearer valid-cognito-jwt');

    expect(res.status).toBe(200);
    expect(res.body.claims.sub).toBe('user-123');
    expect(mockVerifier.verify).toHaveBeenCalledWith('valid-cognito-jwt');
  });

  it('2) Bloqueia acesso sem token (401)', async () => {
    const mockVerifier = { verify: vi.fn() };
    const app = createApp({ verifier: mockVerifier, sessionSecret });

    const res = await request(app).get('/api/protected');

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Unauthorized');
    expect(mockVerifier.verify).not.toHaveBeenCalled();
  });

  it('3) Bloqueia acesso com token expirado ou inválido sem expor detalhes (401)', async () => {
    const mockVerifier = {
      verify: vi.fn().mockRejectedValue(new Error('Token expired')),
    };
    const app = createApp({ verifier: mockVerifier, sessionSecret });

    const res = await request(app)
      .get('/api/protected')
      .set('Authorization', 'Bearer expired-or-invalid-jwt');

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Unauthorized');
    expect(res.body.message).toBe('Invalid or expired Cognito token');
    expect(res.body.detail).toBeUndefined();
  });

  it('troca o code por JWT no callback e mantém o token somente na sessão', async () => {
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
      callback: vi.fn(async (_url, params, checks) => {
        if (params.state !== checks.state) {
          throw new Error('Invalid state');
        }
        return { access_token: 'issued-cognito-jwt', expires_in: 3600 };
      }),
    };
    const app = createApp({
      verifier,
      oidcClient,
      sessionSecret,
      callbackUrl: 'http://localhost:3001/auth/callback',
      frontendUrl: 'http://localhost:5174',
      cognitoLogoutUrl: 'https://cognito.example/logout',
    });
    const agent = request.agent(app);

    const login = await agent.get('/auth/login').expect(302);
    const authorizationUrl = new URL(login.headers.location);
    const state = authorizationUrl.searchParams.get('state');
    expect(authorizationUrl.searchParams.get('response_type')).toBe('code');
    expect(authorizationUrl.searchParams.get('scope')).toBe('openid email');
    expect(authorizationUrl.searchParams.get('code_challenge_method')).toBe(
      'S256',
    );

    const callback = await agent
      .get(`/auth/callback?code=temporary-code&state=${encodeURIComponent(state)}`)
      .expect(302);

    expect(callback.headers.location).toBe('http://localhost:5174');
    expect(callback.headers.location).not.toContain('code=');
    expect(oidcClient.callback).toHaveBeenCalledWith(
      'http://localhost:3001/auth/callback',
      expect.objectContaining({ code: 'temporary-code' }),
      expect.objectContaining({ state }),
    );

    const session = await agent.get('/auth/session').expect(200);
    expect(session.body).toMatchObject({
      authenticated: true,
      user: {
        sub: 'user-123',
        email: 'user@example.com',
      },
    });
    expect(JSON.stringify(session.body)).not.toContain('issued-cognito-jwt');

    await agent.get('/api/protected').expect(200);
    expect(verifier.verify).toHaveBeenCalledWith('issued-cognito-jwt');

    const logout = await agent.post('/auth/logout').expect(200);
    expect(logout.body.logoutUrl).toBe('https://cognito.example/logout');
    await agent.get('/auth/session').expect(401);
  });

  it('rejeita callback sem state OAuth associado à sessão', async () => {
    const oidcClient = {
      callback: vi.fn(),
      callbackParams: vi.fn((req) => req.query),
    };
    const app = createApp({
      verifier: { verify: vi.fn() },
      oidcClient,
      sessionSecret,
    });

    const res = await request(app)
      .get('/auth/callback?code=temporary-code&state=untrusted')
      .expect(400);

    expect(res.body.message).toBe('OAuth callback is invalid or has expired');
    expect(oidcClient.callback).not.toHaveBeenCalled();
  });

  it('informa quando o Cognito rejeita os escopos solicitados', async () => {
    const oidcClient = {
      authorizationUrl: vi.fn(
        (params) =>
          `https://cognito.example/authorize?${new URLSearchParams(params)}`,
      ),
      callback: vi.fn(),
      callbackParams: vi.fn((req) => req.query),
    };
    const app = createApp({
      verifier: { verify: vi.fn() },
      oidcClient,
      sessionSecret,
    });

    const agent = request.agent(app);

    const login = await agent.get('/auth/login').expect(302);
    const state = new URL(login.headers.location).searchParams.get('state');
    const callback = await agent
      .get(
        `/auth/callback?error=invalid_scope&state=${encodeURIComponent(state)}`,
      )
      .expect(400);

    expect(callback.body.code).toBe('invalid_scope');
    expect(callback.body.message).toMatch(/scopes are not enabled/i);
    expect(oidcClient.callback).not.toHaveBeenCalled();
  });

  it('solicita somente os escopos explicitamente configurados', async () => {
    const oidcClient = {
      authorizationUrl: vi.fn(
        (params) =>
          `https://cognito.example/authorize?${new URLSearchParams(params)}`,
      ),
    };
    const app = createApp({
      verifier: { verify: vi.fn() },
      oidcClient,
      sessionSecret,
      scope: 'openid email aws.cognito.signin.user.admin',
    });

    const login = await request(app).get('/auth/login').expect(302);
    expect(new URL(login.headers.location).searchParams.get('scope')).toBe(
      'openid email aws.cognito.signin.user.admin',
    );
  });

  it('explica invalid_grant sem expor detalhes do erro do token endpoint', async () => {
    const oidcClient = {
      authorizationUrl: vi.fn(
        (params) =>
          `https://cognito.example/authorize?${new URLSearchParams(params)}`,
      ),
      callback: vi.fn().mockRejectedValue(
        Object.assign(new Error('sensitive provider response'), {
          name: 'OPError',
          error: 'invalid_grant',
        }),
      ),
      callbackParams: vi.fn((req) => req.query),
    };
    const app = createApp({
      verifier: { verify: vi.fn() },
      oidcClient,
      sessionSecret,
    });
    const agent = request.agent(app);

    const login = await agent.get('/auth/login').expect(302);
    const state = new URL(login.headers.location).searchParams.get('state');
    const callback = await agent
      .get(
        `/auth/callback?code=one-time-code&state=${encodeURIComponent(state)}`,
      )
      .expect(401);

    expect(callback.body.code).toBe('invalid_grant');
    expect(callback.body.message).toMatch(/PKCE\/redirect URI/i);
    expect(JSON.stringify(callback.body)).not.toContain(
      'sensitive provider response',
    );
  });
});

