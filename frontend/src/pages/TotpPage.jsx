import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';

const API_URL = (import.meta.env.VITE_API_URL).replace(
  /\/$/,
  '',
);

async function requestJson(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: 'include',
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Não foi possível concluir a operação.');
  }
  return data;
}

export default function TotpPage() {
  const [status, setStatus] = useState('loading');
  const [statusRefresh, setStatusRefresh] = useState(0);
  const [enabled, setEnabled] = useState(false);
  const [preferred, setPreferred] = useState(false);
  const [otpauthUri, setOtpauthUri] = useState('');
  const [userCode, setUserCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    requestJson('/auth/totp/status')
      .then((data) => {
        if (!active) return;
        setEnabled(data.enabled);
        setPreferred(data.preferred);
        setStatus('ready');
      })
      .catch((requestError) => {
        if (!active) return;
        setError(requestError.message);
        setStatus('error');
      });

    return () => {
      active = false;
    };
  }, [statusRefresh]);

  function refreshStatus() {
    setStatus('loading');
    setError('');
    setOtpauthUri('');
    setUserCode('');
    setStatusRefresh((attempt) => attempt + 1);
  }

  async function beginSetup() {
    setBusy(true);
    setError('');
    try {
      const data = await requestJson('/auth/totp/associate', {
        method: 'POST',
      });
      setOtpauthUri(data.otpauthUri);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await requestJson('/auth/totp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userCode }),
      });
      setEnabled(true);
      setPreferred(true);
      setOtpauthUri('');
      setUserCode('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="page-intro">
        <p className="eyebrow">SEGURANÇA DA CONTA</p>
        <h1>Autenticador TOTP</h1>
        <p>
          Adicione uma camada extra de proteção com um aplicativo autenticador,
          como o Google Authenticator. A configuração é opcional.
        </p>
      </section>

      <section className="card totp-card" aria-live="polite">
        {status === 'loading' ? (
          <p>Verificando a configuração do autenticador...</p>
        ) : status === 'error' ? (
          <div className="error totp-message" role="alert">
            <h2>Não foi possível verificar o TOTP</h2>
            <p>{error}</p>
            <p>
              Se o escopo do Cognito acabou de ser habilitado, saia da conta e
              entre novamente para atualizar a sessão.
            </p>
          </div>
        ) : enabled ? (
          <div className="totp-enabled">
            <p className="badge success">Autenticador ativado</p>
            <h2>Seu segundo fator está configurado</h2>
            <p>
              {preferred
                ? 'O TOTP está definido como seu método MFA preferencial.'
                : 'Seu autenticador está habilitado para a conta.'}
            </p>
          </div>
        ) : (
          <>
            <div className="totp-heading">
              <h2>Proteja sua conta com um código temporário</h2>
              <p>
                Escaneie o QR Code com seu aplicativo autenticador e confirme
                um código de seis dígitos. O TOTP só será ativado depois da
                confirmação.
              </p>
            </div>

            {error && (
              <div className="error totp-message" role="alert">
                {error}
              </div>
            )}
            {!otpauthUri ? (
              <button
                className="primary"
                onClick={beginSetup}
                disabled={busy}
              >
                {busy ? 'Gerando QR Code...' : 'Gerar QR Code'}
              </button>
            ) : (
              <div className="totp-setup">
                <div className="totp-qr-panel">
                  <QRCodeSVG
                    value={otpauthUri}
                    size={224}
                    level="M"
                    marginSize={4}
                    title="QR Code para configurar o autenticador IDENTRA"
                  />
                  <p>Escaneie este código no seu aplicativo autenticador.</p>
                </div>
                <form className="totp-code-form" onSubmit={verifyCode}>
                  <label htmlFor="totp-code">Código de verificação</label>
                  <input
                    id="totp-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={userCode}
                    onChange={(event) =>
                      setUserCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="000000"
                    required
                  />
                  <button
                    className="primary"
                    type="submit"
                    disabled={busy || userCode.length !== 6}
                  >
                    {busy ? 'Verificando...' : 'Confirmar autenticador'}
                  </button>
                </form>
              </div>
            )}
          </>
        )}
        {status !== 'loading' && (
          <button type="button" onClick={refreshStatus}>
            Atualizar status do Cognito
          </button>
        )}
      </section>
    </>
  );
}
