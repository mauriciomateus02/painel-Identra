import { useState } from 'react';
import HomePage from './pages/HomePage.jsx';
import TechnologyPage from './pages/TechnologyPage.jsx';
import TeamPage from './pages/TeamPage.jsx';

const pages = [
  { id: 'inicio', label: 'Início', component: HomePage },
  { id: 'tecnologia', label: 'Tecnologia', component: TechnologyPage },
  { id: 'integrantes', label: 'Integrantes', component: TeamPage },
];

export default function App() {
  const [activePage, setActivePage] = useState('inicio');
  const ActivePage =
    pages.find((page) => page.id === activePage)?.component ?? HomePage;

  return (
    <main className="container">
      <header className="site-header">
        <button
          className="brand"
          onClick={() => setActivePage('inicio')}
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
              onClick={() => setActivePage(page.id)}
              aria-current={activePage === page.id ? 'page' : undefined}
            >
              {page.label}
            </button>
          ))}
        </nav>
      </header>
      <ActivePage />
    </main>
  );
}
