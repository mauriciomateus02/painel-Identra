import { useEffect, useState } from 'react';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(
  /\/$/,
  '',
);

export default function HomePage() {
  const [user, setUser] = useState(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [authError, setAuthError] = useState('');
  const [apiResult, setApiResult] = useState(null);
  const [loadingApi, setLoadingApi] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadSession() {
      try {
        const response = await fetch(`${API_URL}/auth/session`, {
          credentials: 'include',
        });

        if (response.status === 401) {
          return;
        }
        if (!response.ok) {
          throw new Error('Não foi possível verificar a sessão.');
        }

        const data = await response.json();
        if (active) setUser(data.user);
      } catch (error) {
        if (active) setAuthError(error.message);
      } finally {
        if (active) setLoadingSession(false);
      }
    }

    loadSession();
    return () => {
      active = false;
    };
  }, []);

  function signIn() {
    window.location.assign(`${API_URL}/auth/login`);
  }

  async function signOut() {
    setAuthError('');
    try {
      const response = await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Não foi possível encerrar a sessão.');
      }
      window.location.assign(data.logoutUrl);
    } catch (error) {
      setAuthError(error.message);
    }
  }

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
        <p className="eyebrow">SISTEMAS DISTRIBUÍDOS • TEMA 9</p>
        <h1>Autenticação distribuída com Amazon Cognito</h1>
        <p>
          Login seguro, tokens JWT e proteção de recursos em uma aplicação
          distribuída.
        </p>
      </section>

      <section className="card">
        <h2>1. Sessão e Login (Managed Login)</h2>
        {loadingSession ? (
          <p>Verificando sessão...</p>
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
              <button className="danger" onClick={signOut}>
                Sair (Logout Local + Cognito)
              </button>
            </div>
          </div>
        ) : (
          <div className="actions">
            <p>Você não está autenticado.</p>
            <button className="primary" onClick={signIn}>
              Entrar / Cadastrar (Cognito Managed Login)
            </button>
          </div>
        )}
        {authError && (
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
