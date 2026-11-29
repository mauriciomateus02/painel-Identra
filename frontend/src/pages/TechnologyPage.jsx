export default function TechnologyPage() {
  return (
    <>
      <section className="page-intro">
        <p className="eyebrow">TECNOLOGIA</p>
        <h1>Autenticação distribuída com Amazon Cognito</h1>
        <p>
          O projeto combina autenticação gerenciada na AWS com uma API que
          verifica tokens antes de liberar recursos protegidos.
        </p>
      </section>

      <section className="technology-grid" aria-label="Tecnologias utilizadas">
        <article className="info-card">
          <span className="info-icon" aria-hidden="true">01</span>
          <p className="eyebrow">IDENTIDADE</p>
          <h2>Amazon Cognito</h2>
          <p>
            O User Pool gerencia a autenticação dos usuários e o Managed Login
            oferece a tela hospedada para entrar ou se cadastrar.
          </p>
        </article>
        <article className="info-card">
          <span className="info-icon" aria-hidden="true">02</span>
          <p className="eyebrow">AUTORIZAÇÃO</p>
          <h2>OAuth 2.0 e OIDC</h2>
          <p>
            O fluxo Authorization Code com PKCE permite que a aplicação cliente
            obtenha tokens sem expor um segredo no navegador.
          </p>
        </article>
        <article className="info-card">
          <span className="info-icon" aria-hidden="true">03</span>
          <p className="eyebrow">PROTEÇÃO DA API</p>
          <h2>JWT e JWKS</h2>
          <p>
            A API Express verifica a assinatura e as claims do Access Token do
            Cognito usando as chaves públicas do User Pool.
          </p>
        </article>
      </section>

      <section className="card flow-card">
        <p className="eyebrow">FLUXO DE AUTENTICAÇÃO</p>
        <h2>Do login ao recurso protegido</h2>
        <ol className="flow-list">
          <li>
            <span>1</span> A aplicação redireciona o usuário ao Managed Login.
          </li>
          <li>
            <span>2</span> O Cognito autentica o usuário e retorna um código.
          </li>
          <li>
            <span>3</span> O cliente troca o código por tokens usando PKCE.
          </li>
          <li>
            <span>4</span> O Access Token segue no cabeçalho Bearer da API.
          </li>
          <li>
            <span>5</span> A API valida o token e autoriza ou rejeita a chamada.
          </li>
        </ol>
      </section>
    </>
  );
}
