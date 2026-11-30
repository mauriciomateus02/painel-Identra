# Tema 9 — Autenticação Distribuída com Amazon Cognito

Projeto da disciplina de **Sistemas Distribuídos** (branch `AWS1`).

## Estrutura
- `frontend/`: SPA React + Vite disponível em `http://localhost:5174`; inicia e consulta a sessão de autenticação mantida pela API.
- `api/`: BFF Express que conclui o fluxo **Authorization Code + PKCE** com o Cognito, mantém o Access Token JWT em sessão HttpOnly e valida-o via `aws-jwt-verify`.
- `docs/RELATORIO_TEMA9.md`: Template completo do relatório final com diagrama de redirecionamentos, explicação dos tokens e checklist de evidências.

## Como rodar localmente

### 1. Configurar variáveis de ambiente
Em `api/` e `frontend/`, copie `.env.example` para `.env` e preencha os dados do **mesmo** Cognito User Pool e App Client:
- `api/.env`: User Pool, App Client, callback, URL de logout, escopos habilitados no App Client (`openid email aws.cognito.signin.user.admin`) e um `SESSION_SECRET` aleatório. Habilite o escopo `aws.cognito.signin.user.admin` no App Client para permitir o cadastro TOTP. Se o App Client tiver secret, configure `COGNITO_APP_CLIENT_SECRET` somente na API. A região pode ser derivada do ID do User Pool; `COGNITO_AUTHORITY` e `COGNITO_DOMAIN` são opcionais quando os metadados do Cognito permitem descobri-los.
- `frontend/.env`: `VITE_API_URL`.

### 2. Iniciar API Protegida
```powershell
cd api
npm install
npm test      # roda os testes automatizados (Vitest + Supertest)
npm run dev   # sobe em http://localhost:3001
```

### 3. Iniciar Frontend
```powershell
cd frontend
npm install
npm run dev   # sobe em http://localhost:5174
```

## Checklist rápido do que configurar nos consoles
1. **AWS Cognito:** User Pool + Domínio + App Client com `Authorization code grant` e PKCE; configure a callback `http://localhost:3001/auth/callback` e o sign-out `http://localhost:5174/`. Se o App Client tiver secret, mantenha-o apenas no `.env` da API.
2. **MFA TOTP opcional:** No User Pool, abra **Sign-in → Multi-factor authentication**, selecione **Optional** e habilite **Authenticator apps** como método MFA. Habilite também o escopo OAuth `aws.cognito.signin.user.admin` em **App integration → App clients → Login pages → Allowed OAuth scopes**. A tela **Autenticador** do sistema permite que cada usuário gere um QR Code e confirme o código no aplicativo autenticador. O TOTP só é ativado após confirmação e passa a ser solicitado nos próximos logins. Se o escopo for habilitado enquanto uma sessão já estiver ativa, saia e entre novamente para receber um Access Token com a permissão necessária.
3. **Google Cloud Console:** OAuth 2.0 Web Client com Redirect URI `https://<dominio-cognito>/oauth2/idpresponse` → cadastrar no Cognito (escopos `openid email profile`, mapear `email` e `name`).
4. **Meta for Developers (Facebook):** App com Facebook Login e Valid OAuth Redirect URI `https://<dominio-cognito>/oauth2/idpresponse` → cadastrar no Cognito (escopos `public_profile,email`, mapear `email` e `name`).
