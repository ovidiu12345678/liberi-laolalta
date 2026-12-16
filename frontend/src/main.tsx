import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Landing from './Landing';
import Community from './Community';
import PreviewCommunity from './PreviewCommunity';
import { apiConfigured } from './api';
import './landing.css';
import './community.css';

function App() {
  const [route,setRoute]=useState(location.hash);
  useEffect(()=>{const update=()=>setRoute(location.hash);window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
  const community=route.startsWith('#/');
  return community ? (apiConfigured ? <Community resetToken={route.startsWith('#/reset')?new URLSearchParams(route.split('?')[1]).get('token')||'':undefined}/> : <PreviewCommunity/>) : <Landing/>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App/></StrictMode>);
