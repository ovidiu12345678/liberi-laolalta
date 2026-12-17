import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type AttachmentData, type Comment, type Post, type User } from './api';
import { Icon } from './icons';
import { loadPromoted, PromotedCard, type Listing, type Promoted } from './Promotions';
import { ReactionButton, ReactionSummary, type ReactionKind } from './Reactions';
import { observePost } from './signals';
import { Attachment, Avatar, dateLabel, EmojiPicker, Empty, ErrorNotice, PageHeader, UploadButton, visibilityIcons, visibilityLabels } from './ui';

type Mode = 'pentru-tine' | 'prieteni' | 'noi' | 'mine';
const modes: {id: Mode; label: string}[] = [
  {id: 'pentru-tine', label: 'Pentru tine'}, {id: 'prieteni', label: 'Prieteni'}, {id: 'noi', label: 'Cele mai noi'}, {id: 'mine', label: 'Ale mele'},
];
const PAGE = 15;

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

function Comments({post, user, openProfile, onCount}: {post: Post; user: User; openProfile: (user: User) => void; onCount: (count: number) => void}) {
  const [items, setItems] = useState<Comment[] | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<Comment[]>('/posts/' + post.id + '/comments').then(setItems).catch(failure => setError(failure.message)); }, [post.id]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true); setError('');
    try {
      const comment = await api<Comment>('/posts/' + post.id + '/comments', {method: 'POST', body: JSON.stringify({body: text})});
      const next = [...(items || []), comment];
      setItems(next); setText(''); onCount(next.length);
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  async function remove(id: number) {
    try {
      await api('/comments/' + id, {method: 'DELETE'});
      const next = (items || []).filter(item => item.id !== id);
      setItems(next); onCount(next.length);
    } catch (failure) { setError((failure as Error).message); }
  }

  return (
    <div className="comments">
      {items === null ? <p className="muted small">Se încarcă…</p> : items.map(item => (
        <div key={item.id} className="comment">
          <button type="button" className="avatar-link" onClick={() => openProfile(item.author)} aria-label={'Profilul lui ' + item.author.display_name}><Avatar user={item.author} size="sm" /></button>
          <div className="comment-bubble">
            <button type="button" className="name-link small" onClick={() => openProfile(item.author)}>{item.author.display_name}</button>
            <p>{item.body}</p>
            <span className="comment-meta">
              <time dateTime={item.created_at}>{dateLabel(item.created_at)}</time>
              {item.can_delete && <button type="button" className="text-button small" onClick={() => remove(item.id)}>Șterge</button>}
            </span>
          </div>
        </div>
      ))}
      <ErrorNotice message={error} />
      <form className="comment-compose" onSubmit={send}>
        <Avatar user={user} size="sm" />
        <label className="sr-only" htmlFor={'comment-' + post.id}>Comentariu</label>
        <input id={'comment-' + post.id} value={text} onChange={event => setText(event.target.value)} maxLength={1000} placeholder="Scrie un comentariu…" autoComplete="off" />
        <button className="icon-button icon-button-primary" disabled={busy || !text.trim()} aria-label="Trimite comentariul"><Icon name="send" size={18} /></button>
      </form>
    </div>
  );
}

/** Rezumatul afișat imediat după reacție (până confirmă serverul): reacția ta apare, cea veche dispare dacă era doar a ta. */
function withReaction(top: string[], previous: string | null, next: string | null, total: number) {
  const others = previous && total <= 1 ? top.filter(kind => kind !== previous) : top;
  return next ? [next, ...others.filter(kind => kind !== next)].slice(0, 3) : others;
}

function PostCard({post, user, act, openProfile, onHide}: {
  post: Post; user: User; act: (run: () => Promise<unknown>) => void; openProfile: (user: User) => void; onHide: (id: number) => void;
}) {
  const own = post.author.id === user.id;
  const [stats, setStats] = useState({likes: post.likes, comments: post.comments, liked: post.liked, saved: post.saved, reaction: post.reaction, top_reactions: post.top_reactions});
  const [showComments, setShowComments] = useState(false);
  const [menu, setMenu] = useState(false);
  const [why, setWhy] = useState(false);
  const card = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenu(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', escape); };
  }, [menu]);
  useEffect(() => { setStats({likes: post.likes, comments: post.comments, liked: post.liked, saved: post.saved, reaction: post.reaction, top_reactions: post.top_reactions}); }, [post]);
  // Timpul pe ecran și vizionarea video, ca semnale pentru „Pentru tine”.
  useEffect(() => (card.current && !own ? observePost(card.current, post.id) : undefined), [post.id, own]);

  async function toggle(kind: 'like' | 'save') {
    const optimistic = kind === 'like'
      ? {...stats, liked: !stats.liked, reaction: stats.liked ? null : 'like', likes: stats.likes + (stats.liked ? -1 : 1), top_reactions: withReaction(stats.top_reactions, stats.reaction, stats.liked ? null : 'like', stats.likes)}
      : {...stats, saved: !stats.saved};
    setStats(optimistic);
    try { setStats(await api<typeof stats>('/posts/' + post.id + '/' + kind, {method: 'POST'})); }
    catch { setStats(stats); }
  }

  async function react(kind: ReactionKind) {
    const removing = stats.reaction === kind;
    setStats({...stats, reaction: removing ? null : kind, liked: !removing, likes: stats.likes + (removing ? -1 : stats.liked ? 0 : 1),
      top_reactions: withReaction(stats.top_reactions, stats.reaction, removing ? null : kind, stats.likes)});
    try { setStats(await api<typeof stats>('/posts/' + post.id + '/react', {method: 'POST', body: JSON.stringify({kind})})); }
    catch { setStats(stats); }
  }

  function notInterested() {
    setMenu(false);
    api('/posts/' + post.id + '/hide', {method: 'POST'}).catch(() => {});
    onHide(post.id);
  }

  return (
    <article ref={card} className="card post">
      <header className="post-header">
        <button type="button" className="avatar-link" onClick={() => openProfile(post.author)} aria-label={'Vezi profilul lui ' + post.author.display_name}>
          <Avatar user={post.author} />
        </button>
        <div className="post-meta">
          <button type="button" className="name-link" onClick={() => openProfile(post.author)}>{post.author.display_name}</button>
          <span className="muted small">@{post.author.username} · <time dateTime={post.created_at}>{dateLabel(post.created_at)}</time></span>
        </div>
        <span className="chip" title={visibilityLabels[post.visibility]}>
          <Icon name={visibilityIcons[post.visibility]} size={16} /><span className="chip-label">{visibilityLabels[post.visibility]}</span>
        </span>
        <div className="post-menu" ref={menuRef}>
          <button type="button" className="icon-button" aria-label="Mai multe opțiuni" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="more" /></button>
          {menu && (
            <div className="menu-popover" role="menu">
              {post.reasons.length > 0 && <button role="menuitem" onClick={() => { setWhy(true); setMenu(false); }}><Icon name="sparkle" size={18} /> De ce văd asta?</button>}
              {!own && <button role="menuitem" onClick={notInterested}><Icon name="eyeOff" size={18} /> Nu mă interesează</button>}
              {!own && (
                <button role="menuitem" onClick={() => {
                  setMenu(false);
                  const reason = prompt('De ce raportezi postarea? (cel puțin 5 caractere)');
                  if (reason) act(() => api('/posts/' + post.id + '/report', {method: 'POST', body: JSON.stringify({reason})}));
                }}><Icon name="flag" size={18} /> Raportează</button>
              )}
              {own && <button role="menuitem" className="danger" onClick={() => { setMenu(false); if (confirm('Ștergi această postare?')) act(() => api('/posts/' + post.id, {method: 'DELETE'})); }}><Icon name="trash" size={18} /> Șterge</button>}
            </div>
          )}
        </div>
      </header>
      {why && (
        <div className="post-why small" role="note">
          <strong>De ce vezi această postare</strong>
          <ul>{post.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
          <span className="muted">Fluxul „Pentru tine” învață din ce apreciezi, comentezi, salvezi și cât timp te uiți. „Cele mai noi” arată totul în ordine, fără personalizare.</span>
          <button type="button" className="text-button small" onClick={() => setWhy(false)}>Închide</button>
        </div>
      )}
      {post.moderation_status !== 'visible' && (
        <p className="notice notice-warning small">
          {post.moderation_status === 'pending' ? 'În așteptarea moderării' : 'Ascunsă de moderatori'} · o vezi doar tu
        </p>
      )}
      <p className="post-body">{post.body}</p>
      {post.media_id && <div className="post-media"><Attachment id={post.media_id} data={post.attachment} imageOnly={!post.attachment} /></div>}
      {(stats.likes > 0 || stats.comments > 0) && (
        <div className="post-counts small muted">
          {stats.likes > 0 ? <ReactionSummary top={stats.top_reactions.length ? stats.top_reactions : stats.reaction ? [stats.reaction] : []} total={stats.likes} /> : <span />}
          {stats.comments > 0 && <button type="button" className="text-button small" onClick={() => setShowComments(true)}>{stats.comments} {stats.comments === 1 ? 'comentariu' : 'comentarii'}</button>}
        </div>
      )}
      <footer className="post-actions post-engage">
        <ReactionButton current={stats.reaction} onToggle={() => toggle('like')} onPick={react} />
        <button type="button" className="engage-button" aria-expanded={showComments} onClick={() => setShowComments(!showComments)}>
          <Icon name="comment" size={20} /> Comentează
        </button>
        <button type="button" className={'engage-button' + (stats.saved ? ' is-saved' : '')} aria-pressed={stats.saved} onClick={() => toggle('save')}>
          <Icon name="bookmark" size={20} /> {stats.saved ? 'Salvată' : 'Salvează'}
        </button>
      </footer>
      {own && (
        <div className="post-owner">
          <VisibilitySelect label={'Vizibilitatea postării ' + post.id} value={post.visibility}
            onChange={value => act(() => api('/posts/' + post.id, {method: 'PATCH', body: JSON.stringify({visibility: value})}))} />
        </div>
      )}
      {showComments && <Comments post={post} user={user} openProfile={openProfile} onCount={count => setStats(value => ({...value, comments: count}))} />}
    </article>
  );
}

export default function Feed({user, openProfile, openListing}: {user: User; openProfile: (user: User) => void; openListing: (listing: Listing) => void}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [promoted, setPromoted] = useState<Promoted[]>([]);
  const [mode, setMode] = useState<Mode>('pentru-tine');
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<Post['visibility']>('friends');
  const [file, setFile] = useState<AttachmentData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  // Anunțurile promovate potrivite pentru tine, printre postări (după a 3-a și a 8-a).
  useEffect(() => { loadPromoted('feed').then(setPromoted).catch(() => {}); }, []);

  async function load(append = false) {
    setError(''); setLoading(true);
    try {
      if (mode === 'mine') {
        const before = append && posts.length ? '&before_id=' + posts.at(-1)!.id : '';
        const result = await api<Post[]>('/posts?limit=' + PAGE + '&mine=true' + before);
        setPosts(previous => append ? [...previous, ...result] : result);
        setMore(result.length === PAGE);
      } else {
        // Serverul primește ce ai văzut deja, ca pagina următoare să aducă doar postări noi pentru tine.
        const exclude = append ? posts.map(item => item.id) : [];
        const result = await api<{posts: Post[]; more: boolean}>('/feed', {method: 'POST', body: JSON.stringify({mode, exclude, limit: PAGE})});
        setPosts(previous => append ? [...previous, ...result.posts] : result.posts);
        setMore(result.more);
      }
    } catch (failure) { setError((failure as Error).message); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [mode]);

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

  const hidePost = (id: number) => setPosts(list => list.filter(item => item.id !== id));
  const hideAd = (id: number) => setPromoted(list => list.filter(entry => entry.promotion_id !== id));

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
            <button type="button" className="icon-button" onClick={() => setFile(null)} aria-label="Renunță la atașament"><Icon name="x" /></button>
          </div>
        )}
        <div className="composer-toolbar">
          <div className="toolbar-group">
            <EmojiPicker onPick={emoji => setBody(value => value + emoji)} />
            <UploadButton visual disabled={busy} onUploaded={setFile} onError={setError} />
            <VisibilitySelect label="Cine vede postarea" value={visibility} onChange={setVisibility} />
          </div>
          <button className="button button-primary" disabled={busy || !body.trim()}>{busy ? 'Se publică…' : 'Publică'}</button>
        </div>
        <small className="muted">{visibilityHints[visibility]}</small>
      </form>

      <ErrorNotice message={error} />

      <div className="segmented segmented-inline feed-modes" role="tablist" aria-label="Ce postări vezi">
        {modes.map(item => <button key={item.id} role="tab" aria-selected={mode === item.id} onClick={() => setMode(item.id)}>{item.label}</button>)}
      </div>

      <div className="stack">
        {loading && !posts.length && <p className="muted center" role="status">Se încarcă postările…</p>}
        {!loading && !posts.length && (
          <Empty title={mode === 'prieteni' ? 'Prietenii tăi n-au postat încă' : 'Prima poveste poate fi a ta'}>Scrie o postare sau adaugă prieteni ca să vezi noutăți.</Empty>
        )}
        {posts.map((post, index) => {
          const ad = mode !== 'mine' ? (index === 2 ? promoted[0] : index === 7 ? promoted[1] : undefined) : undefined;
          return (
            <Fragment key={post.id}>
              <PostCard post={post} user={user} act={act} openProfile={openProfile} onHide={hidePost} />
              {ad && <PromotedCard item={ad} onOpen={openListing} onHide={hideAd} />}
            </Fragment>
          );
        })}
        {mode !== 'mine' && posts.length > 0 && posts.length < 3 && promoted[0] && <PromotedCard item={promoted[0]} onOpen={openListing} onHide={hideAd} />}
        {more && <button className="button button-secondary" onClick={() => load(true)} disabled={loading}>{loading ? 'Se încarcă…' : 'Mai multe postări'}</button>}
      </div>
    </>
  );
}
