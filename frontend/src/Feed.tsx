import { useEffect, useState, type FormEvent } from 'react';
import { api, type AttachmentData, type Post, type User } from './api';
import { Icon } from './icons';
import { Attachment, Avatar, dateLabel, EmojiPicker, Empty, ErrorNotice, PageHeader, UploadButton, visibilityIcons, visibilityLabels } from './ui';

const visibilityHints: Record<Post['visibility'], string> = {
  public: 'Oricine poate vedea postarea, chiar și fără cont.',
  friends: 'Doar prietenii acceptați vor vedea postarea.',
  private: 'Postarea va fi vizibilă doar pentru tine.',
};

function VisibilitySelect({value, onChange, label}: {value: Post['visibility']; onChange: (value: Post['visibility']) => void; label: string}) {
  return (
    <label className="pill-select">
      <Icon name={visibilityIcons[value]} size={18} />
      <span className="sr-only">{label}</span>
      <select value={value} onChange={event => onChange(event.target.value as Post['visibility'])}>
        {Object.entries(visibilityLabels).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  );
}

function PostCard({post, user, act}: {post: Post; user: User; act: (run: () => Promise<unknown>) => void}) {
  const own = post.author.id === user.id;
  return (
    <article className="card post">
      <header className="post-header">
        <Avatar user={post.author} />
        <div className="post-meta">
          <strong>{post.author.display_name}</strong>
          <span className="muted small">@{post.author.username} · <time dateTime={post.created_at}>{dateLabel(post.created_at)}</time></span>
        </div>
        <span className="chip" title={visibilityLabels[post.visibility]}>
          <Icon name={visibilityIcons[post.visibility]} size={16} /><span className="chip-label">{visibilityLabels[post.visibility]}</span>
        </span>
      </header>
      {post.moderation_status !== 'visible' && (
        <p className="notice notice-warning small">
          {post.moderation_status === 'pending' ? 'În așteptarea moderării' : 'Ascunsă de moderatori'} · o vezi doar tu
        </p>
      )}
      <p className="post-body">{post.body}</p>
      {post.media_id && <div className="post-media"><Attachment id={post.media_id} imageOnly /></div>}
      <footer className="post-actions">
        {own ? (
          <>
            <VisibilitySelect label={'Vizibilitatea postării ' + post.id} value={post.visibility}
              onChange={value => act(() => api('/posts/' + post.id, {method: 'PATCH', body: JSON.stringify({visibility: value})}))} />
            <button className="text-button danger" onClick={() => { if (confirm('Ștergi această postare?')) act(() => api('/posts/' + post.id, {method: 'DELETE'})); }}>
              <Icon name="trash" size={18} /> Șterge
            </button>
          </>
        ) : (
          <button className="text-button" onClick={() => {
            const reason = prompt('De ce raportezi postarea? (cel puțin 5 caractere)');
            if (reason) act(() => api('/posts/' + post.id + '/report', {method: 'POST', body: JSON.stringify({reason})}));
          }}>
            <Icon name="flag" size={18} /> Raportează
          </button>
        )}
      </footer>
    </article>
  );
}

export default function Feed({user}: {user: User}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<Post['visibility']>('friends');
  const [file, setFile] = useState<AttachmentData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mine, setMine] = useState(false);
  const [more, setMore] = useState(false);

  async function load(append = false) {
    setError(''); setLoading(true);
    try {
      const before = append && posts.length ? '&before_id=' + posts.at(-1)!.id : '';
      const result = await api<Post[]>('/posts?limit=20&mine=' + mine + before);
      setPosts(previous => append ? [...previous, ...result] : result);
      setMore(result.length === 20);
    } catch (failure) { setError((failure as Error).message); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [mine]);

  async function publish(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api<Post>('/posts', {method: 'POST', body: JSON.stringify({body, visibility, media_id: file?.id || null})});
      setPosts(previous => [result, ...previous]); setBody(''); setFile(null);
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  function act(run: () => Promise<unknown>) {
    setError('');
    run().then(() => load()).catch(failure => setError((failure as Error).message));
  }

  return (
    <>
      <PageHeader eyebrow="Oamenii fac comunitatea" title="Noutăți">
        <button className="icon-button" onClick={() => load()} aria-label="Actualizează noutățile" title="Actualizează"><Icon name="refresh" /></button>
      </PageHeader>

      <form className="card composer" onSubmit={publish}>
        <div className="composer-main">
          <Avatar user={user} />
          <label className="sr-only" htmlFor="post-body">Textul postării</label>
          <textarea id="post-body" placeholder={`Ce vrei să împărtășești, ${user.display_name.split(' ')[0]}?`} value={body}
            onChange={event => setBody(event.target.value)} maxLength={3000} rows={3} required />
        </div>
        {file && (
          <div className="composer-preview">
            <Attachment id={file.id} data={file} />
            <button type="button" className="icon-button" onClick={() => setFile(null)} aria-label="Renunță la fotografie"><Icon name="x" /></button>
          </div>
        )}
        <div className="composer-toolbar">
          <div className="toolbar-group">
            <EmojiPicker onPick={emoji => setBody(value => value + emoji)} />
            <UploadButton imagesOnly disabled={busy} onUploaded={setFile} onError={setError} />
            <VisibilitySelect label="Cine vede postarea" value={visibility} onChange={setVisibility} />
          </div>
          <button className="button button-primary" disabled={busy || !body.trim()}>{busy ? 'Se publică…' : 'Publică'}</button>
        </div>
        <small className="muted">{visibilityHints[visibility]}</small>
      </form>

      <ErrorNotice message={error} />

      <div className="segmented segmented-inline" role="tablist" aria-label="Filtru postări">
        <button role="tab" aria-selected={!mine} onClick={() => setMine(false)}>Comunitate</button>
        <button role="tab" aria-selected={mine} onClick={() => setMine(true)}>Postările mele</button>
      </div>

      <div className="stack">
        {loading && !posts.length && <p className="muted center" role="status">Se încarcă postările…</p>}
        {!loading && !posts.length && (
          <Empty title="Prima poveste poate fi a ta">Scrie o postare sau adaugă prieteni ca să vezi noutăți.</Empty>
        )}
        {posts.map(post => <PostCard key={post.id} post={post} user={user} act={act} />)}
        {more && <button className="button button-secondary" onClick={() => load(true)} disabled={loading}>Mai multe postări</button>}
      </div>
    </>
  );
}
