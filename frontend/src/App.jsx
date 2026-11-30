import { useEffect, useState } from 'react';
import HomePage from './pages/HomePage.jsx';
import TechnologyPage from './pages/TechnologyPage.jsx';
import TeamPage from './pages/TeamPage.jsx';
import TotpPage from './pages/TotpPage.jsx';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(
  /\/$/,
  '',
);

const pages = [
  { id: 'inicio', label: 'Início', component: HomePage },
  {
    id: 'tecnologia',
    label: 'Tecnologia',
    component: TechnologyPage,
    requiresAuth: true,
  },
  {
    id: 'integrantes',
    label: 'Integrantes',
    component: TeamPage,
    requiresAuth: true,
  },
  {
    id: 'autenticador',
    label: 'Autenticador',
    component: TotpPage,
    requiresAuth: true,
  },
];

export default function App() {
  const [activePage, setActivePage] = useState('inicio');
  const [session, setSession] = useState({
    status: 'loading',
    user: null,
    error: '',
  });
  const [sessionAttempt, setSessionAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadSession() {
      try {
        const response = await fetch(`${API_URL}/auth/session`, {
          credentials: 'include',
        });

        if (response.status === 401) {
          if (active) {
            setSession({ status: 'unauthenticated', user: null, error: '' });
          }
          return;
        }
        if (!response.ok) {
          throw new Error('Não foi possível verificar a sessão.');
        }

        const data = await response.json();
        if (!data.authenticated || !data.user) {
          throw new Error('A API retornou uma sessão inválida.');
        }

        if (active) {
          setSession({ status: 'authenticated', user: data.user, error: '' });
        }
      } catch (error) {
        if (active) {
          setSession({
            status: 'error',
            user: null,
            error: error.message,
          });
        }
      }
    }

    loadSession();
    return () => {
      active = false;
    };
  }, [sessionAttempt]);

  const currentPage =
    pages.find((page) => page.id === activePage) ?? pages[0];
  const ActivePage = currentPage.component;

  function navigateToPage(pageId) {
    const destination = pages.find((page) => page.id === pageId);
    if (!destination) return;

    setActivePage(pageId);
    if (destination.requiresAuth) {
      setSession((current) => ({ ...current, status: 'loading', error: '' }));
      setSessionAttempt((attempt) => attempt + 1);
    }
  }

  function signIn() {
    window.location.assign(`${API_URL}/auth/login`);
  }

  async function signOut() {
    try {
      const response = await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Não foi possível encerrar a sessão.');
      }
      if (!data.logoutUrl) {
        throw new Error('A API não retornou a URL de logout do Cognito.');
      }
      window.location.assign(data.logoutUrl);
    } catch (error) {
      setSession((current) => ({ ...current, error: error.message }));
    }
  }

  return (
    <main className="container">
      <header className="site-header">
        <button
          className="brand"
          onClick={() => navigateToPage('inicio')}
          aria-label="Ir para o início"
        >
          <span className="brand-mark">I</span>
          <span>IDENTRA</span>
        </button>
        <nav className="main-nav" aria-label="Navegação principal">
          {pages.map((page) => (
            <button
              className={`nav-link${activePage === page.id ? ' active' : ''}`}
              key={page.id}
              onClick={() => navigateToPage(page.id)}
              aria-current={activePage === page.id ? 'page' : undefined}
              aria-label={
                page.requiresAuth
                  ? `${page.label} (requer login)`
                  : page.label
              }
            >
              {page.label}
              {page.requiresAuth && session.status !== 'authenticated' && (
                <span aria-hidden="true"> ·</span>
              )}
            </button>
          ))}
        </nav>
      </header>
      {currentPage.requiresAuth && session.status === 'loading' ? (
        <section className="card access-gate" aria-live="polite">
          <p className="eyebrow">ÁREA RESTRITA</p>
          <h1>Verificando sua sessão</h1>
          <p>Aguarde enquanto confirmamos sua autenticação.</p>
        </section>
      ) : currentPage.requiresAuth && session.status === 'error' ? (
        <section className="card access-gate error" role="alert">
          <p className="eyebrow">NÃO FOI POSSÍVEL VALIDAR O ACESSO</p>
          <h1>Falha ao verificar a sessão</h1>
          <p>{session.error}</p>
          <button
            className="primary"
            onClick={() => setSessionAttempt((attempt) => attempt + 1)}
          >
            Tentar novamente
          </button>
        </section>
      ) : currentPage.requiresAuth &&
        session.status !== 'authenticated' ? (
        <section className="card access-gate">
          <p className="eyebrow">ÁREA RESTRITA</p>
          <h1>Entre para continuar</h1>
          <p>
            A página <strong>{currentPage.label}</strong> está disponível
            somente após o login.
          </p>
          <button className="primary" onClick={signIn}>
            Entrar com Amazon Cognito
          </button>
        </section>
      ) : currentPage.id === 'inicio' ? (
        <HomePage
          authStatus={session.status}
          user={session.user}
          authError={session.error}
          onSignIn={signIn}
          onSignOut={signOut}
          onNavigate={navigateToPage}
          onRetrySession={() =>
            setSessionAttempt((attempt) => attempt + 1)
          }
        />
      ) : (
        <ActivePage />
      )}
    </main>
  );
}
