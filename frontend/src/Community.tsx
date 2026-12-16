import { useCallback, useEffect, useState } from 'react';
import { api, getToken, setToken, type Friend, type Notice, type User } from './api';
import Auth, { type AuthMode } from './Auth';
import Chat from './Chat';
import Feed from './Feed';
import { Icon, type IconName } from './icons';
import { Market, Moderation, Notifications, People, Profile } from './Panels';
import { Avatar, ErrorNotice, Logo, Motif, visibilityIcons, visibilityLabels } from './ui';

type Tab = 'feed' | 'people' | 'chat' | 'market' | 'profile' | 'notifications' | 'moderation';
const navigation: {id: Tab; label: string; icon: IconName}[] = [
  {id: 'feed', label: 'Noutăți', icon: 'home'},
  {id: 'people', label: 'Prieteni', icon: 'users'},
  {id: 'chat', label: 'Mesaje', icon: 'chat'},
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
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [tab, setTab] = useState<Tab>('feed');
  const [friends, setFriends] = useState<Friend[]>([]);
  const [chatWith, setChatWith] = useState<User | null>(null);
  const [unread, setUnread] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Reia sesiunea salvată, dacă există.
  useEffect(() => {
    if (!getToken()) return;
    api<User>('/me').then(setUser).catch(() => setToken('')).finally(() => setChecking(false));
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

  useEffect(() => { if (user) { void loadFriends(); void loadUnread(); } }, [user?.id, loadFriends, loadUnread]);
  useEffect(() => { window.scrollTo({top: 0}); }, [tab]);

  function go(next: Tab) { setTab(next); setError(''); }
  function openChat(person: User) { setChatWith(person); go('chat'); }

  async function logout() {
    try { await api('/auth/logout', {method: 'POST'}); } catch { /* sesiunea poate fi deja expirată */ }
    setToken(''); setUser(null); setFriends([]); setChatWith(null); setTab('feed');
    setNotice('Ai ieșit din cont. Pe curând!');
  }

  if (checking) return <div className="splash"><Logo /><p className="muted">Se deschide comunitatea…</p></div>;

  if (!user) {
    return (
      <Auth
        resetToken={resetToken} initialMode={initialMode} notice={notice}
        onLogin={response => { setToken(response.access_token); setUser(response.user); setNotice(''); setTab('feed'); }}
      />
    );
  }

  const pendingIncoming = friends.filter(friend => friend.status === 'pending' && friend.incoming).length;
  const items = user.is_admin ? [...navigation, {id: 'moderation' as Tab, label: 'Moderare', icon: 'shield' as IconName}] : navigation;

  return (
    <div className={'app theme-' + user.theme}>
      <a className="skip" href="#continut">Sari la conținut</a>
      <header className="topbar">
        <Logo href="#/comunitate" />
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
                  </span>
                  <span className="nav-label">{item.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <main className={'content content-' + tab} id="continut">
          <ErrorNotice message={error} />
          {tab === 'feed' && <Feed user={user} />}
          {tab === 'people' && <People user={user} friends={friends} refresh={loadFriends} openChat={openChat} />}
          {tab === 'chat' && <Chat user={user} friends={friends.filter(f => f.status === 'accepted').map(f => f.user)} initialPeer={chatWith} openPeople={() => go('people')} />}
          {tab === 'market' && <Market user={user} />}
          {tab === 'notifications' && <Notifications onChange={loadUnread} />}
          {tab === 'profile' && <Profile user={user} onSave={value => setUser({...value, is_admin: user.is_admin, email: user.email})} />}
          {tab === 'moderation' && user.is_admin && <Moderation />}
        </main>

        <Aside friends={friends} openPeople={() => go('people')} />
      </div>
    </div>
  );
}
