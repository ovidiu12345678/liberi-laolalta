import { useEffect, useState, type FormEvent } from 'react';
import { api, apiConfigured, type ProfileDetails } from './api';
import { Icon, type IconName } from './icons';
import { BirthDateInput, CountryOptions } from './profileFields';
import { ErrorNotice, Logo, Motif, SuccessNotice } from './ui';

export type AuthResponse = {access_token: string; user: ProfileDetails};
export type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

const titles: Record<AuthMode, [string, string]> = {
  login: ['Bine ai revenit', 'Intră în contul tău și vezi ce mai fac oamenii tăi.'],
  register: ['Fă parte din poveste', 'Un cont, un profil, prieteni adevărați. Durează un minut.'],
  forgot: ['Ai uitat parola?', 'Îți trimitem pe e-mail instrucțiunile de resetare.'],
  reset: ['Alege o parolă nouă', 'Folosește cel puțin 12 caractere.'],
};

const points: [IconName, string][] = [
  ['lock', 'Tu alegi cine vede fiecare postare: toată lumea, prietenii sau doar tu.'],
  ['chat', 'Conversații private între prieteni, cu fotografii și fișiere.'],
  ['shield', 'Poți bloca pe oricine, oricând. Blocarea ascunde tot ce postezi.'],
];

function passwordScore(value: string) {
  if (!value) return 0;
  let score = value.length >= 12 ? 1 : 0;
  if (value.length >= 16) score++;
  if (/[a-zăâîșț]/.test(value) && /[A-ZĂÂÎȘȚ]/.test(value)) score++;
  if (/\d/.test(value) && /[^\p{L}\d]/u.test(value)) score++;
  return value.length < 12 ? 0 : Math.min(score, 4);
}
const scoreLabels = ['Prea scurtă', 'Acceptabilă', 'Bună', 'Puternică', 'Foarte puternică'];

function PasswordField({name, label, autoComplete, value, onChange, hint, invalid}: {
  name: string; label: string; autoComplete: string; value: string; onChange: (value: string) => void; hint?: string; invalid?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor={'auth-' + name}>{label}</label>
      <div className="input-with-button">
        <input
          id={'auth-' + name} name={name} type={visible ? 'text' : 'password'} autoComplete={autoComplete}
          minLength={autoComplete === 'current-password' ? 1 : 12} maxLength={128} required value={value}
          onChange={event => { event.currentTarget.setCustomValidity(''); onChange(event.target.value); }}
          onInvalid={event => { if (invalid) event.currentTarget.setCustomValidity(invalid); }}
          aria-describedby={hint ? 'auth-' + name + '-hint' : undefined}
        />
        <button type="button" className="icon-button" onClick={() => setVisible(!visible)}
          aria-label={visible ? 'Ascunde parola' : 'Arată parola'} aria-pressed={visible}>
          <Icon name={visible ? 'eyeOff' : 'eye'} size={20} />
        </button>
      </div>
      {hint && <small id={'auth-' + name + '-hint'} className="field-hint">{hint}</small>}
    </div>
  );
}

export default function Auth({onLogin, initialMode = 'login', resetToken, notice: externalNotice = ''}: {
  onLogin: (value: AuthResponse) => void; initialMode?: AuthMode; resetToken?: string; notice?: string;
}) {
  const [mode, setMode] = useState<AuthMode>(resetToken ? 'reset' : initialMode);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(externalNotice);
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [birth, setBirth] = useState('');

  useEffect(() => { if (resetToken) setMode('reset'); }, [resetToken]);
  useEffect(() => { setNotice(externalNotice); }, [externalNotice]);

  function switchMode(next: AuthMode) {
    setMode(next); setError(''); setNotice(''); setPassword(''); setConfirm('');
    if (next === 'register' || next === 'login') history.replaceState(null, '', next === 'register' ? '#/inregistrare' : '#/comunitate');
  }

  const creatingPassword = mode === 'register' || mode === 'reset';
  const mismatch = creatingPassword && confirm.length > 0 && confirm !== password;
  const score = passwordScore(password);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mismatch) { setError('Parolele nu coincid.'); return; }
    setError(''); setNotice(''); setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      if (mode === 'forgot') {
        const result = await api<{detail: string}>('/auth/forgot-password', {method: 'POST', body: JSON.stringify({email: data.get('email')})});
        setNotice(result.detail);
      } else if (mode === 'reset') {
        const result = await api<{detail: string}>('/auth/reset-password', {method: 'POST', body: JSON.stringify({token: resetToken, password})});
        switchMode('login');
        setNotice(result.detail);
      } else if (mode === 'register') {
        if (!birth) { setError('Alege ziua, luna și anul nașterii.'); return; }
        const payload = {username, display_name: data.get('display_name'), email: data.get('email'), password,
          birth_date: birth, city: data.get('city'), country: data.get('country'), gender: data.get('gender') || ''};
        onLogin(await api<AuthResponse>('/auth/register', {method: 'POST', body: JSON.stringify(payload)}));
      } else {
        const payload = {username: username.trim().toLowerCase(), password};
        onLogin(await api<AuthResponse>('/auth/login', {method: 'POST', body: JSON.stringify(payload)}));
      }
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const [title, subtitle] = titles[mode];
  const submitLabel = {login: 'Intră în cont', register: 'Creează contul', forgot: 'Trimite instrucțiunile', reset: 'Salvează parola'}[mode];

  return (
    <div className="auth">
      <aside className="auth-story">
        <Logo />
        <div className="auth-story-body">
          <p className="eyebrow">O comunitate românească</p>
          <h1>Un loc pentru tine.<br /><em>Și pentru oamenii tăi.</em></h1>
          <ul className="auth-points">
            {points.map(([icon, text]) => <li key={icon}><span className="auth-point-icon"><Icon name={icon} /></span>{text}</li>)}
          </ul>
        </div>
        <div className="auth-story-footer">
          <Motif />
          <p className="auth-quote">„Împreună, liberi și în siguranță.”</p>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          {(mode === 'login' || mode === 'register') && (
            <div className="segmented" role="tablist" aria-label="Alege acțiunea">
              <button type="button" role="tab" aria-selected={mode === 'login'} onClick={() => switchMode('login')}>Intră în cont</button>
              <button type="button" role="tab" aria-selected={mode === 'register'} onClick={() => switchMode('register')}>Creează cont</button>
            </div>
          )}
          <h2>{title}</h2>
          <p className="muted">{subtitle}</p>
          {!apiConfigured && (
            <p className="notice notice-info">Aceasta este o previzualizare. Conturile se pot crea după lansarea serverului comunității.</p>
          )}

          <form className="form" onSubmit={submit} noValidate={false}>
            {mode === 'register' && (
              <div className="field">
                <label htmlFor="auth-name">Cum vrei să îți spunem?</label>
                <input id="auth-name" name="display_name" autoComplete="name" minLength={2} maxLength={60} required placeholder="ex. Ana Popescu" />
              </div>
            )}
            {(mode === 'login' || mode === 'register') && (
              <div className="field">
                <label htmlFor="auth-username">Nume de utilizator</label>
                <div className={mode === 'register' ? 'input-prefix' : undefined}>
                  {mode === 'register' && <span aria-hidden="true">@</span>}
                  <input
                    id="auth-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
                    maxLength={30} required value={username}
                    pattern={mode === 'register' ? '[a-z0-9_]{3,30}' : undefined}
                    title={mode === 'register' ? '3–30 caractere: litere mici, cifre sau _' : undefined}
                    placeholder={mode === 'register' ? 'ana_popescu' : 'numele tău de utilizator'}
                    onChange={event => setUsername(mode === 'register' ? event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') : event.target.value)}
                    aria-describedby={mode === 'register' ? 'auth-username-hint' : undefined}
                  />
                </div>
                {mode === 'register' && <small id="auth-username-hint" className="field-hint">Litere mici, cifre și _ (3–30 caractere). Așa te vor găsi prietenii.</small>}
              </div>
            )}
            {mode === 'register' && (
              <>
                <div className="field">
                  <span className="field-label" id="auth-birth-label">Data nașterii</span>
                  <BirthDateInput id="auth-birth" value={birth} onChange={setBirth} required />
                  <small className="field-hint">Trebuie să ai cel puțin 13 ani. Tu alegi apoi cine o vede pe profil.</small>
                </div>
                <div className="field">
                  <label htmlFor="auth-gender">Sex <span className="muted small">(opțional)</span></label>
                  <select id="auth-gender" name="gender" defaultValue="">
                    <option value="">Prefer să nu spun</option>
                    <option value="f">Femeie</option>
                    <option value="m">Bărbat</option>
                  </select>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="auth-city">Oraș</label>
                    <input id="auth-city" name="city" autoComplete="address-level2" maxLength={80} required placeholder="ex. Iași" />
                  </div>
                  <div className="field">
                    <label htmlFor="auth-country">Țară</label>
                    <input id="auth-country" name="country" list="countries" autoComplete="country-name" maxLength={80} required defaultValue="România" />
                    <CountryOptions />
                  </div>
                </div>
              </>
            )}
            {(mode === 'register' || mode === 'forgot') && (
              <div className="field">
                <label htmlFor="auth-email">E-mail</label>
                <input id="auth-email" name="email" type="email" autoComplete="email" required placeholder="adresa@exemplu.ro" aria-describedby="auth-email-hint" />
                {mode === 'register' && <small id="auth-email-hint" className="field-hint">Îți trimitem aici un cod de confirmare. Îl folosim și pentru recuperarea parolei.</small>}
              </div>
            )}
            {mode !== 'forgot' && (
              <PasswordField
                name="password" label={mode === 'reset' ? 'Parola nouă' : 'Parolă'} value={password} onChange={setPassword}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                invalid={creatingPassword ? 'Parola trebuie să aibă cel puțin 12 caractere.' : undefined}
              />
            )}
            {creatingPassword && (
              <>
                <div className="strength" aria-live="polite">
                  <div className="strength-bar" data-score={score}><span /><span /><span /><span /></div>
                  <small>{password ? scoreLabels[score] : 'Cel puțin 12 caractere. O frază ușor de reținut e o alegere bună.'}</small>
                </div>
                <PasswordField name="confirm" label="Confirmă parola" value={confirm} onChange={setConfirm} autoComplete="new-password"
                  hint={mismatch ? 'Parolele nu coincid.' : undefined} />
              </>
            )}
            {mode === 'login' && (
              <div className="form-row">
                <button type="button" className="text-button" onClick={() => switchMode('forgot')}>Am uitat parola</button>
              </div>
            )}

            <ErrorNotice message={error} />
            <SuccessNotice message={notice} />
            <button className="button button-primary button-block" disabled={busy || mismatch}>
              {busy ? 'Se verifică…' : submitLabel}
            </button>
          </form>

          {(mode === 'forgot' || mode === 'reset') && (
            <p className="auth-switch"><button type="button" className="text-button" onClick={() => switchMode('login')}>Înapoi la autentificare</button></p>
          )}
          <p className="auth-footer muted small"><a href="#acasa">Despre proiect</a></p>
        </div>
      </main>
    </div>
  );
}
