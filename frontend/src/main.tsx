import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Community from './Community';
import Landing from './Landing';
import './styles.css';
import { applyTheme, storedTheme } from './themes';
import { savePendingCode } from './VerifyEmail';

applyTheme(storedTheme(), false);

/** Linkul „Confirmă contul” din e-mail (#/confirmare?cod=123456): păstrăm codul pentru ecranul de confirmare. */
function capturePendingCode() {
  if (!location.hash.startsWith('#/confirmare')) return;
  const code = new URLSearchParams(location.hash.split('?')[1]).get('cod') || '';
  if (/^\d{6}$/.test(code)) savePendingCode(code);
  history.replaceState(null, '', '#/comunitate');
}
capturePendingCode();

function App() {
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const update = () => { capturePendingCode(); setRoute(location.hash); };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  useEffect(() => { if (route === '#acasa') window.scrollTo({top: 0}); else if (!route.startsWith('#/') && route.length > 1) { try { document.querySelector(route)?.scrollIntoView(); } catch { /* ancoră invalidă */ } } }, [route]);

  if (!route.startsWith('#/')) return <Landing />;
  const resetToken = route.startsWith('#/reset') ? new URLSearchParams(route.split('?')[1]).get('token') || '' : undefined;
  return <Community key={route.startsWith('#/inregistrare') ? 'register' : 'login'} resetToken={resetToken}
    initialMode={route.startsWith('#/inregistrare') ? 'register' : 'login'} />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
