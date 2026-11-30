import { useState } from 'react';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(
  /\/$/,
  '',
);

export default function HomePage({
  authStatus,
  user,
  authError,
  onSignIn,
  onSignOut,
  onNavigate,
  onRetrySession,
}) {
  const [apiResult, setApiResult] = useState(null);
  const [loadingApi, setLoadingApi] = useState(false);

  async function callApi(path, mode = 'with-session') {
    setLoadingApi(true);
    setApiResult(null);
    try {
      const headers = {};
      if (mode === 'invalid-token') {
        headers.Authorization = 'Bearer token.invalido.expirado';
      }

      const response = await fetch(`${API_URL}${path}`, {
        headers,
        credentials: mode === 'no-token' ? 'omit' : 'include',
      });
      const data = await response.json().catch(() => ({}));
      setApiResult({
        endpoint: path,
        mode,
        status: response.status,
        body: data,
      });
    } catch (error) {
      setApiResult({
        endpoint: path,
        mode,
        status: 'NETWORK_ERROR',
        body: { message: error.message },
      });
    } finally {
      setLoadingApi(false);
    }
  }

  return (
    <>
      <section className="page-intro home-intro">
        <p className="eyebrow">IDENTRA • PORTAL DO PROJETO</p>
        <h1>
          {user
            ? `Bem-vindo${user.username ? `, ${user.username}` : ''}`
            : 'Autenticação segura para o IDENTRA'}
        </h1>
        <p>
          Consulte as tecnologias e conheça a equipe. As áreas internas ficam
          disponíveis após entrar com sua conta.
        </p>
      </section>

      <section className="technology-grid home-shortcuts" aria-label="Acesso rápido">
        <article className="info-card">
          <span className="info-icon" aria-hidden="true">01</span>
          <p className="eyebrow">ÁREA PROTEGIDA</p>
          <h2>Tecnologias utilizadas</h2>
          <p>
            Veja como Cognito, OAuth 2.0, PKCE e JWT trabalham juntos no
            projeto.
          </p>
          <button onClick={() => onNavigate('tecnologia')}>
            Acessar tecnologias
          </button>
        </article>
        <article className="info-card">
          <span className="info-icon" aria-hidden="true">02</span>
          <p className="eyebrow">ÁREA PROTEGIDA</p>
          <h2>Integrantes</h2>
          <p>Conheça as pessoas responsáveis pelo desenvolvimento do projeto.</p>
          <button onClick={() => onNavigate('integrantes')}>
            Acessar integrantes
          </button>
        </article>
        <article className="info-card">
          <span className="info-icon" aria-hidden="true">03</span>
          <p className="eyebrow">SEGURANÇA OPCIONAL</p>
          <h2>Google Authenticator</h2>
          <p>
            Configure um segundo fator de autenticação com QR Code na sua conta.
          </p>
          <button onClick={() => onNavigate('autenticador')}>
            Configurar autenticador
          </button>
        </article>
      </section>

      <section className="card">
        <h2>1. Sessão e Login (Managed Login)</h2>
        {authStatus === 'loading' ? (
          <p>Verificando sessão...</p>
        ) : authStatus === 'error' ? (
          <div className="actions">
            <p role="alert">{authError}</p>
            <button onClick={onRetrySession}>Tentar verificar novamente</button>
          </div>
        ) : user ? (
          <div>
            <p className="badge success">Autenticado via Amazon Cognito</p>
            <div className="grid">
              <div>
                <strong>Usuário (sub):</strong> {user.sub}
              </div>
              <div>
                <strong>Email:</strong> {user.email ?? '—'}
              </div>
              <div>
                <strong>Access Token JWT:</strong> mantido com segurança pela
                API
              </div>
            </div>
            <div className="actions logout-actions">
              <button className="danger" onClick={onSignOut}>
                Sair (Logout Local + Cognito)
              </button>
            </div>
          </div>
        ) : (
          <div className="actions">
            <p>Você não está autenticado.</p>
            <button className="primary" onClick={onSignIn}>
              Entrar / Cadastrar (Cognito Managed Login)
            </button>
          </div>
        )}
        {authError && authStatus !== 'error' && (
          <div className="card error" role="alert">
            <strong>Erro de autenticação:</strong> {authError}
          </div>
        )}
      </section>

      <section className="card">
        <h2>2. Testes da API Protegida</h2>
        <div className="actions">
          <button onClick={() => callApi('/health', 'public')}>
            Rota Pública (/health)
          </button>
          <button
            className="primary"
            disabled={!user || loadingApi}
            onClick={() => callApi('/api/protected', 'with-session')}
          >
            Rota Protegida COM Sessão JWT (200)
          </button>
          <button
            disabled={loadingApi}
            onClick={() => callApi('/api/protected', 'no-token')}
          >
            Rota Protegida SEM Sessão (401)
          </button>
          <button
            disabled={loadingApi}
            onClick={() => callApi('/api/protected', 'invalid-token')}
          >
            Rota Protegida Token Inválido (401)
          </button>
        </div>

        {apiResult && (
          <pre className="output">{JSON.stringify(apiResult, null, 2)}</pre>
        )}
      </section>
    </>
  );
}
