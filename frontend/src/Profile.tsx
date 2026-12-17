import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, type Friend, type ProfileDetails, type User } from './api';
import { Icon, type IconName } from './icons';
import { BirthDateInput, birthLabel, CountryOptions } from './profileFields';
import ThemePicker from './ThemePicker';
import { applyTheme, getTheme, themes } from './themes';
import { Avatar, Empty, ErrorNotice, PageHeader, SuccessNotice, UploadButton, useMedia } from './ui';

type Changes = Partial<Omit<ProfileDetails, 'id' | 'username' | 'is_admin' | 'email' | 'contact_visible'>>;
type Section = 'about' | 'details' | 'contact';

const contactAudience: Record<'public' | 'friends' | 'private', string> = {
  public: 'Oricine din comunitate', friends: 'Doar prietenii tăi', private: 'Doar tu',
};

const place = (profile: User) => [profile.city, profile.country].filter(Boolean).join(', ');

/** Coperta, fotografia de profil și numele. Proprietarul le poate schimba direct de aici. */
function ProfileHero({profile, editable = false, busy = false, onChange, onError, children}: {
  profile: User; editable?: boolean; busy?: boolean; onChange?: (changes: Changes) => void; onError?: (message: string) => void; children?: ReactNode;
}) {
  const cover = useMedia(profile.cover_id);
  const location = place(profile);
  return (
    <section className="card profile">
      <div className={'profile-cover' + (cover.url ? ' has-photo' : '')}>
        {cover.url && <img src={cover.url} alt={'Coperta lui ' + profile.display_name} />}
        {editable && onChange && onError && (
          <div className="cover-actions">
            <UploadButton imagesOnly disabled={busy} className="cover-button" icon="camera" text={profile.cover_id ? 'Schimbă coperta' : 'Adaugă copertă'}
              onUploaded={file => onChange({cover_id: file.id})} onError={onError} />
            {profile.cover_id && <button type="button" className="cover-button" disabled={busy} onClick={() => onChange({cover_id: null})}><Icon name="trash" size={18} /><span className="tool-label">Elimină</span></button>}
          </div>
        )}
      </div>
      <div className="profile-identity">
        <div className="avatar-wrap">
          <Avatar user={profile} size="xl" />
          {editable && onChange && onError && (
            <UploadButton imagesOnly disabled={busy} className="avatar-button" icon="camera" text="Schimbă fotografia de profil"
              onUploaded={file => onChange({avatar_id: file.id})} onError={onError} />
          )}
        </div>
        <div className="profile-name">
          <h2>{profile.display_name}</h2>
          <span className="muted">@{profile.username}</span>
          {location && <span className="profile-place small"><Icon name="pin" size={16} /> {location}</span>}
        </div>
        {children && <div className="profile-actions">{children}</div>}
      </div>
      {profile.bio && <p className="profile-bio">{profile.bio}</p>}
    </section>
  );
}

function DetailRow({icon, label, children}: {icon: IconName; label: string; children: ReactNode}) {
  return (
    <li className="detail-row">
      <span className="detail-icon"><Icon name={icon} size={20} /></span>
      <span className="detail-text"><span className="muted small">{label}</span><span>{children}</span></span>
    </li>
  );
}

function AboutRows({profile}: {profile: ProfileDetails}) {
  const location = place(profile);
  return (
    <>
      {profile.education && <DetailRow icon="school" label="Studii">{profile.education}</DetailRow>}
      {profile.occupation && <DetailRow icon="briefcase" label="Ocupație">{profile.occupation}</DetailRow>}
      {location && <DetailRow icon="pin" label="Locuiește în">{location}</DetailRow>}
      {profile.birth_date && <DetailRow icon="cake" label="Data nașterii">{birthLabel(profile.birth_date)}</DetailRow>}
    </>
  );
}

function ContactRows({profile}: {profile: ProfileDetails}) {
  const safeSite = /^https?:\/\//i.test(profile.website) ? profile.website : '';
  return (
    <>
      {profile.phone && <DetailRow icon="phone" label="Telefon"><a href={'tel:' + profile.phone.replace(/[^\d+]/g, '')}>{profile.phone}</a></DetailRow>}
      {profile.contact_email && <DetailRow icon="mail" label="E-mail"><a href={'mailto:' + profile.contact_email}>{profile.contact_email}</a></DetailRow>}
      {safeSite && <DetailRow icon="link" label="Site"><a href={safeSite} target="_blank" rel="noopener noreferrer nofollow">{safeSite.replace(/^https?:\/\//i, '')}</a></DetailRow>}
    </>
  );
}

function SectionCard({title, editing, onEdit, children}: {title: string; editing: boolean; onEdit?: () => void; children: ReactNode}) {
  return (
    <section className="card profile-section">
      <div className="profile-section-header">
        <h2 className="card-title">{title}</h2>
        {onEdit && !editing && <button type="button" className="button button-secondary button-small" onClick={onEdit}><Icon name="edit" size={18} /> Editează</button>}
      </div>
      {children}
    </section>
  );
}

function FormButtons({busy, onCancel}: {busy: boolean; onCancel: () => void}) {
  return (
    <div className="form-actions">
      <button className="button button-primary" disabled={busy}>{busy ? 'Se salvează…' : 'Salvează'}</button>
      <button type="button" className="button button-secondary" disabled={busy} onClick={onCancel}>Renunță</button>
    </div>
  );
}

type Interest = {category: string; label: string; level: number};

/** Confidențialitate: reclamele personalizate și ce crede platforma că te interesează. */
function Privacy({user, onSave}: {user: ProfileDetails; onSave: (user: ProfileDetails) => void}) {
  const [interests, setInterests] = useState<Interest[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api<Interest[]>('/me/interests').then(setInterests).catch(failure => setError(failure.message));
  useEffect(() => { void load(); }, []);
  const enabled = user.personalized_ads !== false;

  async function toggle() {
    setBusy(true); setError(''); setNotice('');
    try {
      onSave(await api<ProfileDetails>('/me', {method: 'PATCH', body: JSON.stringify({personalized_ads: !enabled})}));
      setNotice(enabled ? 'Reclamele personalizate sunt oprite. Vei vedea doar promovări pentru toată comunitatea.' : 'Reclamele personalizate sunt pornite.');
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  async function reset() {
    if (!confirm('Ștergi tot ce a aflat platforma despre interesele tale?')) return;
    try { await api('/me/interests', {method: 'DELETE'}); setInterests([]); setNotice('Istoricul intereselor a fost șters.'); }
    catch (failure) { setError((failure as Error).message); }
  }

  return (
    <section className="card profile-section" aria-labelledby="privacy-title">
      <h2 className="card-title" id="privacy-title">Confidențialitate</h2>
      <label className="switch-row">
        <span>
          <strong>Promovări potrivite pentru mine</strong>
          <span className="muted small">Platforma alege anunțurile promovate după orașul, vârsta și interesele tale. Datele nu se vând și nu se arată nimănui; vânzătorii văd doar cifre.</span>
        </span>
        <input type="checkbox" role="switch" className="switch" checked={enabled} disabled={busy} onChange={toggle} />
      </label>
      <div>
        <h3 className="small-heading">Ce crede platforma că te interesează</h3>
        {interests === null ? <p className="muted small">Se încarcă…</p> : !interests.length ? (
          <p className="muted small">Nimic încă. Interesele se formează din anunțurile pe care le deschizi, categoriile pe care le cauți și ce cumperi.</p>
        ) : (
          <ul className="interest-list">
            {interests.map(item => (
              <li key={item.category}>
                <span>{item.label}</span>
                <span className="interest-bar" aria-label={`${item.level}%`}><span style={{width: item.level + '%'}} /></span>
              </li>
            ))}
          </ul>
        )}
        {interests && interests.length > 0 && <button type="button" className="text-button danger small" onClick={reset}>Șterge istoricul intereselor</button>}
      </div>
      <ErrorNotice message={error} />
      <SuccessNotice message={notice} />
    </section>
  );
}

export function Profile({user, onSave}: {user: ProfileDetails; onSave: (user: ProfileDetails) => void}) {
  const [editing, setEditing] = useState<Section | null>(null);
  const [birth, setBirth] = useState(user.birth_date || '');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [themeNotice, setThemeNotice] = useState('');
  const [themeError, setThemeError] = useState('');
  const [themeBusy, setThemeBusy] = useState(false);

  async function update(changes: Changes, success: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      onSave(await api<ProfileDetails>('/me', {method: 'PATCH', body: JSON.stringify(changes)}));
      setNotice(success); setEditing(null);
      return true;
    } catch (failure) { setError((failure as Error).message); return false; } finally { setBusy(false); }
  }

  function edit(section: Section) { setEditing(section); setError(''); setNotice(''); setBirth(user.birth_date || ''); }

  function submit(section: Section) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
      if (section === 'details') void update({...data, birth_date: birth || null}, 'Detaliile au fost salvate.');
      else void update(data, section === 'about' ? 'Profilul a fost salvat.' : 'Datele de contact au fost salvate.');
    };
  }

  // Tema se aplică și se salvează imediat, ca să vezi pe loc cum arată platforma.
  async function chooseTheme(id: string) {
    if (id === user.theme || themeBusy) return;
    setThemeError(''); setThemeNotice(''); setThemeBusy(true);
    applyTheme(id);
    try {
      onSave(await api<ProfileDetails>('/me', {method: 'PATCH', body: JSON.stringify({theme: id})}));
      setThemeNotice(`Tema „${getTheme(id).name}” a fost salvată.`);
    } catch (failure) {
      applyTheme(user.theme);
      setThemeError((failure as Error).message);
    } finally { setThemeBusy(false); }
  }

  const hasAbout = Boolean(user.education || user.occupation || user.city || user.country || user.birth_date);
  const hasContact = Boolean(user.phone || user.contact_email || user.website);
  const audience = user.contact_visibility || 'friends';

  return (
    <>
      <PageHeader eyebrow="Fii tu însuți" title="Profilul meu" />
      <ProfileHero profile={user} editable busy={busy} onError={setError}
        onChange={changes => void update(changes, changes.cover_id !== undefined ? 'Coperta a fost actualizată.' : 'Fotografia de profil a fost actualizată.')} />
      <ErrorNotice message={error} />
      <SuccessNotice message={notice} />

      <SectionCard title="Despre mine" editing={editing === 'about'} onEdit={() => edit('about')}>
        {editing === 'about' ? (
          <form className="form" onSubmit={submit('about')}>
            <div className="field">
              <label htmlFor="profile-name">Nume afișat</label>
              <input id="profile-name" name="display_name" defaultValue={user.display_name} minLength={2} maxLength={60} required />
            </div>
            <div className="field">
              <label htmlFor="profile-bio">Câteva cuvinte despre tine</label>
              <textarea id="profile-bio" name="bio" defaultValue={user.bio} maxLength={500} rows={4} placeholder="Ce îți place, ce te definește, ce cauți aici…" />
            </div>
            {user.avatar_id && (
              <button type="button" className="text-button danger" disabled={busy} onClick={() => void update({avatar_id: null}, 'Fotografia de profil a fost eliminată.')}>
                Elimină fotografia de profil
              </button>
            )}
            <FormButtons busy={busy} onCancel={() => setEditing(null)} />
          </form>
        ) : user.bio ? <p className="profile-text">{user.bio}</p> : <p className="muted">Spune-le celorlalți câteva cuvinte despre tine.</p>}
      </SectionCard>

      <SectionCard title="Detalii" editing={editing === 'details'} onEdit={() => edit('details')}>
        {editing === 'details' ? (
          <form className="form" onSubmit={submit('details')}>
            <div className="field">
              <label htmlFor="profile-education">Studii</label>
              <input id="profile-education" name="education" defaultValue={user.education} maxLength={300} placeholder="ex. Universitatea din București, Litere" />
              <small className="field-hint">Școala, liceul sau facultatea pe care ai terminat-o.</small>
            </div>
            <div className="field">
              <label htmlFor="profile-occupation">Ocupație</label>
              <input id="profile-occupation" name="occupation" defaultValue={user.occupation} maxLength={120} placeholder="ex. Profesoară, Brutar, Student" />
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="profile-city">Oraș</label>
                <input id="profile-city" name="city" defaultValue={user.city} maxLength={80} autoComplete="address-level2" placeholder="ex. Sibiu" />
              </div>
              <div className="field">
                <label htmlFor="profile-country">Țară</label>
                <input id="profile-country" name="country" defaultValue={user.country} maxLength={80} list="countries" autoComplete="country-name" placeholder="ex. România" />
                <CountryOptions />
              </div>
            </div>
            <div className="field">
              <span className="field-label" id="profile-birth-label">Data nașterii</span>
              <BirthDateInput id="profile-birth" value={birth} onChange={setBirth} />
              <small className="field-hint">O vede: {contactAudience[audience].toLowerCase()} (se schimbă la Date de contact).</small>
            </div>
            <div className="field">
              <label htmlFor="profile-gender">Sex <span className="muted small">(opțional, nu apare pe profil)</span></label>
              <select id="profile-gender" name="gender" defaultValue={user.gender || ''}>
                <option value="">Prefer să nu spun</option>
                <option value="f">Femeie</option>
                <option value="m">Bărbat</option>
              </select>
            </div>
            <FormButtons busy={busy} onCancel={() => setEditing(null)} />
          </form>
        ) : hasAbout ? <ul className="details"><AboutRows profile={user} /></ul>
          : <p className="muted">Adaugă unde ai studiat, cu ce te ocupi și de unde ești.</p>}
      </SectionCard>

      <SectionCard title="Date de contact" editing={editing === 'contact'} onEdit={() => edit('contact')}>
        {editing === 'contact' ? (
          <form className="form" onSubmit={submit('contact')}>
            <div className="field">
              <label htmlFor="profile-phone">Telefon</label>
              <input id="profile-phone" name="phone" type="tel" inputMode="tel" defaultValue={user.phone} maxLength={30} autoComplete="tel" placeholder="ex. +40 712 345 678" />
            </div>
            <div className="field">
              <label htmlFor="profile-contact-email">E-mail de contact</label>
              <input id="profile-contact-email" name="contact_email" type="email" defaultValue={user.contact_email} maxLength={254} placeholder="adresa@exemplu.ro" />
              <small className="field-hint">Poate fi diferit de cel cu care ți-ai făcut contul (acela rămâne privat).</small>
            </div>
            <div className="field">
              <label htmlFor="profile-website">Site sau pagină</label>
              <input id="profile-website" name="website" type="text" inputMode="url" defaultValue={user.website} maxLength={200} placeholder="ex. www.exemplu.ro" />
            </div>
            <fieldset className="field">
              <legend className="field-label">Cine vede contactul și data nașterii</legend>
              <div className="choice-group">
                {(['friends', 'public', 'private'] as const).map(key => (
                  <label key={key} className="choice">
                    <input type="radio" name="contact_visibility" value={key} defaultChecked={audience === key} />
                    <span>{contactAudience[key]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <FormButtons busy={busy} onCancel={() => setEditing(null)} />
          </form>
        ) : (
          <>
            {hasContact ? <ul className="details"><ContactRows profile={user} /></ul> : <p className="muted">Adaugă un telefon, un e-mail sau un site, ca prietenii să te poată găsi.</p>}
            <p className="chip"><Icon name={audience === 'public' ? 'globe' : audience === 'friends' ? 'users' : 'lock'} size={16} /> Vizibile pentru: {contactAudience[audience].toLowerCase()}</p>
          </>
        )}
      </SectionCard>

      <Privacy user={user} onSave={onSave} />

      <section className="card" aria-labelledby="theme-title">
        <h2 className="card-title" id="theme-title">Aspectul platformei</h2>
        <p className="muted small">Alege una dintre cele {themes.length} de teme. Se aplică imediat și o vezi pe orice dispozitiv pe care intri în cont.</p>
        <ThemePicker value={user.theme} onChange={chooseTheme} busy={themeBusy} />
        <ErrorNotice message={themeError} />
        <SuccessNotice message={themeNotice} />
      </section>
    </>
  );
}

/** Profilul altei persoane: copertă, detalii și — dacă are voie — datele de contact. */
export function PersonProfile({person, friends, refresh, openChat, onBack}: {
  person: User; friends: Friend[]; refresh: () => Promise<void>; openChat: (user: User) => void; onBack: () => void;
}) {
  const [profile, setProfile] = useState<ProfileDetails | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try { setProfile(await api<ProfileDetails>('/users/' + person.id)); } catch (failure) { setError((failure as Error).message); }
  }
  useEffect(() => { setProfile(null); setError(''); void load(); }, [person.id]);

  async function addFriend() {
    setBusy(true); setError('');
    try { await api('/friends/' + person.id, {method: 'POST'}); await refresh(); await load(); }
    catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  const relation = friends.find(friend => friend.user.id === person.id);
  const shown = profile || {...person, education: '', occupation: '', birth_date: null, phone: '', contact_email: '', website: '', contact_visible: false};
  const hasAbout = Boolean(shown.education || shown.occupation || shown.city || shown.country || shown.birth_date);
  const hasContact = Boolean(shown.phone || shown.contact_email || shown.website);

  return (
    <>
      <div className="page-header">
        <button className="button button-secondary button-small" onClick={onBack}><Icon name="back" size={18} /> Înapoi</button>
      </div>
      <ProfileHero profile={shown}>
        {relation?.status === 'accepted' ? (
          <button className="button button-primary button-small" onClick={() => openChat(person)}><Icon name="chat" size={18} /> Mesaj</button>
        ) : relation ? (
          <span className="chip">{relation.incoming ? 'Ți-a trimis o cerere' : 'Cerere trimisă'}</span>
        ) : (
          <button className="button button-primary button-small" disabled={busy} onClick={addFriend}><Icon name="plus" size={18} /> Adaugă prieten</button>
        )}
      </ProfileHero>
      <ErrorNotice message={error} />
      {!profile && !error && <p className="muted center">Se încarcă profilul…</p>}
      {profile && (
        <>
          <SectionCard title="Detalii" editing={false}>
            {hasAbout ? <ul className="details"><AboutRows profile={profile} /></ul> : <Empty title="Încă nimic aici">{profile.display_name} nu și-a completat detaliile.</Empty>}
          </SectionCard>
          <SectionCard title="Date de contact" editing={false}>
            {!profile.contact_visible ? <p className="muted"><Icon name="lock" size={16} /> {profile.display_name} își arată datele de contact doar anumitor persoane.</p>
              : hasContact ? <ul className="details"><ContactRows profile={profile} /></ul>
              : <p className="muted">Nu a adăugat date de contact.</p>}
          </SectionCard>
        </>
      )}
    </>
  );
}
