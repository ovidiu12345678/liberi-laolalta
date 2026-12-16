import { useEffect, useState, type FormEvent } from 'react';
import { api, type AttachmentData, type Friend, type Notice, type User } from './api';
import { Icon } from './icons';
import { Attachment, Avatar, dateLabel, Empty, ErrorNotice, PageHeader, SuccessNotice, UploadButton } from './ui';

function PersonRow({person, subtitle, children}: {person: User; subtitle?: string; children?: React.ReactNode}) {
  return (
    <li className="person-row">
      <div className="person">
        <Avatar user={person} />
        <div className="person-text">
          <strong>{person.display_name}</strong>
          <span className="muted small">{subtitle ?? '@' + person.username}</span>
          {person.bio && <span className="person-bio small">{person.bio}</span>}
        </div>
      </div>
      {children && <div className="row-actions">{children}</div>}
    </li>
  );
}

export function People({user, friends, refresh, openChat}: {user: User; friends: Friend[]; refresh: () => Promise<void>; openChat: (user: User) => void}) {
  const [people, setPeople] = useState<User[]>([]);
  const [blocks, setBlocks] = useState<User[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [found, blocked] = await Promise.all([api<User[]>('/users?q=' + encodeURIComponent(search)), api<User[]>('/blocks')]);
      setPeople(found.filter(person => person.id !== user.id)); setBlocks(blocked);
    } catch (failure) { setError((failure as Error).message); }
  }
  useEffect(() => { void load(); }, []);

  async function act(path: string, method = 'POST') {
    setBusy(true); setError('');
    try { await api(path, {method}); await refresh(); await load(); }
    catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  const relation = (id: number) => friends.find(friend => friend.user.id === id);
  const pending = friends.filter(friend => friend.status === 'pending');
  const accepted = friends.filter(friend => friend.status === 'accepted');

  return (
    <>
      <PageHeader eyebrow="Aproape de oamenii tăi" title="Prieteni" />
      <ErrorNotice message={error} />

      {pending.length > 0 && (
        <section className="card">
          <h2 className="card-title">Cereri de prietenie</h2>
          <ul className="list">
            {pending.map(friend => (
              <PersonRow key={friend.user.id} person={friend.user} subtitle={friend.incoming ? 'Ți-a trimis o cerere' : 'Cerere trimisă'}>
                {friend.incoming && <button className="button button-primary button-small" disabled={busy} onClick={() => act('/friends/' + friend.user.id + '/accept')}>Acceptă</button>}
                <button className="button button-secondary button-small" disabled={busy} onClick={() => act('/friends/' + friend.user.id, 'DELETE')}>
                  {friend.incoming ? 'Refuză' : 'Anulează'}
                </button>
              </PersonRow>
            ))}
          </ul>
        </section>
      )}

      {accepted.length > 0 && (
        <section className="card">
          <h2 className="card-title">Prietenii tăi <span className="count">{accepted.length}</span></h2>
          <ul className="list">
            {accepted.map(friend => (
              <PersonRow key={friend.user.id} person={friend.user}>
                <button className="button button-primary button-small" onClick={() => openChat(friend.user)}><Icon name="chat" size={18} /> Mesaj</button>
              </PersonRow>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2 className="card-title">Caută în comunitate</h2>
        <form className="search" role="search" onSubmit={event => { event.preventDefault(); void load(); }}>
          <Icon name="search" />
          <label className="sr-only" htmlFor="people-search">Caută oameni</label>
          <input id="people-search" type="search" placeholder="Nume sau utilizator" value={search} maxLength={60} onChange={event => setSearch(event.target.value)} />
          <button className="button button-primary button-small">Caută</button>
        </form>
        {!people.length ? (
          <Empty title="Niciun rezultat">Invită pe cineva să își creeze cont.</Empty>
        ) : (
          <ul className="list">
            {people.map(person => {
              const friendship = relation(person.id);
              return (
                <PersonRow key={person.id} person={person}>
                  {friendship?.status === 'accepted' ? (
                    <>
                      <button className="button button-primary button-small" onClick={() => openChat(person)}>Mesaj</button>
                      <button className="button button-secondary button-small" disabled={busy} onClick={() => act('/friends/' + person.id, 'DELETE')}>Elimină</button>
                    </>
                  ) : friendship ? (
                    <span className="chip">{friendship.incoming ? 'Cerere primită' : 'Cerere trimisă'}</span>
                  ) : (
                    <button className="button button-primary button-small" disabled={busy} onClick={() => act('/friends/' + person.id)}><Icon name="plus" size={18} /> Adaugă</button>
                  )}
                  <button className="text-button danger" disabled={busy}
                    onClick={() => { if (confirm(`Blochezi pe ${person.display_name}? Prietenia și conversația nu vor mai fi disponibile.`)) void act('/blocks/' + person.id); }}>
                    Blochează
                  </button>
                </PersonRow>
              );
            })}
          </ul>
        )}
      </section>

      {blocks.length > 0 && (
        <section className="card">
          <h2 className="card-title">Persoane blocate</h2>
          <ul className="list">
            {blocks.map(person => (
              <PersonRow key={person.id} person={person}>
                <button className="button button-secondary button-small" disabled={busy} onClick={() => act('/blocks/' + person.id, 'DELETE')}>Deblochează</button>
              </PersonRow>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const themes = [['padure', 'Pădure'], ['cer', 'Cer'], ['apus', 'Apus']] as const;

export function Profile({user, onSave}: {user: User; onSave: (user: User) => void}) {
  const [theme, setTheme] = useState(user.theme);
  const [avatar, setAvatar] = useState(user.avatar_id);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setNotice(''); setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const updated = await api<User>('/me', {method: 'PATCH', body: JSON.stringify({display_name: data.get('display_name'), bio: data.get('bio'), theme, avatar_id: avatar})});
      onSave(updated); setNotice('Profilul a fost salvat.');
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  const preview = {...user, avatar_id: avatar, theme};
  return (
    <>
      <PageHeader eyebrow="Fii tu însuți" title="Profilul meu" />
      <section className={'card profile theme-' + theme}>
        <div className="profile-cover" aria-hidden="true" />
        <div className="profile-identity">
          <Avatar user={preview} size="xl" />
          <div>
            <h2>{user.display_name}</h2>
            <span className="muted">@{user.username}</span>
          </div>
        </div>
        <form className="form" onSubmit={save}>
          <div className="field">
            <span className="field-label">Fotografia de profil</span>
            <div className="toolbar-group">
              <UploadButton imagesOnly disabled={busy} onUploaded={file => setAvatar(file.id)} onError={setError} />
              {avatar && <button type="button" className="text-button" onClick={() => setAvatar(null)}>Elimină fotografia</button>}
            </div>
          </div>
          <div className="field">
            <label htmlFor="profile-name">Nume afișat</label>
            <input id="profile-name" name="display_name" defaultValue={user.display_name} minLength={2} maxLength={60} required />
          </div>
          <div className="field">
            <label htmlFor="profile-bio">Despre mine</label>
            <textarea id="profile-bio" name="bio" defaultValue={user.bio} maxLength={500} rows={3} placeholder="Câteva cuvinte despre tine…" />
          </div>
          <fieldset className="field">
            <legend className="field-label">Tema profilului</legend>
            <div className="theme-options">
              {themes.map(([value, label]) => (
                <label key={value} className={'theme-option theme-' + value}>
                  <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => setTheme(value)} />
                  <span className="theme-swatch" aria-hidden="true" />{label}
                </label>
              ))}
            </div>
          </fieldset>
          <ErrorNotice message={error} />
          <SuccessNotice message={notice} />
          <button className="button button-primary" disabled={busy}>{busy ? 'Se salvează…' : 'Salvează profilul'}</button>
        </form>
      </section>
    </>
  );
}

export function Notifications({onChange}: {onChange: () => void}) {
  const [items, setItems] = useState<Notice[]>([]);
  const [error, setError] = useState('');
  async function load() {
    try { setItems(await api<Notice[]>('/notifications')); onChange(); } catch (failure) { setError((failure as Error).message); }
  }
  useEffect(() => { void load(); }, []);
  async function markRead(id: number) {
    try { await api('/notifications/' + id + '/read', {method: 'POST'}); await load(); } catch (failure) { setError((failure as Error).message); }
  }
  return (
    <>
      <PageHeader title="Notificări">
        <button className="icon-button" onClick={load} aria-label="Actualizează notificările"><Icon name="refresh" /></button>
      </PageHeader>
      <ErrorNotice message={error} />
      <section className="card">
        {items.length ? (
          <ul className="list">
            {items.map(item => (
              <li className={'notification' + (item.read ? '' : ' is-unread')} key={item.id}>
                <div>
                  <strong>{item.text}</strong>
                  <span className="muted small">{dateLabel(item.created_at)}</span>
                </div>
                {!item.read && <button className="button button-secondary button-small" onClick={() => markRead(item.id)}><Icon name="check" size={18} /> Citită</button>}
              </li>
            ))}
          </ul>
        ) : <Empty title="E liniște pentru moment">Aici apar cererile de prietenie, mesajele și comenzile.</Empty>}
      </section>
    </>
  );
}

type Listing = {id: number; title: string; description: string; price_bani: number; seller: User; attachment: AttachmentData | null; can_pay: boolean};
type Order = {id: string; title: string; status: string; amount_bani: number; is_seller: boolean};
const money = (value: number) => new Intl.NumberFormat('ro-RO', {style: 'currency', currency: 'RON'}).format(value / 100);

export function Market({user}: {user: User}) {
  const [items, setItems] = useState<Listing[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState(false);
  const [error, setError] = useState('');
  const [file, setFile] = useState<AttachmentData | null>(null);
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);

  async function load() {
    try {
      const [listings, myOrders, capabilities] = await Promise.all([api<Listing[]>('/market'), api<Order[]>('/orders'), api<{payments: boolean}>('/capabilities')]);
      setItems(listings); setOrders(myOrders); setPayments(capabilities.payments);
    } catch (failure) { setError((failure as Error).message); }
  }
  useEffect(() => { void load(); }, []);

  async function act(path: string, method = 'POST', body?: unknown) {
    setBusy(true); setError('');
    try {
      const response = await api<{url?: string}>(path, {method, body: body ? JSON.stringify(body) : undefined});
      if (response?.url) {
        const url = new URL(response.url);
        if (url.protocol === 'https:' && (url.hostname === 'checkout.stripe.com' || url.hostname === 'connect.stripe.com')) location.assign(url.href);
        else throw new Error('Adresa serviciului de plăți nu este validă.');
      } else await load();
      return true;
    } catch (failure) { setError((failure as Error).message); return false; } finally { setBusy(false); }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const ok = await act('/market', 'POST', {title: data.get('title'), description: data.get('description'), price_bani: Math.round(Number(data.get('price')) * 100), media_id: file?.id || null});
    if (ok) { form.reset(); setFile(null); setShowForm(false); }
  }

  return (
    <>
      <PageHeader eyebrow="Lucruri care primesc o nouă poveste" title="Piața comunității">
        <button className="button button-primary" onClick={() => setShowForm(!showForm)} aria-expanded={showForm}>
          <Icon name={showForm ? 'x' : 'plus'} size={18} /> {showForm ? 'Închide' : 'Anunț nou'}
        </button>
      </PageHeader>
      <p className="notice notice-info small">{payments ? 'Plățile sunt în modul de test. Nu folosi datele unui card real.' : 'Anunțurile sunt disponibile. Plățile online nu sunt încă activate.'}</p>
      <ErrorNotice message={error} />
      {payments && <button className="button button-secondary" disabled={busy} onClick={() => act('/payments/onboarding')}>Configurează contul de vânzător (test)</button>}

      {showForm && (
        <form className="card form" onSubmit={create}>
          <h2 className="card-title">Un anunț nou</h2>
          <div className="field"><label htmlFor="listing-title">Titlu</label><input id="listing-title" name="title" minLength={3} maxLength={100} required /></div>
          <div className="field"><label htmlFor="listing-description">Descriere</label><textarea id="listing-description" name="description" minLength={5} maxLength={3000} rows={3} required /></div>
          <div className="field"><label htmlFor="listing-price">Preț (lei)</label><input id="listing-price" name="price" type="number" inputMode="decimal" min="0.01" max="100000" step="0.01" required /></div>
          <div className="toolbar-group">
            <UploadButton imagesOnly disabled={busy} onUploaded={setFile} onError={setError} />
            {file && <span className="muted small">{file.name}</span>}
          </div>
          <button className="button button-primary" disabled={busy}>Publică anunțul</button>
        </form>
      )}

      {items.length ? (
        <div className="market-grid">
          {items.map(item => (
            <article className="card listing" key={item.id}>
              <div className="listing-media">
                {item.attachment ? <Attachment id={item.attachment.id} data={item.attachment} /> : <div className="listing-placeholder" aria-hidden="true"><Icon name="store" size={40} /></div>}
              </div>
              <div className="listing-body">
                <h2>{item.title}</h2>
                <strong className="price">{money(item.price_bani)}</strong>
                <p>{item.description}</p>
                <span className="muted small">De la {item.seller.display_name}</span>
                {item.seller.id === user.id ? (
                  <button className="button button-secondary" disabled={busy} onClick={() => { if (confirm('Retragi acest anunț?')) void act('/market/' + item.id, 'DELETE'); }}>Retrage anunțul</button>
                ) : (
                  <button className="button button-primary" disabled={busy || !payments || !item.can_pay} onClick={() => act('/market/' + item.id + '/checkout')}>
                    {payments && item.can_pay ? 'Cumpără (test)' : 'Plata nu este disponibilă'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : <div className="card"><Empty title="Piața începe cu primul anunț">Adaugă o ofertă, o fotografie și un preț.</Empty></div>}

      {orders.length > 0 && (
        <section className="card">
          <h2 className="card-title">Comenzile mele</h2>
          <ul className="list">
            {orders.map(order => (
              <li className="person-row" key={order.id}>
                <div className="person-text"><strong>{order.title}</strong><span className="muted small">{money(order.amount_bani)} · {order.status}</span></div>
                <div className="row-actions">
                  {order.status === 'paid' && !order.is_seller && <button className="button button-secondary button-small" disabled={busy} onClick={() => act('/orders/' + order.id + '/refund-request')}>Cere rambursare</button>}
                  {order.is_seller && ['paid', 'refund_requested'].includes(order.status) && (
                    <button className="button button-secondary button-small" disabled={busy} onClick={() => { if (confirm('Confirmi rambursarea plății de test?')) void act('/orders/' + order.id + '/refund'); }}>Rambursează</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

type ModerationItem = {id: number; body: string; status: string; reasons: string[]};

export function Moderation() {
  const [items, setItems] = useState<ModerationItem[]>([]);
  const [error, setError] = useState('');
  async function load() { try { setItems(await api<ModerationItem[]>('/moderation')); } catch (failure) { setError((failure as Error).message); } }
  useEffect(() => { void load(); }, []);
  async function resolve(id: number, visible: boolean) {
    try { await api('/moderation/' + id, {method: 'POST', body: JSON.stringify({visible})}); await load(); } catch (failure) { setError((failure as Error).message); }
  }
  return (
    <>
      <PageHeader title="Moderare"><button className="icon-button" onClick={load} aria-label="Actualizează"><Icon name="refresh" /></button></PageHeader>
      <ErrorNotice message={error} />
      {!items.length && <div className="card"><Empty title="Nu sunt postări de verificat" /></div>}
      <div className="stack">
        {items.map(item => (
          <article className="card post" key={item.id}>
            <p className="post-body">{item.body}</p>
            {item.reasons.map((reason, index) => <p key={index} className="notice notice-warning small">{reason}</p>)}
            <div className="row-actions">
              <button className="button button-primary button-small" onClick={() => resolve(item.id, true)}>Păstrează vizibilă</button>
              <button className="button button-secondary button-small" onClick={() => resolve(item.id, false)}>Ascunde</button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
