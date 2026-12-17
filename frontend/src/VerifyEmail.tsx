import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type ProfileDetails } from './api';
import { Icon } from './icons';
import { ErrorNotice, Logo, Motif, SuccessNotice } from './ui';

const COOLDOWN = 60;
const PENDING_KEY = 'liberi.pending-code';

export function savePendingCode(code: string) {
  try { sessionStorage.setItem(PENDING_KEY, code); } catch { /* fără stocare: codul se scrie de mână */ }
}

export function hasPendingCode() {
  try { return Boolean(sessionStorage.getItem(PENDING_KEY)); } catch { return false; }
}

function takePendingCode() {
  try { const code = sessionStorage.getItem(PENDING_KEY) || ''; sessionStorage.removeItem(PENDING_KEY); return code; } catch { return ''; }
}

/** Pasul de după înregistrare: codul de 6 cifre primit pe e-mail deblochează contul. */
export default function VerifyEmail({user, onVerified, onLogout}: {user: ProfileDetails; onVerified: (user: ProfileDetails) => void; onLogout: () => void}) {
  // Venit din butonul din e-mail: codul e deja completat și se trimite singur.
  const [code, setCode] = useState(takePendingCode);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(COOLDOWN);
  const sending = useRef(false);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (code.length !== 6 || sending.current) return;
    sending.current = true;
    setBusy(true); setError(''); setNotice('');
    try {
      await api('/auth/verify-email', {method: 'POST', body: JSON.stringify({code})});
      onVerified(await api<ProfileDetails>('/me'));
    } catch (failure) {
      setError((failure as Error).message); setCode('');
    } finally { sending.current = false; setBusy(false); }
  }

  // Codul se trimite singur când ai scris (sau lipit) toate cele 6 cifre.
  useEffect(() => { if (code.length === 6) void submit(); }, [code]);

  async function resend() {
    setError(''); setNotice('');
    try {
      const result = await api<{detail: string}>('/auth/resend-code', {method: 'POST'});
      setNotice(result.detail); setWait(COOLDOWN); setCode('');
    } catch (failure) { setError((failure as Error).message); }
  }

  return (
    <div className="auth auth-verify">
      <main className="auth-main">
        <div className="auth-card verify-card">
          <Logo href="#/comunitate" />
          <div className="verify-icon" aria-hidden="true"><Icon name="mail" size={34} /></div>
          <h2>Verifică-ți e-mailul</h2>
          <p className="muted">Ți-am trimis un cod de 6 cifre la <strong className="verify-email">{user.email}</strong>. Scrie-l mai jos ca să îți activezi contul.</p>
          <form className="form" onSubmit={submit}>
            <div className="field">
              <label htmlFor="verify-code" className="sr-only">Codul de confirmare</label>
              <input id="verify-code" className="code-input" value={code} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
                placeholder="••••••" autoFocus disabled={busy} aria-describedby="verify-hint"
                onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
              <small id="verify-hint" className="field-hint">Codul e valabil 15 minute. Nu-l găsești? Uită-te și în dosarul Spam sau Promoții.</small>
            </div>
            <ErrorNotice message={error} />
            <SuccessNotice message={notice} />
            <button className="button button-primary button-block" disabled={busy || code.length !== 6}>{busy ? 'Se verifică…' : 'Confirmă contul'}</button>
          </form>
          <div className="verify-actions">
            <button type="button" className="text-button" disabled={wait > 0} onClick={resend}>
              {wait > 0 ? `Retrimite codul în ${wait}s` : 'Retrimite codul'}
            </button>
            <button type="button" className="text-button" onClick={onLogout}>Ieși din cont</button>
          </div>
          <Motif className="motif-short" />
        </div>
      </main>
    </div>
  );
}
