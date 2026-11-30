# Plano de apresentação — Autenticação com Amazon Cognito

**Equipe:** 3 pessoas  
**Duração sugerida:** 15 minutos + perguntas  
**Objetivo:** demonstrar cadastro e autenticação no Cognito, proteção da API, logout, MFA TOTP e federação com Google e Facebook.

## Divisão da apresentação

| Pessoa | Responsabilidade | Tempo |
| --- | --- | ---: |
| 1 — Arquitetura e configuração | Contextualizar a solução, explicar o User Pool e o App Client, demonstrar cadastro, confirmação e sign-in pelo Managed Login. | 4 min |
| 2 — API e sessão | Explicar e demonstrar a rota protegida nos cenários autorizado, sem token e token inválido/expirado; concluir com logout. | 5 min |
| 3 — MFA e federação | Demonstrar enrolamento e desafio TOTP, login com Google e Facebook, dependências externas e mapeamento de atributos. | 5 min |
| Equipe | Síntese e perguntas. | 1 min |

## Roteiro por pessoa

### 1. Arquitetura, User Pool e Managed Login — Pessoa 1

**Apresentar**

- O **User Pool** mantém usuários, autentica e emite tokens; não é necessário um Identity Pool para este fluxo.
- A aplicação usa o Cognito **Managed Login**. O frontend inicia o fluxo; a API (BFF) processa o callback, mantém o Access Token no servidor e valida a sessão por cookie `HttpOnly`.
- O fluxo é **Authorization Code + PKCE**. O navegador não recebe Client Secret nem precisa armazenar o JWT.
- O App Client deve corresponder a uma aplicação com backend: callback `http://localhost:3001/auth/callback`, URL de logout `http://localhost:5174/` e escopos habilitados conforme a configuração do projeto. Se houver Client Secret, ele fica somente na API.

**Demonstrar**

1. Abrir a página inicial e selecionar **Entrar / Cadastrar**.
2. No Managed Login, criar uma conta de teste e mostrar a etapa de confirmação por e-mail.
3. Confirmar a conta e concluir o sign-in.
4. Voltar à aplicação e apontar o estado autenticado. Não mostrar código de autorização, senha ou token.

**Transição:** “Com a sessão estabelecida, vamos verificar o que a API permite — e o que rejeita.”

### 2. Rota protegida, testes e logout — Pessoa 2

**Apresentar**

- `/api/protected` exige autenticação; a API verifica a assinatura e as claims do Access Token do Cognito.
- A sessão BFF associa o navegador a um cookie `HttpOnly`; o token é mantido pela API, não pela interface.
- O logout destrói a sessão da API, limpa o cookie e redireciona ao endpoint de logout do Cognito.
- Um token JWT já emitido pode continuar válido até expirar, salvo revogação/validação adicional; o logout do Cognito não encerra necessariamente a sessão do Google ou Facebook.

**Demonstrar os testes separadamente**

Executar uma chamada por vez a `/api/protected` e mostrar o status HTTP e a resposta:

| Caso | Preparação | Resultado esperado |
| --- | --- | --- |
| Acesso autorizado | Sessão válida e cookie presente. | `200 OK`. |
| Sem token/sessão | Requisição sem cookie e sem `Authorization`. | `401 Unauthorized`. |
| Token inválido | Requisição isolada com token adulterado ou malformado. | `401 Unauthorized`. |
| Token expirado (se disponível) | Requisição isolada com Access Token genuíno já expirado. | `401 Unauthorized`. |

O caso inválido e o expirado não são equivalentes: se não houver token genuíno expirado disponível, apresentar somente o resultado do token inválido e identificá-lo corretamente. Não usar nem exibir tokens reais em slides ou gravações.

**Demonstrar o logout**

1. Acionar **Sair (Logout Local + Cognito)**.
2. Mostrar o retorno à aplicação sem sessão e a rejeição posterior da rota protegida.
3. Explicar que o cookie e a sessão local foram limpos; o logout do Cognito não garante sair do provedor social, e um token copiado pode continuar válido até expirar.

**Transição:** “Além da senha, a conta pode exigir um segundo fator; também podemos autenticar por provedores externos.”

### 3. MFA TOTP e provedores sociais — Pessoa 3

**Demonstrar MFA**

1. Com uma conta local de teste autenticada, abrir **Autenticador** e iniciar a configuração TOTP.
2. Mostrar o QR Code apenas durante a demonstração, sem capturá-lo ou compartilhá-lo; escaneá-lo com um aplicativo autenticador.
3. Confirmar o código de seis dígitos e mostrar que o autenticador foi ativado.
4. Sair e entrar novamente com a conta local para mostrar o desafio de segundo fator.

O User Pool precisa ter MFA configurado como **Optional** e aplicativos autenticadores habilitados. O App Client também precisa permitir o escopo `aws.cognito.signin.user.admin` usado pela configuração TOTP.

**Demonstrar Google e Facebook**

1. No Managed Login, escolher **Google**, autenticar com a conta de teste e mostrar o retorno à aplicação.
2. Sair e repetir o fluxo com **Facebook**.
3. Confirmar no resultado apenas os atributos mínimos necessários, como `email` e `name`; não expor dados pessoais de contas reais.

**Dependências externas e permissões**

| Provedor | Preparação externa | Atributos/escopos mínimos |
| --- | --- | --- |
| Google | Projeto no Google Cloud, tela de consentimento e credencial OAuth de cliente Web. Cadastrar como URI de redirecionamento `https://<dominio-cognito>/oauth2/idpresponse`. | Escopos `openid`, `email`, `profile`; mapear `email` e `name` para os atributos correspondentes do User Pool. |
| Facebook | Aplicativo no Meta for Developers com Facebook Login e URI de redirecionamento OAuth válida `https://<dominio-cognito>/oauth2/idpresponse`. | Permissões `public_profile` e `email`; mapear `email` e `name` quando fornecidos pelo provedor. |

As credenciais OAuth dos provedores devem ser configuradas no Cognito e mantidas fora do código-fonte. Usar contas de teste autorizadas; disponibilidade de e-mail depende das permissões e dos dados fornecidos pelo provedor.

## Preparação antes da apresentação

- [ ] Confirmar User Pool, domínio, App Client, callback, URL de logout e provedores sociais no ambiente que será usado.
- [ ] Confirmar que o cadastro por e-mail pode ser confirmado durante a apresentação; ter uma conta local de teste já confirmada como alternativa.
- [ ] Confirmar que Google e Facebook estão habilitados no Managed Login e que as credenciais e URIs de retorno externas estão válidas.
- [ ] Habilitar MFA opcional, aplicativos autenticadores e o escopo `aws.cognito.signin.user.admin`; testar enrolamento e desafio com antecedência.
- [ ] Abrir a aplicação e a API, verificar conectividade e ter evidências de `200` e `401` caso um serviço externo esteja indisponível.
- [ ] Preparar chamadas separadas para sessão válida, ausência de sessão e token inválido; preparar um token expirado genuíno apenas se for possível obtê-lo sem expor credenciais.
- [ ] Usar navegador/perfil de demonstração e contas de teste. Ocultar senhas, códigos, QR Codes, tokens, Client Secret e dados pessoais nas capturas.

## Evidências a registrar

- Tela do Managed Login e etapas de cadastro/confirmação/sign-in, sem dados sensíveis.
- Resposta `200` e respostas `401` em chamadas independentes à API, com o tipo de caso identificado.
- Estado deslogado após logout e explicação do limite em relação à sessão social.
- MFA ativado e desafio TOTP, sem registrar QR Code, segredo ou código.
- Retorno bem-sucedido de cada IdP e mapeamento mínimo de atributos, sem expor perfil pessoal.

## Encerramento sugerido

Retomar a ideia central: o Cognito autentica e emite tokens; a API valida o acesso; o BFF protege os tokens no servidor; MFA acrescenta um fator; e a federação delega a autenticação ao Google ou Facebook sem tornar o logout local equivalente ao logout do provedor externo.
