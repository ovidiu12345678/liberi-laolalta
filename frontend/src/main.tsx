import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Community from './Community';
import Landing from './Landing';
import './styles.css';

function App() {
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const update = () => setRoute(location.hash);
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
