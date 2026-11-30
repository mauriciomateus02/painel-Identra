IMPLEMENTAÇÃO DE
AUTENTICAÇÃO

Amazon Cognito • Managed Login • OAuth 2.0 / OIDC • PKCE • JWT

| Objetivo | Implementar acesso à tela hospedada pelo Cognito, login, validação de autenticação, logout e proteção de API. |
| --- | --- |
| Provedor de identidade | Amazon Cognito User Pool |
| Fluxo OAuth | Authorization Code Grant com PKCE (cliente público) |
| Backend de referência | NestJS / Node.js |

## 1. Objetivo e escopo

Este documento descreve uma implementação de autenticação distribuída utilizando o Amazon Cognito. A aplicação utiliza a interface de login hospedada pelo Cognito (Managed Login), recebe o código de autorização após a autenticação, troca esse código por tokens e envia o Access Token às rotas protegidas da API.

Requisitos funcionais:

- Disponibilizar um botão ou rota para acessar a tela de login hospedada pelo Cognito.
- Permitir que o usuário realize login e retorne à aplicação por uma URL de callback.
- Validar o retorno da autenticação e trocar o Authorization Code por tokens.
- Validar o Access Token recebido em cada requisição protegida da API.
- Permitir logout da aplicação e encerramento da sessão hospedada pelo Cognito.
- Apresentar resultados verificáveis para login válido, ausência de token e token inválido/expirado.
## 2. Arquitetura e responsabilidades

O Cognito é responsável por autenticar o usuário e emitir tokens. A aplicação cliente inicia o fluxo e recebe o retorno. A API não recebe senhas: ela valida o Access Token e decide se a requisição pode prosseguir.

```
Navegador / Aplicação
   |
   | 1. Redireciona para Managed Login
   v
Amazon Cognito User Pool
   |
   | 2. Usuário autentica
   | 3. Redireciona para /auth/callback?code=...&state=...
   v
API (BFF)
   |
   | 4. POST /oauth2/token (code + code_verifier)
   v
Amazon Cognito
   |
   | 5. Access Token JWT
   v
API (sessão HttpOnly)
   |
   | 6. Cookie de sessão
   v
Aplicação cliente
   |
   | 7. Requisição com cookie de sessão
   v
API
   |
   | 8. Verifica assinatura e claims usando JWKS
   v
Controller / recurso protegido
```

### 2.1 Responsabilidade de cada componente

| Componente | Responsabilidade |
| --- | --- |
| Cognito User Pool | Diretório de usuários, autenticação e emissão de tokens. |
| Managed Login | Interface hospedada de cadastro/login e redirecionamentos. |
| Aplicação cliente | Inicia o login e usa a sessão HttpOnly da API; não recebe o JWT bruto. |
| API (BFF) | Gera PKCE/state, processa o callback, troca o code por tokens, mantém o Access Token e valida-o nas rotas. |

## 3. Pré-requisitos e configuração no Cognito

No console AWS, acesse Amazon Cognito → User Pools e selecione o User Pool criado.

### 3.1 App Client

- Crie ou selecione um App Client destinado à aplicação.
- Utilize um cliente público, sem Client Secret, para aplicação executada no navegador ou dispositivo móvel.
- Habilite o fluxo OAuth Authorization Code Grant.
- Habilite os escopos openid, email e profile, conforme os atributos necessários.
- Utilize PKCE com o método S256.
- Configure o domínio do Cognito para o Managed Login.
Não inclua Client Secret no código frontend. Um segredo inserido em JavaScript entregue ao navegador pode ser extraído pelo usuário.

### 3.2 MFA TOTP opcional pela aplicação

No console do Amazon Cognito, abra o User Pool e acesse **Sign-in → Multi-factor authentication**:

1. Defina MFA como **Optional** e habilite **Authenticator apps**.
2. Em **App integration → App clients → Login pages → Allowed OAuth scopes**, habilite `aws.cognito.signin.user.admin`. Esse escopo permite que a API consulte e configure os métodos MFA do usuário autenticado.
3. Configure `COGNITO_SCOPE=openid email aws.cognito.signin.user.admin` no `api/.env`. A API solicita exatamente os escopos configurados; não inclua o escopo administrativo antes de habilitá-lo no App Client.
4. Entre no sistema e abra a página protegida **Autenticador**. Gere o QR Code, escaneie-o com o Google Authenticator ou outro aplicativo TOTP e informe o código de seis dígitos para confirmar.

O cadastro é opcional: a API só ativa TOTP como método preferencial após a confirmação do código. O Cognito gera e mantém um segredo individual por usuário; a API o usa para produzir a URI de provisioning e não o grava em logs ou armazenamento persistente. O Cognito solicitará o código nos próximos logins. Se o escopo for habilitado enquanto uma sessão estiver ativa, saia e entre novamente para receber um Access Token com a permissão necessária.

### 3.3 URLs de callback e logout

Para este projeto, o callback fica na API (porta 3001) e o logout retorna ao frontend:

```
Callback URL: http://localhost:3001/auth/callback
Logout URL:   http://localhost:5174/
```

As URLs utilizadas nas requisições OAuth devem corresponder exatamente às cadastradas no App Client. Em produção, substitua localhost por URLs HTTPS da aplicação.

### 3.4 Dados necessários para a aplicação

```
COGNITO_DOMAIN=https://<dominio-configurado>.auth.<regiao>.amazoncognito.com
COGNITO_REGION=<regiao>
COGNITO_USER_POOL_ID=<regiao>_<identificador>
COGNITO_CLIENT_ID=<app-client-id>
COGNITO_CALLBACK_URL=http://localhost:3001/auth/callback
COGNITO_LOGOUT_URI=http://localhost:5174/
FRONTEND_URL=http://localhost:5174
SESSION_SECRET=<segredo-aleatorio-da-sessao>
```

Os valores entre sinais de menor e maior são marcadores e devem ser substituídos pelos valores reais do ambiente. Não compartilhe tokens reais, senhas ou credenciais em relatórios.

## 4. Fluxo de login e acesso ao Managed Login

A aplicação deve disponibilizar um botão 'Entrar' que navega para `/auth/login` na API. A API gera os valores PKCE, state e nonce, guarda-os na sessão e redireciona o navegador para o endpoint `/oauth2/authorize` do Cognito.

### 4.1 Gerar PKCE e state

O `code_verifier` é criado e mantido pela API antes do redirecionamento. O Cognito recebe apenas o `code_challenge` (SHA-256 do verifier codificado em Base64 URL-safe). O verifier original permanece na sessão do servidor para a troca do código.

```
// O frontend inicia o fluxo; a API cria PKCE/state e redireciona ao Cognito.
window.location.assign(`${API_URL}/auth/login`);
```

O endpoint da API constrói a URL de autorização usando o domínio e as configurações do ambiente. O `code_verifier` nunca é enviado ao frontend.

## 5. Callback: validar o retorno e obter tokens

Após autenticar, o Cognito redireciona para a callback da API com `code` e `state`. A API valida state/nonce e usa o `code_verifier` guardado na sessão ao trocar o código. O Cognito emite os tokens nessa troca; o code por si só não é um JWT.

### 5.1 Processar o callback

```
const tokenSet = await oidcClient.callback(callbackUrl, callbackParams, {
  state: session.oauth.state,
  nonce: session.oauth.nonce,
  code_verifier: session.oauth.codeVerifier,
});
await cognitoVerifier.verify(tokenSet.access_token);
session.accessToken = tokenSet.access_token;
```

A troca é feita pela API com o endpoint `/oauth2/token` do Cognito. O JWT fica no servidor, em uma sessão associada a cookie `HttpOnly`; o navegador retorna ao frontend sem o code ou o token na URL.

### 5.2 Tipos de token

| Token | Finalidade | Uso neste projeto |
| --- | --- | --- |
| ID Token | Contém claims de identidade do usuário. | Não é necessário para a sessão BFF atual. |
| Access Token | Representa a autorização concedida ao cliente. | Mantido e validado pela API; não é exposto ao frontend. |
| Refresh Token | Permite solicitar novos tokens. | Não é mantido nesta implementação. |

A API valida o Access Token, não aceita o ID Token como substituto. O ID Token é destinado à informação de identidade do usuário; o Access Token é o token de acesso aos recursos.

## 6. Validação do JWT na API NestJS

O frontend não é responsável por decidir se um token é confiável. A API valida o token em cada requisição protegida. A validação verifica a assinatura criptográfica e claims relevantes, como emissor, cliente, uso e expiração.

### 6.1 Instalar a biblioteca

```
npm install aws-jwt-verify
```

### 6.2 Criar o verificador

```
import { CognitoJwtVerifier } from 'aws-jwt-verify';

export const cognitoVerifier = CognitoJwtVerifier.create({
  userPoolId: process.env.COGNITO_USER_POOL_ID!,
  tokenUse: 'access',
  clientId: process.env.COGNITO_CLIENT_ID!
});
```

A biblioteca obtém e mantém em cache as chaves públicas do JWKS do User Pool. O identificador kid do cabeçalho do JWT permite selecionar a chave pública correspondente. A API não precisa possuir a chave privada do Cognito.

### 6.3 Criar um Guard

```
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import { cognitoVerifier } from './cognito-verifier';

@Injectable()
export class CognitoAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authorization = request.headers.authorization;

    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Bearer token não informado');
    }

    const token = authorization.slice('Bearer '.length);

    try {
      const payload = await cognitoVerifier.verify(token);
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Token inválido ou expirado');
    }
  }
}
```

### 6.4 Proteger uma rota

```
import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { CognitoAuthGuard } from './cognito-auth.guard';

@Controller('profile')
export class ProfileController {
  @UseGuards(CognitoAuthGuard)
  @Get()
  getProfile(@Req() request: any) {
    return {
      subject: request.user.sub,
      username: request.user.username
    };
  }
}
```

Ajuste os campos retornados conforme as claims efetivamente presentes no Access Token. Não presuma que todas as informações de perfil estarão no Access Token.

### 6.5 Exemplo de chamada à API

```
const response = await fetch('http://localhost:3001/api/protected', {
  credentials: 'include'
});
```

## 7. Logout

O logout deve destruir a sessão HttpOnly da API e solicitar ao Cognito o encerramento da sessão hospedada. A API responde com a URL de logout do Cognito após destruir a sessão.

```
async function logout() {
  const response = await fetch(`${API_URL}/auth/logout`, {
    method: 'POST',
    credentials: 'include'
  });
  const { logoutUrl } = await response.json();
  window.location.assign(logoutUrl);
}
```

O logout do Cognito não encerra necessariamente a sessão do provedor social (por exemplo, Google ou Facebook). Ao utilizar federação, o provedor externo pode manter sua própria sessão.

Esta implementação não mantém Refresh Token; a sessão termina quando o Access Token expira ou o usuário faz logout.

## 8. Gestão segura da sessão

- Não armazenar Client Secret no frontend.
- Não registrar Authorization headers, códigos de autorização ou tokens em logs.
- Utilizar HTTPS em produção.
- Validar state no callback e utilizar PKCE com S256.
- Manter o code_verifier apenas durante o fluxo de autenticação e removê-lo após o uso.
- Manter o Access Token somente no servidor e usar cookies `Secure`, `HttpOnly` e `SameSite` para a sessão BFF. O armazenamento de sessão em memória é apenas para desenvolvimento; produção deve usar um armazenamento persistente apropriado.
- Definir estratégia de expiração, renovação e logout.
- Não confiar em claims apenas decodificadas: validar a assinatura antes de utilizá-las.
- Separar autenticação (quem é o usuário) de autorização (o que ele pode fazer).
## 9. Plano de testes e evidências

Executar e registrar, no mínimo, os seguintes cenários:

| Teste | Procedimento | Resultado esperado | Evidência |
| --- | --- | --- | --- |
| Acesso ao login | Acionar Entrar na aplicação. | Navegador abre o Managed Login do Cognito. | Tela hospedada pelo Cognito. |
| Login válido | Autenticar com usuário de teste. | Cognito retorna à callback com code e state. | URL de callback sem expor código em relatório. |
| Troca do código | Concluir login via callback da API. | Cognito retorna tokens à API e ela inicia uma sessão. | Sessão autenticada; não registrar tokens. |
| Rota protegida com sessão | Chamar a API com o cookie de sessão. | API valida o Access Token JWT e responde 200. | Resposta HTTP e rota acessada. |
| Rota sem token | Chamar rota sem Authorization. | API responde 401. | Resposta HTTP 401. |
| Token adulterado | Alterar parte do JWT e enviar à API. | API responde 401. | Resposta HTTP 401. |
| Token expirado | Enviar token expirado. | API responde 401. | Resposta HTTP 401. |
| Logout | Acionar Sair. | Sessão local limpa e navegador redirecionado ao logout do Cognito. | Redirecionamento e retorno à URL cadastrada. |

## 10. Critérios de conclusão

- O usuário consegue acessar a página de login hospedada pelo Cognito.
- O login retorna à callback da API cadastrada e state/nonce são validados.
- O Authorization Code é trocado por tokens utilizando PKCE.
- A API aceita um Access Token válido e rejeita tokens ausentes, inválidos ou expirados.
- O logout limpa a sessão local e encerra a sessão do Managed Login do Cognito.
- As evidências são registradas sem expor credenciais, códigos ou tokens reais.
## 11. Observações e limites do fluxo

- O Authorization Code é temporário, de uso único e não é um JWT.
- O localhost pode ser utilizado como callback no ambiente de desenvolvimento, desde que esteja cadastrado exatamente no App Client.
- O endpoint `/oauth2/token` pertence ao Cognito na AWS; neste projeto, é chamado pela API local.
- A callback deve processar o code imediatamente. Não reutilize códigos já trocados ou expirados.
- A validação do JWT comprova autenticidade e validade do token; regras de perfil, grupo e permissão devem ser verificadas separadamente.
- A sessão do provedor social pode permanecer ativa mesmo após o logout do Cognito.
## 12. Referências oficiais

- Amazon Cognito User Pools: https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools.html
- OAuth 2.0 endpoints: https://docs.aws.amazon.com/cognito/latest/developerguide/federation-endpoints.html
- Authorization endpoint: https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html
- Token endpoint: https://docs.aws.amazon.com/cognito/latest/developerguide/token-endpoint.html
- Logout endpoint: https://docs.aws.amazon.com/cognito/latest/developerguide/logout-endpoint.html
- JWT verification library (aws-jwt-verify): https://github.com/awslabs/aws-jwt-verify
Fim do documento
