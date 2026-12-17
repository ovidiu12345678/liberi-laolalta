import { useEffect, useState } from 'react';
import { api, type AttachmentData, type User } from './api';
import { Icon } from './icons';
import { ErrorNotice, useMedia } from './ui';

export type Category = {id: string; label: string};
export type Listing = {id: number; title: string; description: string; price_bani: number; category: string; seller: User; attachment: AttachmentData | null; can_pay: boolean};
export type Promoted = {promotion_id: number; reasons: string[]; listing: Listing};
type Target = {cities: string[]; country: string; age_min: number | null; age_max: number | null; gender: '' | 'f' | 'm'; occupations: string[]; interests: string[]; lookalike: boolean};
type PromotionStat = {id: number; listing_id: number; title: string; target: Target; starts_at: number; ends_at: number; active: boolean; impressions: number; clicks: number};

const recent = new Map<string, {at: number; request: Promise<Promoted[]>}>();
/** Fiecare cerere înseamnă afișări numărate; cererile repetate în câteva secunde (ex. ecran redesenat) primesc același răspuns. */
export function loadPromoted(placement: 'feed' | 'market') {
  const cached = recent.get(placement);
  if (cached && Date.now() - cached.at < 10000) return cached.request;
  const request = api<Promoted[]>('/promoted?limit=2');
  recent.set(placement, {at: Date.now(), request});
  request.catch(() => recent.delete(placement));
  return request;
}

export const money = (value: number) => new Intl.NumberFormat('ro-RO', {style: 'currency', currency: 'RON'}).format(value / 100);
const list = (text: string) => text.split(',').map(item => item.trim()).filter(Boolean);
const dayLabel = (seconds: number) => new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}).format(new Date(seconds * 1000));

function describe(target: Target, categories: Category[]) {
  const parts: string[] = [];
  if (target.cities.length) parts.push(target.cities.join(', '));
  if (target.country) parts.push(target.country);
  if (target.age_min || target.age_max) parts.push(`${target.age_min || 18}–${target.age_max || 99} ani`);
  if (target.gender) parts.push(target.gender === 'f' ? 'femei' : 'bărbați');
  if (target.occupations.length) parts.push('ocupație: ' + target.occupations.join(', '));
  if (target.lookalike) parts.push('asemănători cu fanii tăi');
  if (target.interests.length) parts.push('interese: ' + target.interests.map(id => categories.find(item => item.id === id)?.label || id).join(', '));
  return parts.length ? parts.join(' · ') : 'Toată comunitatea';
}

/** Alegerea publicului pentru promovarea gratuită, cu estimarea live a numărului de persoane. */
export function PromoteDialog({listing, categories, onClose, onDone}: {listing: Listing; categories: Category[]; onClose: () => void; onDone: (message: string) => void}) {
  const [cities, setCities] = useState('');
  const [country, setCountry] = useState('');
  const [ageMin, setAgeMin] = useState('');
  const [ageMax, setAgeMax] = useState('');
  const [gender, setGender] = useState<'' | 'f' | 'm'>('');
  const [occupations, setOccupations] = useState('');
  const [interests, setInterests] = useState<string[]>(listing.category !== 'altele' ? [listing.category] : []);
  const [days, setDays] = useState<1 | 3 | 7>(3);
  const [lookalike, setLookalike] = useState(false);
  const [estimate, setEstimate] = useState<{label: string; low: boolean; broad: boolean} | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const target: Target = {cities: list(cities), country: country.trim(), age_min: ageMin ? Number(ageMin) : null, age_max: ageMax ? Number(ageMax) : null,
    gender, occupations: list(occupations), interests, lookalike};
  const key = JSON.stringify(target);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api<{label: string; low: boolean; broad: boolean}>('/promotions/estimate', {method: 'POST', body: key})
        .then(result => { if (active) { setEstimate(result); setError(''); } })
        .catch(failure => { if (active) { setEstimate(null); setError(failure.message); } });
    }, 400);
    return () => { active = false; clearTimeout(timer); };
  }, [key]);

  function toggle(id: string) {
    setInterests(current => current.includes(id) ? current.filter(item => item !== id) : current.length < 5 ? [...current, id] : current);
  }

  async function start() {
    setBusy(true); setError('');
    try {
      await api('/market/' + listing.id + '/promote', {method: 'POST', body: JSON.stringify({days, target})});
      onDone(`„${listing.title}” este promovat ${days === 1 ? 'o zi' : days + ' zile'}.`);
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div className="dialog card promote-dialog" role="dialog" aria-modal="true" aria-labelledby="promote-title">
        <div>
          <p className="eyebrow">Promovare gratuită</p>
          <h2 id="promote-title">{listing.title}</h2>
          <p className="muted small">Alege cine să vadă anunțul în Noutăți și în Piață. Lasă câmpurile goale ca să-l vadă toată comunitatea.</p>
        </div>

        <fieldset className="field">
          <legend className="field-label">Unde</legend>
          <div className="field-row">
            <div className="field"><label htmlFor="promo-cities" className="small">Orașe (despărțite prin virgulă)</label><input id="promo-cities" value={cities} onChange={event => setCities(event.target.value)} placeholder="ex. Cluj-Napoca, Turda" maxLength={300} /></div>
            <div className="field"><label htmlFor="promo-country" className="small">Țară</label><input id="promo-country" value={country} onChange={event => setCountry(event.target.value)} placeholder="ex. România" list="countries" maxLength={80} /></div>
          </div>
        </fieldset>

        <fieldset className="field">
          <legend className="field-label">Cine</legend>
          <div className="field-row">
            <div className="field"><label htmlFor="promo-age-min" className="small">Vârsta de la</label><input id="promo-age-min" type="number" min={18} max={99} value={ageMin} onChange={event => setAgeMin(event.target.value)} placeholder="18" /></div>
            <div className="field"><label htmlFor="promo-age-max" className="small">până la</label><input id="promo-age-max" type="number" min={18} max={99} value={ageMax} onChange={event => setAgeMax(event.target.value)} placeholder="99" /></div>
          </div>
          <div className="choice-group" role="radiogroup" aria-label="Sex">
            {([['', 'Toți'], ['f', 'Femei'], ['m', 'Bărbați']] as const).map(([value, label]) => (
              <label key={value} className="choice"><input type="radio" name="promo-gender" checked={gender === value} onChange={() => setGender(value)} /><span>{label}</span></label>
            ))}
          </div>
          <div className="field"><label htmlFor="promo-jobs" className="small">Ocupații (despărțite prin virgulă)</label><input id="promo-jobs" value={occupations} onChange={event => setOccupations(event.target.value)} placeholder="ex. profesor, student" maxLength={300} /></div>
        </fieldset>

        <fieldset className="field">
          <legend className="field-label">Interese <span className="muted small">(până la 5)</span></legend>
          <div className="chip-row">
            {categories.map(item => (
              <button type="button" key={item.id} className={'chip-button' + (interests.includes(item.id) ? ' is-active' : '')} aria-pressed={interests.includes(item.id)} onClick={() => toggle(item.id)}>{item.label}</button>
            ))}
          </div>
        </fieldset>

        <label className="switch-row">
          <span>
            <strong>Oameni asemănători cu fanii mei</strong>
            <span className="muted small">Platforma caută persoane cu gusturi ca ale celor care ți-au cumpărat, ți-au dat clic la anunțuri sau ți-au apreciat postările.</span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={lookalike} onChange={event => setLookalike(event.target.checked)} />
        </label>

        <fieldset className="field">
          <legend className="field-label">Cât timp</legend>
          <div className="choice-group">
            {([1, 3, 7] as const).map(value => (
              <label key={value} className="choice"><input type="radio" name="promo-days" checked={days === value} onChange={() => setDays(value)} /><span>{value === 1 ? '1 zi' : value + ' zile'}</span></label>
            ))}
          </div>
        </fieldset>

        <div className="audience" aria-live="polite">
          <Icon name="users" size={20} />
          <span>{estimate ? <>Public estimat: <strong>{estimate.label}</strong>{estimate.low && !estimate.broad ? ' — lărgește criteriile ca să ajungi la mai mulți oameni.' : ''}</> : 'Se calculează publicul…'}</span>
        </div>
        <p className="muted small">Persoanele sub 18 ani și cei care au oprit reclamele personalizate văd doar promovările pentru toată comunitatea. Tu vei vedea doar cifre: afișări și clicuri.</p>
        <ErrorNotice message={error} />
        <div className="dialog-actions">
          <button className="button button-secondary" disabled={busy} onClick={onClose}>Renunță</button>
          <button className="button button-primary" disabled={busy || !estimate} onClick={start}><Icon name="live" size={18} /> {busy ? 'Se pornește…' : 'Promovează gratuit'}</button>
        </div>
      </div>
    </div>
  );
}

/** Promovările mele, cu afișări și clicuri. */
export function PromotionStats({categories, refreshKey, onChange}: {categories: Category[]; refreshKey: number; onChange: (message: string) => void}) {
  const [items, setItems] = useState<PromotionStat[]>([]);
  const [error, setError] = useState('');
  const load = () => api<PromotionStat[]>('/promotions').then(setItems).catch(failure => setError(failure.message));
  useEffect(() => { void load(); }, [refreshKey]);

  async function stop(item: PromotionStat) {
    if (!confirm(`Oprești promovarea pentru „${item.title}”?`)) return;
    try { await api('/promotions/' + item.id + '/stop', {method: 'POST'}); onChange('Promovarea a fost oprită.'); void load(); }
    catch (failure) { setError((failure as Error).message); }
  }

  if (!items.length) return null;
  return (
    <section className="card">
      <h2 className="card-title">Promovările mele <span className="count">{items.filter(item => item.active).length} active</span></h2>
      <ErrorNotice message={error} />
      <ul className="list">
        {items.map(item => (
          <li key={item.id} className="promo-stat">
            <div className="person-text">
              <strong>{item.title}</strong>
              <span className="muted small">{describe(item.target, categories)}</span>
              <span className="muted small">{item.active ? 'Activă până pe ' + dayLabel(item.ends_at) : 'Încheiată'}</span>
            </div>
            <div className="promo-numbers">
              <span><strong>{item.impressions}</strong> afișări</span>
              <span><strong>{item.clicks}</strong> clicuri</span>
              <span><strong>{item.impressions ? Math.round(item.clicks / item.impressions * 100) : 0}%</strong> rată</span>
            </div>
            {item.active && <button className="button button-secondary button-small" onClick={() => stop(item)}>Oprește</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function PromoImage({id}: {id: string}) {
  const {url} = useMedia(id);
  return url ? <img src={url} alt="" /> : <span className="media-loading" aria-hidden="true" />;
}

/** Anunț promovat, cu eticheta „Promovat”, „De ce văd asta?” și „Nu mă interesează”. */
export function PromotedCard({item, onOpen, onHide}: {item: Promoted; onOpen: (listing: Listing) => void; onHide: (id: number) => void}) {
  const [why, setWhy] = useState(false);
  const listing = item.listing;
  function open() {
    api('/promotions/' + item.promotion_id + '/click', {method: 'POST'}).catch(() => { /* statistica e opțională */ });
    onOpen(listing);
  }
  return (
    <article className="card promoted">
      <header className="promoted-header">
        <span className="promoted-label">Promovat</span>
        <span className="muted small">{listing.seller.display_name}{listing.seller.city ? ' · ' + listing.seller.city : ''}</span>
        <button type="button" className="text-button small" aria-expanded={why} onClick={() => setWhy(!why)}>De ce văd asta?</button>
      </header>
      {why && (
        <div className="promoted-why small">
          <ul>{item.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
          <span className="muted">Poți opri reclamele personalizate din Profil → Confidențialitate.</span>
        </div>
      )}
      <button type="button" className="promoted-body" onClick={open}>
        <div className="promoted-media">
          {listing.attachment?.mime.startsWith('image/') ? <PromoImage id={listing.attachment.id} /> : <Icon name="store" size={34} />}
        </div>
        <div className="promoted-text">
          <strong>{listing.title}</strong>
          <span className="price">{money(listing.price_bani)}</span>
          <span className="muted small promoted-desc">{listing.description}</span>
        </div>
      </button>
      <footer className="promoted-actions">
        <button className="button button-primary button-small" onClick={open}>Vezi anunțul</button>
        <button className="text-button small" onClick={() => { api('/promotions/' + item.promotion_id + '/hide', {method: 'POST'}).catch(() => {}); onHide(item.promotion_id); }}>Nu mă interesează</button>
      </footer>
    </article>
  );
}
