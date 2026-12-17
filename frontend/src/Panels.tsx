import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type AttachmentData, type Friend, type Notice, type User } from './api';
import { Icon } from './icons';
import { loadPromoted, money, PromoteDialog, PromotedCard, PromotionStats, type Category, type Listing, type Promoted } from './Promotions';
import { CountryOptions } from './profileFields';
import { Attachment, Avatar, dateLabel, Empty, ErrorNotice, PageHeader, SuccessNotice, UploadButton } from './ui';

function PersonRow({person, subtitle, onOpen, children}: {person: User; subtitle?: string; onOpen?: (user: User) => void; children?: React.ReactNode}) {
  const place = [person.city, person.country].filter(Boolean).join(', ');
  return (
    <li className="person-row">
      <button type="button" className="person person-link" onClick={() => onOpen?.(person)} disabled={!onOpen} aria-label={'Vezi profilul lui ' + person.display_name}>
        <Avatar user={person} />
        <div className="person-text">
          <strong>{person.display_name}</strong>
          <span className="muted small">{subtitle ?? '@' + person.username + (place ? ' · ' + place : '')}</span>
          {person.bio && <span className="person-bio small">{person.bio}</span>}
        </div>
      </button>
      {children && <div className="row-actions">{children}</div>}
    </li>
  );
}

export function People({user, friends, refresh, openChat, openProfile}: {user: User; friends: Friend[]; refresh: () => Promise<void>; openChat: (user: User) => void; openProfile: (user: User) => void}) {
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

  const [suggested, setSuggested] = useState<{user: User; reasons: string[]}[]>([]);
  useEffect(() => { api<{user: User; reasons: string[]}[]>('/suggestions').then(setSuggested).catch(() => {}); }, [friends.length]);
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
              <PersonRow key={friend.user.id} person={friend.user} onOpen={openProfile} subtitle={friend.incoming ? 'Ți-a trimis o cerere' : 'Cerere trimisă'}>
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
              <PersonRow key={friend.user.id} person={friend.user} onOpen={openProfile}>
                <button className="button button-primary button-small" onClick={() => openChat(friend.user)}><Icon name="chat" size={18} /> Mesaj</button>
              </PersonRow>
            ))}
          </ul>
        </section>
      )}

      {suggested.filter(item => !relation(item.user.id)).length > 0 && (
        <section className="card">
          <h2 className="card-title">Persoane pe care le-ai putea cunoaște</h2>
          <ul className="list">
            {suggested.filter(item => !relation(item.user.id)).map(item => (
              <PersonRow key={item.user.id} person={item.user} subtitle={item.reasons.join(' · ')} onOpen={openProfile}>
                <button className="button button-primary button-small" disabled={busy} onClick={() => act('/friends/' + item.user.id)}><Icon name="plus" size={18} /> Adaugă</button>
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
                <PersonRow key={person.id} person={person} onOpen={openProfile}>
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

type Order = {id: string; title: string; status: string; amount_bani: number; fee_bani: number; is_seller: boolean; other_name: string; simulated: boolean};
type Capabilities = {payments: boolean; payments_mode: 'stripe' | 'simulare' | 'off'; platform_fee_bps: number; categories: Category[]; topics: Category[]};
type PendingCheckout = {order_id: string; title: string; amount_bani: number; fee_bani: number};
const orderStatus: Record<string, [string, string]> = {
  created: ['Așteaptă plata', 'warning'],
  paid: ['Plătită', 'success'],
  refund_requested: ['Rambursare cerută', 'warning'],
  refund_pending: ['Rambursare în curs', 'warning'],
  refunded: ['Rambursată', 'neutral'],
  canceled: ['Anulată', 'neutral'],
  failed: ['Eșuată', 'error'],
};

function CheckoutDialog({checkout, busy, onPay, onCancel}: {checkout: PendingCheckout; busy: boolean; onPay: () => void; onCancel: () => void}) {
  return (
    <div className="dialog-backdrop" role="presentation" onClick={event => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
      <div className="dialog card" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
        <p className="eyebrow">Plată simulată</p>
        <h2 id="checkout-title">{checkout.title}</h2>
        <dl className="receipt">
          <div><dt>Preț</dt><dd>{money(checkout.amount_bani)}</dd></div>
          {checkout.fee_bani > 0 && <div><dt>din care comisionul platformei</dt><dd>{money(checkout.fee_bani)}</dd></div>}
          <div className="receipt-total"><dt>Total de plată</dt><dd>{money(checkout.amount_bani)}</dd></div>
        </dl>
        <p className="notice notice-info small">Aceasta este o simulare pentru testare. Nu se folosește niciun card și nu se transferă bani reali.</p>
        <div className="dialog-actions">
          <button className="button button-secondary" disabled={busy} onClick={onCancel}>Anulează comanda</button>
          <button className="button button-primary" disabled={busy} onClick={onPay} autoFocus>{busy ? 'Se procesează…' : 'Confirmă plata'}</button>
        </div>
      </div>
    </div>
  );
}

function OrderList({title, orders, busy, act}: {title: string; orders: Order[]; busy: boolean; act: (path: string) => Promise<boolean>}) {
  if (!orders.length) return null;
  return (
    <section className="card">
      <h2 className="card-title">{title} <span className="count">{orders.length}</span></h2>
      <ul className="list">
        {orders.map(order => {
          const [label, tone] = orderStatus[order.status] || [order.status, 'neutral'];
          return (
            <li className="person-row" key={order.id}>
              <div className="person-text">
                <strong>{order.title}</strong>
                <span className="muted small">{money(order.amount_bani)} · {order.is_seller ? 'cumpărător' : 'vânzător'}: {order.other_name}{order.simulated ? ' · simulare' : ''}</span>
              </div>
              <div className="row-actions">
                <span className={'status-chip status-' + tone}>{label}</span>
                {order.status === 'created' && !order.is_seller && (
                  <>
                    {order.simulated && <button className="button button-primary button-small" disabled={busy} onClick={() => act('/orders/' + order.id + '/simulate-payment')}>Plătește</button>}
                    <button className="button button-secondary button-small" disabled={busy} onClick={() => act('/orders/' + order.id + '/cancel')}>Anulează</button>
                  </>
                )}
                {order.status === 'paid' && !order.is_seller && <button className="button button-secondary button-small" disabled={busy} onClick={() => act('/orders/' + order.id + '/refund-request')}>Cere rambursare</button>}
                {order.is_seller && ['paid', 'refund_requested'].includes(order.status) && (
                  <button className="button button-secondary button-small" disabled={busy} onClick={() => { if (confirm('Confirmi rambursarea către cumpărător?')) void act('/orders/' + order.id + '/refund'); }}>Rambursează</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ListingCard({item, user, busy, mode, categories, focused, onBuy, onRemove, onPromote}: {
  item: Listing; user: User; busy: boolean; mode: Capabilities['payments_mode']; categories: Category[]; focused: boolean;
  onBuy: () => void; onRemove: () => void; onPromote: () => void;
}) {
  const [open, setOpen] = useState(focused);
  const card = useRef<HTMLElement>(null);
  const viewed = useRef(false);
  useEffect(() => { if (focused) { setOpen(true); card.current?.scrollIntoView({behavior: 'smooth', block: 'center'}); } }, [focused]);
  useEffect(() => {
    // Deschiderea detaliilor e un semnal de interes pentru categoria anunțului (o dată pe oră, decis de server).
    if (open && !viewed.current && item.seller.id !== user.id) { viewed.current = true; api('/market/' + item.id + '/view', {method: 'POST'}).catch(() => {}); }
  }, [open]);
  const category = categories.find(entry => entry.id === item.category);
  return (
    <article ref={card} className={'card listing' + (focused ? ' is-focused' : '')}>
      <div className="listing-media">
        {item.attachment ? <Attachment id={item.attachment.id} data={item.attachment} /> : <div className="listing-placeholder" aria-hidden="true"><Icon name="store" size={40} /></div>}
      </div>
      <div className="listing-body">
        <div className="listing-tags">
          {category && category.id !== 'altele' && <span className="chip">{category.label}</span>}
          {item.seller.city && <span className="chip"><Icon name="pin" size={14} /> {item.seller.city}</span>}
        </div>
        <h2>{item.title}</h2>
        <strong className="price">{money(item.price_bani)}</strong>
        <p className={open ? '' : 'is-clamped'}>{item.description}</p>
        <button type="button" className="text-button small listing-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Mai puțin' : 'Vezi detalii'}</button>
        <span className="muted small">De la {item.seller.display_name}</span>
        {item.seller.id === user.id ? (
          <div className="listing-owner">
            <button className="button button-primary" disabled={busy} onClick={onPromote}><Icon name="live" size={18} /> Promovează gratuit</button>
            <button className="button button-secondary" disabled={busy} onClick={onRemove}>Retrage</button>
          </div>
        ) : (
          <button className="button button-primary" disabled={busy || !item.can_pay} onClick={onBuy}>
            {item.can_pay ? 'Cumpără' : mode === 'off' ? 'Plata nu este disponibilă' : 'Vânzătorul nu primește încă plăți'}
          </button>
        )}
      </div>
    </article>
  );
}

export function Market({user, focusId}: {user: User; focusId: number | null}) {
  const [items, setItems] = useState<Listing[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [capabilities, setCapabilities] = useState<Capabilities>({payments: false, payments_mode: 'off', platform_fee_bps: 0, categories: [], topics: []});
  const [filters, setFilters] = useState({q: '', category: '', city: ''});
  const [promoted, setPromoted] = useState<Promoted[]>([]);
  const [promoting, setPromoting] = useState<Listing | null>(null);
  const [statsKey, setStatsKey] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [file, setFile] = useState<AttachmentData | null>(null);
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [checkout, setCheckout] = useState<PendingCheckout | null>(null);
  const [focused, setFocused] = useState<number | null>(focusId);
  const mode = capabilities.payments_mode;

  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value.trim())).toString();

  async function load() {
    try {
      const [listings, myOrders, caps] = await Promise.all([api<Listing[]>('/market' + (query ? '?' + query : '')), api<Order[]>('/orders'), api<Capabilities>('/capabilities')]);
      setItems(listings); setOrders(myOrders); setCapabilities(caps);
      return {myOrders, caps};
    } catch (failure) { setError((failure as Error).message); return null; }
  }

  // Promovările potrivite pentru tine apar sus (fiecare afișare se numără, deci le cerem o singură dată).
  useEffect(() => { loadPromoted('market').then(setPromoted).catch(() => {}); }, []);
  useEffect(() => { const timer = setTimeout(() => { void load(); }, 300); return () => clearTimeout(timer); }, [query]);

  useEffect(() => {
    void Promise.resolve(load()).then(result => {
      // La întoarcerea de la Stripe, verificăm comenzile încă neconfirmate.
      if (!result || result.caps.payments_mode !== 'stripe') return;
      const waiting = result.myOrders.filter(order => order.status === 'created' && !order.is_seller && !order.simulated);
      if (waiting.length) Promise.all(waiting.map(order => api('/orders/' + order.id + '/confirm', {method: 'POST'}).catch(() => null))).then(() => load());
    });
  }, []);

  async function act(path: string, method = 'POST', body?: unknown, success = '') {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await api<{url?: string}>(path, {method, body: body ? JSON.stringify(body) : undefined});
      if (response?.url) {
        const url = new URL(response.url);
        if (url.protocol === 'https:' && (url.hostname === 'checkout.stripe.com' || url.hostname === 'connect.stripe.com')) location.assign(url.href);
        else throw new Error('Adresa serviciului de plăți nu este validă.');
      } else await load();
      if (success) setNotice(success);
      return true;
    } catch (failure) { setError((failure as Error).message); return false; } finally { setBusy(false); }
  }

  async function buy(item: Listing) {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await api<PendingCheckout & {url?: string; simulated?: boolean}>('/market/' + item.id + '/checkout', {method: 'POST'});
      if (response.simulated) { setCheckout(response); return; }
      if (response.url) {
        const url = new URL(response.url);
        if (url.protocol === 'https:' && url.hostname === 'checkout.stripe.com') location.assign(url.href);
        else throw new Error('Adresa serviciului de plăți nu este validă.');
      }
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  async function finishCheckout(pay: boolean) {
    if (!checkout) return;
    const ok = await act('/orders/' + checkout.order_id + (pay ? '/simulate-payment' : '/cancel'), 'POST', undefined,
      pay ? `Plata pentru „${checkout.title}” a fost confirmată. Vânzătorul a fost anunțat.` : 'Comanda a fost anulată.');
    if (ok) setCheckout(null);
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const ok = await act('/market', 'POST', {title: data.get('title'), description: data.get('description'), category: data.get('category'), price_bani: Math.round(Number(data.get('price')) * 100), media_id: file?.id || null}, 'Anunțul a fost publicat.');
    if (ok) { form.reset(); setFile(null); setShowForm(false); }
  }

  const modeNotice = {
    simulare: 'Plățile sunt în modul simulare: poți testa tot fluxul de cumpărare fără card și fără bani reali.',
    stripe: 'Plățile sunt în modul de test Stripe. Folosește cardul de test 4242 4242 4242 4242, nu un card real.',
    off: 'Anunțurile sunt disponibile. Plățile online nu sunt încă activate.',
  }[mode];

  return (
    <>
      <PageHeader eyebrow="Lucruri care primesc o nouă poveste" title="Piața comunității">
        <button className="button button-primary" onClick={() => setShowForm(!showForm)} aria-expanded={showForm}>
          <Icon name={showForm ? 'x' : 'plus'} size={18} /> {showForm ? 'Închide' : 'Anunț nou'}
        </button>
      </PageHeader>
      <p className="notice notice-info small">{modeNotice}</p>
      <ErrorNotice message={error} />
      <SuccessNotice message={notice} />
      {mode === 'stripe' && <button className="button button-secondary" disabled={busy} onClick={() => act('/payments/onboarding')}>Configurează contul de vânzător</button>}

      {showForm && (
        <form className="card form" onSubmit={create}>
          <h2 className="card-title">Un anunț nou</h2>
          <div className="field"><label htmlFor="listing-title">Titlu</label><input id="listing-title" name="title" minLength={3} maxLength={100} required placeholder="ex. Ie cusută manual" /></div>
          <div className="field">
            <label htmlFor="listing-category">Categorie</label>
            <select id="listing-category" name="category" defaultValue="altele">
              {capabilities.categories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
            <small className="field-hint">Categoria ajută anunțul să ajungă la cei interesați.</small>
          </div>
          <div className="field"><label htmlFor="listing-description">Descriere</label><textarea id="listing-description" name="description" minLength={5} maxLength={3000} rows={3} required placeholder="Starea, mărimea, cum se face predarea…" /></div>
          <div className="field">
            <label htmlFor="listing-price">Preț (lei)</label>
            <input id="listing-price" name="price" type="number" inputMode="decimal" min="0.01" max="100000" step="0.01" required />
            {capabilities.platform_fee_bps > 0 && <small className="field-hint">Platforma reține un comision de {capabilities.platform_fee_bps / 100}% din fiecare vânzare.</small>}
          </div>
          <div className="toolbar-group">
            <UploadButton imagesOnly disabled={busy} onUploaded={setFile} onError={setError} />
            {file && <span className="muted small">{file.name}</span>}
          </div>
          <button className="button button-primary" disabled={busy}>Publică anunțul</button>
        </form>
      )}

      <form className="card market-filters" role="search" onSubmit={event => event.preventDefault()}>
        <div className="search">
          <Icon name="search" />
          <label className="sr-only" htmlFor="market-search">Caută în piață</label>
          <input id="market-search" type="search" placeholder="Ce cauți? ex. bicicletă, ie, lampă" value={filters.q} maxLength={80} onChange={event => setFilters({...filters, q: event.target.value})} />
        </div>
        <div className="market-filter-row">
          <label className="sr-only" htmlFor="market-category">Categorie</label>
          <select id="market-category" value={filters.category} onChange={event => setFilters({...filters, category: event.target.value})}>
            <option value="">Toate categoriile</option>
            {capabilities.categories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <label className="sr-only" htmlFor="market-city">Oraș</label>
          <input id="market-city" placeholder="Orașul" value={filters.city} maxLength={80} onChange={event => setFilters({...filters, city: event.target.value})} />
          {query && <button type="button" className="text-button small" onClick={() => setFilters({q: '', category: '', city: ''})}>Șterge filtrele</button>}
        </div>
      </form>

      {promoted.length > 0 && !query && (
        <div className="promoted-row">
          {promoted.map(item => (
            <PromotedCard key={item.promotion_id} item={item} onHide={id => setPromoted(list => list.filter(entry => entry.promotion_id !== id))}
              onOpen={listing => { setFilters({q: '', category: '', city: ''}); setFocused(listing.id); }} />
          ))}
        </div>
      )}

      {items.length ? (
        <div className="market-grid">
          {items.map(item => (
            <ListingCard key={item.id} item={item} user={user} busy={busy} mode={mode} categories={capabilities.categories} focused={focused === item.id}
              onBuy={() => buy(item)} onPromote={() => setPromoting(item)}
              onRemove={() => { if (confirm('Retragi acest anunț?')) void act('/market/' + item.id, 'DELETE', undefined, 'Anunțul a fost retras.'); }} />
          ))}
        </div>
      ) : query ? <div className="card"><Empty title="Niciun anunț găsit">Încearcă alte cuvinte sau șterge filtrele.</Empty></div>
        : <div className="card"><Empty title="Piața începe cu primul anunț">Adaugă o ofertă, o fotografie și un preț.</Empty></div>}

      <PromotionStats categories={capabilities.topics} refreshKey={statsKey} onChange={setNotice} />

      <OrderList title="Cumpărăturile mele" orders={orders.filter(order => !order.is_seller)} busy={busy} act={path => act(path)} />
      <OrderList title="Vânzările mele" orders={orders.filter(order => order.is_seller)} busy={busy} act={path => act(path)} />

      {promoting && (
        <PromoteDialog listing={promoting} categories={capabilities.topics} onClose={() => setPromoting(null)}
          onDone={message => { setPromoting(null); setNotice(message); setStatsKey(value => value + 1); }} />
      )}
      <CountryOptions />
      {checkout && <CheckoutDialog checkout={checkout} busy={busy} onPay={() => finishCheckout(true)} onCancel={() => finishCheckout(false)} />}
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
