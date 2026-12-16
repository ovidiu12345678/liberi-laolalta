import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, setToken, type User, type Friend } from './api';
import { Avatar, Empty, ErrorNotice, Logo } from './ui';
import Feed from './Feed';
import Chat from './Chat';
import { People, Profile, Notifications, Market, Moderation } from './Panels';

type AuthResponse={access_token:string;user:User};
function Auth({onLogin,resetToken}:{onLogin:(value:AuthResponse)=>void;resetToken?:string}) {
  const [mode,setMode]=useState<'login'|'register'|'forgot'|'reset'>(resetToken?'reset':'login');
  const [error,setError]=useState('');const [notice,setNotice]=useState('');const [busy,setBusy]=useState(false);
  const formRef=useRef<HTMLFormElement>(null);
  useEffect(()=>{if(resetToken)setMode('reset');},[resetToken]);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setError('');setNotice('');setBusy(true);
    const data=new FormData(event.currentTarget);
    try{
      if(mode==='forgot'){const r=await api<{detail:string}>('/auth/forgot-password',{method:'POST',body:JSON.stringify({email:data.get('email')})});setNotice(r.detail);}
      else if(mode==='reset'){const r=await api<{detail:string}>('/auth/reset-password',{method:'POST',body:JSON.stringify({token:resetToken,password:data.get('password')})});setNotice(r.detail);setMode('login');location.hash='/comunitate';}
      else {const payload=mode==='register'?{username:String(data.get('username')).toLowerCase().trim(),display_name:data.get('display_name'),email:data.get('email')||null,password:data.get('password')}:{username:data.get('username'),password:data.get('password')};onLogin(await api<AuthResponse>('/auth/'+mode,{method:'POST',body:JSON.stringify(payload)}));}
    }catch(error){setError((error as Error).message);}finally{setBusy(false);}
  }
  return <div className="auth-layout"><section className="auth-story"><p className="eyebrow">Bun venit în comunitate</p><h1>Un loc pentru tine.<br/><em>Și pentru oamenii tăi.</em></h1><p>Conversații, idei și legături. Cu libertatea de a alege ce împărtășești și cu cine.</p><div className="auth-art" aria-hidden="true">☺ <span>♡</span> ☺</div><p className="muted">Versiune locală pentru testare.</p></section><section className="panel auth-panel"><h2>{mode==='register'?'Fă parte din poveste':mode==='forgot'?'Ai uitat parola?':mode==='reset'?'Alege o parolă nouă':'Ne bucurăm să te vedem'}</h2><p className="muted">{mode==='register'?'Creează-ți contul și începe prima conversație.':mode==='login'?'Intră în contul tău Liberi laolaltă.':'Introdu datele de mai jos pentru recuperare.'}</p><form ref={formRef} onSubmit={submit}>
    {mode==='register'&&<label>Numele afișat<input name="display_name" autoComplete="name" minLength={2} maxLength={60} required/></label>}
    {(mode==='login'||mode==='register')&&<label>Nume de utilizator<input name="username" autoComplete="username" pattern={mode==='register'?'[a-z0-9_]{3,30}':undefined} title="3–30 de litere mici, cifre sau _" maxLength={30} required/></label>}
    {(mode==='register'||mode==='forgot')&&<label>E-mail<input name="email" type="email" autoComplete="email" required/></label>}
    {mode!=='forgot'&&<label>Parolă<input name="password" type="password" autoComplete={mode==='login'?'current-password':'new-password'} minLength={mode==='login'?1:12} maxLength={128} required/>{mode!=='login'&&<small>Cel puțin 12 caractere.</small>}</label>}
    <ErrorNotice message={error}/>{notice&&<p role="status" className="success-notice">{notice}</p>}<button className="button primary" disabled={busy}>{busy?'Se verifică…':mode==='register'?'Creează cont':mode==='forgot'?'Trimite instrucțiunile':mode==='reset'?'Salvează parola':'Intră în cont'}</button>
    </form><div className="auth-switch">{mode!=='register'&&<button className="text-button" onClick={()=>{setMode('register');setError('');setNotice('');formRef.current?.reset();}}>Creează un cont nou</button>}{mode!=='login'&&<button className="text-button" onClick={()=>{setMode('login');setError('');setNotice('');}}>Am deja cont</button>}{mode==='login'&&<button className="text-button" onClick={()=>{setMode('forgot');setError('');}}>Am uitat parola</button>}</div></section></div>;
}
const tabs=[['feed','Noutăți','☷'],['people','Prieteni','♧'],['chat','Mesaje','☏'],['market','Piață','▧'],['notifications','Notificări','♧'],['profile','Profilul meu','☺']] as const;
export default function Community({resetToken}:{resetToken?:string}) {
 const [user,setUser]=useState<User|null>(null);const [tab,setTab]=useState('feed');const [friends,setFriends]=useState<Friend[]>([]);const [chatWith,setChatWith]=useState<User|null>(null);const [notice,setNotice]=useState('');
 const loadFriends=useCallback(async()=>{try{setFriends(await api<Friend[]>('/friends'));}catch(error){setNotice((error as Error).message);}},[]);
 useEffect(()=>{const expired=()=>{setUser(null);setFriends([]);setNotice('Sesiunea a expirat. Intră din nou în cont.');};window.addEventListener('session-expired',expired);return()=>window.removeEventListener('session-expired',expired);},[]);
 useEffect(()=>{if(user)void loadFriends();},[user?.id,loadFriends]);
 const enterChat=(person:User)=>{setChatWith(person);setTab('chat');};
 async function logout(){try{await api('/auth/logout',{method:'POST'});}catch{}setToken('');setUser(null);setFriends([]);setChatWith(null);setNotice('Ai ieșit din cont.');}
 return <div className={'community theme-'+(user?.theme||'padure')}><header className="community-header"><Logo/><div className="header-actions">{user?<><span className="current-name">{user.display_name}</span><button className="ghost" onClick={logout}>Ieși din cont</button></>:<a href="#acasa">Despre proiect</a>}</div></header>{!user?<><p className="auth-status" role="status">{notice}</p><Auth resetToken={resetToken} onLogin={response=>{setToken(response.access_token);setUser(response.user);setNotice('');setTab('feed');}}/></>:<div className="community-layout"><aside className="community-sidebar"><div className="side-profile"><Avatar user={user}/><strong>{user.display_name}</strong><span>@{user.username}</span></div><nav aria-label="Comunitate">{tabs.map(([id,label,icon])=><button key={id} className={tab===id?'active':''} aria-current={tab===id?'page':undefined} onClick={()=>{setTab(id);setNotice('');}}><span aria-hidden="true">{icon}</span>{label}</button>)}{user.is_admin&&<button className={tab==='moderation'?'active':''} onClick={()=>setTab('moderation')}>Moderare</button>}</nav><p className="side-motto">Împreună, liberi<br/>și în siguranță.</p></aside><main className="community-content"><ErrorNotice message={notice}/>{tab==='feed'&&<Feed user={user}/>} {tab==='people'&&<People user={user} friends={friends} refresh={loadFriends} openChat={enterChat}/>} {tab==='chat'&&<Chat user={user} friends={friends.filter(f=>f.status==='accepted').map(f=>f.user)} initialPeer={chatWith}/>} {tab==='profile'&&<Profile user={user} onSave={value=>setUser({...value,is_admin:user.is_admin})}/>} {tab==='notifications'&&<Notifications/>}{tab==='market'&&<Market user={user}/>} {tab==='moderation'&&user.is_admin&&<Moderation/>}</main></div>}</div>;
}
