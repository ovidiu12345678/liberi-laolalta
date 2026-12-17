import { useCallback, useEffect, useState } from 'react';
import { api, getToken, setToken, type Friend, type LiveStream, type Notice, type ProfileDetails, type User } from './api';
import CallManager, { type CallMedia, type CallRequest } from './Calls';
import Live from './Live';
import VerifyEmail, { hasPendingCode } from './VerifyEmail';
import { realtime } from './realtime';
import Auth, { type AuthMode } from './Auth';
import Chat from './Chat';
import Feed from './Feed';
import { Icon, type IconName } from './icons';
import { Market, Moderation, Notifications, People } from './Panels';
import { PersonProfile, Profile } from './Profile';
import { applyTheme, getTheme } from './themes';
import { Avatar, ErrorNotice, Logo, Motif, visibilityIcons, visibilityLabels } from './ui';

type Tab = 'feed' | 'people' | 'chat' | 'live' | 'market' | 'profile' | 'person' | 'notifications' | 'moderation';
const navigation: {id: Tab; label: string; icon: IconName}[] = [
  {id: 'feed', label: 'Noutăți', icon: 'home'},
  {id: 'people', label: 'Prieteni', icon: 'users'},
  {id: 'chat', label: 'Mesaje', icon: 'chat'},
  {id: 'live', label: 'Live', icon: 'live'},
  {id: 'market', label: 'Piață', icon: 'store'},
  {id: 'profile', label: 'Profil', icon: 'user'},
];

function Aside({friends, openPeople}: {friends: Friend[]; openPeople: () => void}) {
  const incoming = friends.filter(friend => friend.status === 'pending' && friend.incoming);
  return (
    <aside className="aside" aria-label="Informații">
      <section className="card">
        <h2 className="card-title">Cereri de prietenie</h2>
        {incoming.length ? (
          <>
            <ul className="mini-list">
              {incoming.slice(0, 4).map(friend => (
                <li key={friend.user.id}><Avatar user={friend.user} size="sm" /><span>{friend.user.display_name}</span></li>
              ))}
            </ul>
            <button className="button button-secondary button-block" onClick={openPeople}>Vezi cererile ({incoming.length})</button>
          </>
        ) : <p className="muted small">Nicio cerere nouă. Caută oameni pe care îi cunoști în secțiunea Prieteni.</p>}
      </section>
      <section className="card">
        <h2 className="card-title">Cine vede ce postezi</h2>
        <ul className="legend">
          {(['public', 'friends', 'private'] as const).map(key => (
            <li key={key}><Icon name={visibilityIcons[key]} size={18} /><span><strong>{visibilityLabels[key]}</strong>
              {key === 'public' ? ' — oricine din comunitate' : key === 'friends' ? ' — doar prietenii acceptați' : ' — nimeni altcineva'}</span></li>
          ))}
        </ul>
      </section>
      <div className="aside-motto">
        <Motif />
        <p>Împreună, liberi<br />și în siguranță.</p>
      </div>
    </aside>
  );
}

export default function Community({resetToken, initialMode}: {resetToken?: string; initialMode?: AuthMode}) {
  const [user, setUser] = useState<ProfileDetails | null>(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [tab, setTab] = useState<Tab>('feed');
  const [friends, setFriends] = useState<Friend[]>([]);
  const [chatWith, setChatWith] = useState<User | null>(null);
  const [viewing, setViewing] = useState<{person: User; from: Tab} | null>(null);
  const [callRequest, setCallRequest] = useState<CallRequest | null>(null);
  const [liveAlert, setLiveAlert] = useState<LiveStream | null>(null);
  const [marketFocus, setMarketFocus] = useState<{id: number; at: number} | null>(null);
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Reia sesiunea salvată, dacă există.
  useEffect(() => {
    if (!getToken()) return;
    api<ProfileDetails>('/me').then(setUser).catch(() => setToken('')).finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    const expired = () => { setUser(null); setFriends([]); setNotice('Sesiunea a expirat. Intră din nou în cont.'); };
    window.addEventListener('session-expired', expired);
    return () => window.removeEventListener('session-expired', expired);
  }, []);

  const loadFriends = useCallback(async () => {
    try { setFriends(await api<Friend[]>('/friends')); } catch (failure) { setError((failure as Error).message); }
  }, []);
  const loadUnread = useCallback(async () => {
    try { setUnread((await api<Notice[]>('/notifications')).filter(item => !item.read).length); } catch { /* indicator opțional */ }
  }, []);

  const loadUnreadMessages = useCallback(async () => {
    try { setUnreadMessages((await api<{total: number}>('/chat/unread')).total); } catch { /* indicator opțional */ }
  }, []);

  // Până la confirmarea e-mailului contul nu are acces la comunitate, deci nu încărcăm nimic.
  const ready = Boolean(user && user.email_verified !== false);
  useEffect(() => { if (ready) { void loadFriends(); void loadUnread(); void loadUnreadMessages(); } }, [user?.id, ready, loadFriends, loadUnread, loadUnreadMessages]);
  // Verifică periodic mesajele și notificările noi cât timp ești în aplicație.
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => { void loadUnreadMessages(); void loadUnread(); }, 30000);
    return () => clearInterval(timer);
  }, [user?.id, ready, loadUnreadMessages, loadUnread]);
  // O singură conexiune în timp real cât ești în cont: mesaje, apeluri, live-uri.
  useEffect(() => {
    if (!user || !ready) return;
    realtime.start();
    const off = realtime.on(event => {
      if (event.type === 'message' && event.message.sender_id !== user.id) void loadUnreadMessages();
      if (event.type === 'live-started') { setLiveAlert(event.live); void loadUnread(); }
    });
    return () => { off(); realtime.stop(); };
  }, [user?.id, ready, loadUnreadMessages, loadUnread]);
  useEffect(() => { window.scrollTo({top: 0}); }, [tab]);
  useEffect(() => { if (user) applyTheme(user.theme); }, [user?.theme]);

  function go(next: Tab) { setTab(next); setError(''); }
  function openChat(person: User) { setChatWith(person); go('chat'); }
  function startCall(person: User, media: CallMedia) { setCallRequest({peer: person, media, at: Date.now()}); }
  function openListing(listing: {id: number}) { setMarketFocus({id: listing.id, at: Date.now()}); go('market'); }
  function openProfile(person: User) {
    if (person.id === user?.id) { go('profile'); return; }
    setViewing({person, from: tab === 'person' ? viewing?.from || 'feed' : tab}); go('person');
  }

  async function logout() {
    try { await api('/auth/logout', {method: 'POST'}); } catch { /* sesiunea poate fi deja expirată */ }
    setToken(''); setUser(null); setFriends([]); setChatWith(null); setTab('feed');
    setNotice('Ai ieșit din cont. Pe curând!');
  }

  if (checking) return <div className="splash"><Logo /><p className="muted">Se deschide comunitatea…</p></div>;

  if (!user) {
    return (
      <Auth
        resetToken={resetToken} initialMode={initialMode}
        notice={notice || (hasPendingCode() ? 'Intră în contul pe care l-ai creat: codul din e-mail se completează și se confirmă singur.' : '')}
        onLogin={response => { setToken(response.access_token); setUser(response.user); setNotice(''); setTab('feed'); }}
      />
    );
  }

  if (!ready) return <VerifyEmail user={user} onVerified={setUser} onLogout={logout} />;

  const pendingIncoming = friends.filter(friend => friend.status === 'pending' && friend.incoming).length;
  const items = user.is_admin ? [...navigation, {id: 'moderation' as Tab, label: 'Moderare', icon: 'shield' as IconName}] : navigation;

  return (
    <div className="app">
      <a className="skip" href="#continut">Sari la conținut</a>
      <header className="topbar">
        <div className="topbar-brand">
          <Logo href="#/comunitate" />
          {getTheme(user.theme).emoji && <span className="theme-ornament" aria-hidden="true">{getTheme(user.theme).emoji}</span>}
        </div>
        <div className="topbar-actions">
          <button className={'icon-button badge-host' + (tab === 'notifications' ? ' is-active' : '')} onClick={() => go('notifications')}
            aria-label={unread ? `Notificări, ${unread} necitite` : 'Notificări'}>
            <Icon name="bell" />
            {unread > 0 && <span className="badge">{unread > 9 ? '9+' : unread}</span>}
          </button>
          <button className="topbar-user" onClick={() => go('profile')} aria-label="Profilul meu">
            <Avatar user={user} size="sm" /><span className="topbar-name">{user.display_name}</span>
          </button>
          <button className="icon-button" onClick={logout} aria-label="Ieși din cont" title="Ieși din cont"><Icon name="logout" /></button>
        </div>
      </header>

      <div className="shell">
        <nav className="sidenav" aria-label="Comunitate">
          <div className="sidenav-profile">
            <Avatar user={user} size="lg" />
            <strong>{user.display_name}</strong>
            <span className="muted">@{user.username}</span>
          </div>
          <ul>
            {items.map(item => (
              <li key={item.id}>
                <button className={'nav-item' + (tab === item.id ? ' is-active' : '')} aria-current={tab === item.id ? 'page' : undefined} onClick={() => go(item.id)}>
                  <span className="badge-host">
                    <Icon name={item.icon} />
                    {item.id === 'people' && pendingIncoming > 0 && <span className="badge badge-dot" aria-label={`${pendingIncoming} cereri noi`} />}
                    {item.id === 'chat' && unreadMessages > 0 && <span className="badge" aria-label={`${unreadMessages} mesaje necitite`}>{unreadMessages > 9 ? '9+' : unreadMessages}</span>}
                  </span>
                  <span className="nav-label">{item.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <main className={'content content-' + tab} id="continut">
          <ErrorNotice message={error} />
          {tab === 'feed' && <Feed user={user} openProfile={openProfile} openListing={openListing} />}
          {tab === 'people' && <People user={user} friends={friends} refresh={loadFriends} openChat={openChat} openProfile={openProfile} />}
          {tab === 'person' && viewing && <PersonProfile person={viewing.person} friends={friends} refresh={loadFriends} openChat={openChat} onBack={() => go(viewing.from)} />}
          {tab === 'chat' && <Chat user={user} initialPeer={chatWith} openPeople={() => go('people')} onUnreadChange={loadUnreadMessages} onCall={startCall} />}
          {tab === 'live' && <Live user={user} openProfile={openProfile} />}
          {tab === 'market' && <Market key={marketFocus?.at || 0} user={user} focusId={marketFocus?.id ?? null} />}
          {tab === 'notifications' && <Notifications onChange={loadUnread} />}
          {tab === 'profile' && <Profile user={user} onSave={setUser} />}
          {tab === 'moderation' && user.is_admin && <Moderation />}
        </main>

        <Aside friends={friends} openPeople={() => go('people')} />
      </div>

      {liveAlert && tab !== 'live' && (
        <div className="live-alert" role="status">
          <span className="live-pill">LIVE</span>
          <span><strong>{liveAlert.host.display_name}</strong> a intrat live: {liveAlert.title}</span>
          <button className="button button-primary button-small" onClick={() => { setLiveAlert(null); go('live'); }}>Vezi</button>
          <button className="icon-button" onClick={() => setLiveAlert(null)} aria-label="Închide anunțul"><Icon name="x" /></button>
        </div>
      )}
      <CallManager request={callRequest} />
    </div>
  );
}
