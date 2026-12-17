import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type AttachmentData, type Conversation, type Message, type User } from './api';
import { realtime } from './realtime';
import { Icon } from './icons';
import { Attachment, Avatar, dateLabel, EmojiPicker, Empty, ErrorNotice, UploadButton } from './ui';

// crypto.randomUUID există doar pe HTTPS sau localhost; getRandomValues merge și pe http://192.168.x.x (telefon în rețea).
const newClientId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

const timeLabel = (iso: string) => {
  const date = new Date(iso);
  const today = new Date().toDateString() === date.toDateString();
  return new Intl.DateTimeFormat('ro-RO', today ? {timeStyle: 'short'} : {day: 'numeric', month: 'short'}).format(date);
};

export default function Chat({user, initialPeer, openPeople, onUnreadChange, onCall}: {
  user: User; initialPeer: User | null; openPeople: () => void; onUnreadChange: () => void; onCall: (peer: User, media: 'audio' | 'video') => void;
}) {
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [peer, setPeer] = useState<User | null>(initialPeer);
  // Pe telefon se vede fie lista de conversații, fie conversația deschisă.
  const [threadOpen, setThreadOpen] = useState(Boolean(initialPeer));
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState<AttachmentData | null>(null);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(realtime.connected);
  const [pending, setPending] = useState(false);
  const [more, setMore] = useState(false);
  const peerRef = useRef(peer);
  const end = useRef<HTMLDivElement>(null);
  const draft = useRef<{client_id: string; body: string; media_id: string | null} | null>(null);
  const seen = useRef(new Set<number>());
  const threadOpenRef = useRef(threadOpen);
  threadOpenRef.current = threadOpen;
  // Conversația e pe ecran dacă e deschisă (telefon) sau dacă ecranul e destul de lat ca listă + conversație.
  const threadVisible = () => threadOpenRef.current || window.matchMedia('(min-width: 768px)').matches;

  const loadConversations = useCallback(async () => {
    try {
      const list = await api<Conversation[]>('/chat/conversations');
      setConversations(list);
      setPeer(current => current && list.some(item => item.user.id === current.id) ? current : list[0]?.user || null);
    } catch (failure) { setError((failure as Error).message); }
  }, []);
  useEffect(() => { void loadConversations(); }, [loadConversations]);

  const markRead = useCallback((peerId: number) => {
    setConversations(list => list?.map(item => item.user.id === peerId ? {...item, unread: 0} : item) ?? list);
    api('/chat/' + peerId + '/read', {method: 'POST'}).then(onUnreadChange).catch(() => { /* indicator opțional */ });
  }, [onUnreadChange]);

  const accept = useCallback((message: Message) => {
    if (message.sender_id === user.id && message.client_id === draft.current?.client_id) {
      draft.current = null; setPending(false); setText(''); setFile(null);
    }
    if (seen.current.has(message.id)) return;
    seen.current.add(message.id);
    const otherId = message.sender_id === user.id ? message.recipient_id : message.sender_id;
    const open = otherId === peerRef.current?.id;
    const showing = open && threadVisible();
    if (open) setMessages(previous => previous.some(item => item.id === message.id) ? previous : [...previous, message]);
    setConversations(list => {
      if (!list) return list;
      const index = list.findIndex(item => item.user.id === otherId);
      if (index < 0) return list;
      const item = list[index];
      const updated: Conversation = {
        ...item,
        last_message: {id: message.id, body: message.body || '📎 Fișier atașat', created_at: message.created_at, from_me: message.sender_id === user.id},
        unread: message.sender_id !== user.id && !showing ? item.unread + 1 : item.unread,
      };
      return [updated, ...list.slice(0, index), ...list.slice(index + 1)];
    });
    if (showing && message.sender_id !== user.id) markRead(otherId);
  }, [user.id, markRead]);

  useEffect(() => {
    peerRef.current = peer;
    setMessages([]); setText(''); setFile(null); setError(''); draft.current = null; setPending(false);
    if (!peer) return;
    let active = true;
    api<Message[]>('/chat/' + peer.id + '/messages')
      .then(result => { if (active) { result.forEach(item => seen.current.add(item.id)); setMessages(result); setMore(result.length === 50); if (threadVisible()) markRead(peer.id); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [peer?.id, markRead]);

  // Conexiunea în timp real e comună aplicației (o folosesc și apelurile și live-urile).
  useEffect(() => {
    const offStatus = realtime.onStatus(value => { setConnected(value); if (!value) setPending(false); });
    const offEvents = realtime.on(data => {
      // Erorile cu „scope” țin de apeluri sau live-uri, nu de mesaje.
      if (data.type === 'error' && !data.scope) { setError(data.detail); setPending(false); }
      if (data.type === 'message') accept(data.message);
    });
    return () => { offStatus(); offEvents(); };
  }, [accept]);

  // Fără conexiune în timp real, verificăm periodic mesajele noi.
  useEffect(() => {
    if (connected) return;
    const timer = setInterval(() => {
      void loadConversations();
      const current = peerRef.current;
      if (current) api<Message[]>('/chat/' + current.id + '/messages').then(list => list.forEach(accept)).catch(() => {});
    }, 8000);
    return () => clearInterval(timer);
  }, [connected, loadConversations, accept]);

  useEffect(() => { end.current?.scrollIntoView({block: 'nearest'}); }, [messages.length, threadOpen]);

  useEffect(() => {
    if (!pending) return;
    const timeout = setTimeout(() => { setPending(false); setError('Confirmarea întârzie. Reîncarcă istoricul înainte de a retrimite.'); }, 15000);
    return () => clearTimeout(timeout);
  }, [pending]);

  async function older() {
    if (!peer || !messages.length) return;
    try {
      const result = await api<Message[]>('/chat/' + peer.id + '/messages?before_id=' + messages[0].id);
      setMessages(previous => [...result, ...previous]); setMore(result.length === 50);
    } catch (failure) { setError((failure as Error).message); }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!peer || pending || (!text.trim() && !file)) return;
    setError('');
    if (!draft.current || draft.current.body !== text || draft.current.media_id !== (file?.id || null)) {
      draft.current = {client_id: newClientId(), body: text, media_id: file?.id || null};
    }
    setPending(true);
    if (realtime.send({...draft.current, recipient_id: peer.id})) return;
    // Rezervă: trimitere prin HTTP când conexiunea în timp real nu e disponibilă.
    try { accept(await api<Message>('/chat/' + peer.id + '/messages', {method: 'POST', body: JSON.stringify(draft.current)})); }
    catch (failure) { setError((failure as Error).message); setPending(false); }
  }

  if (conversations === null) return <p className="muted center">Se încarcă conversațiile…</p>;
  if (!conversations.length) {
    return (
      <div className="card">
        <Empty title="Mesajele sunt între prieteni">Adaugă pe cineva în lista de prieteni ca să începi o conversație.</Empty>
        <div className="center"><button className="button button-primary" onClick={openPeople}>Găsește prieteni</button></div>
        <ErrorNotice message={error} />
      </div>
    );
  }

  return (
    <div className={'chat card' + (threadOpen ? ' is-thread-open' : '')}>
      <aside className="chat-list" aria-label="Conversații">
        <div className="chat-list-header">
          <h1>Mesaje</h1>
          <span className={'status-dot' + (connected ? ' is-online' : '')} title={connected ? 'Mesajele apar instantaneu' : 'Mesajele se verifică la câteva secunde'}>
            {connected ? 'În timp real' : 'Reconectare…'}
          </span>
        </div>
        <ul>
          {conversations.map(item => (
            <li key={item.user.id}>
              <button className={'conversation' + (peer?.id === item.user.id ? ' is-active' : '') + (item.unread ? ' has-unread' : '')}
                onClick={() => { threadOpenRef.current = true; setPeer(item.user); setThreadOpen(true); if (item.unread && peer?.id === item.user.id) markRead(item.user.id); }}>
                <Avatar user={item.user} />
                <span className="conversation-text">
                  <span className="conversation-top">
                    <strong>{item.user.display_name}</strong>
                    {item.last_message && <time className="muted small" dateTime={item.last_message.created_at}>{timeLabel(item.last_message.created_at)}</time>}
                  </span>
                  <span className="conversation-preview">
                    {item.last_message ? (item.last_message.from_me ? 'Tu: ' : '') + item.last_message.body : 'Spune un bun venit 👋'}
                  </span>
                </span>
                {item.unread > 0 && <span className="unread-count" aria-label={`${item.unread} mesaje necitite`}>{item.unread > 99 ? '99+' : item.unread}</span>}
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="chat-thread" aria-label="Conversație">
        {peer ? (
          <>
            <header className="chat-thread-header">
              <button className="icon-button chat-back" onClick={() => { setThreadOpen(false); void loadConversations(); }} aria-label="Înapoi la conversații"><Icon name="back" /></button>
              <Avatar user={peer} />
              <div className="person-text"><strong>{peer.display_name}</strong><span className="muted small">@{peer.username}</span></div>
              {!connected && <button className="button button-secondary button-small" onClick={() => realtime.reconnect()}>Reconectează</button>}
              <button className="icon-button" onClick={() => onCall(peer, 'audio')} aria-label={'Apel audio cu ' + peer.display_name} title="Apel audio"><Icon name="phone" /></button>
              <button className="icon-button" onClick={() => onCall(peer, 'video')} aria-label={'Apel video cu ' + peer.display_name} title="Apel video"><Icon name="video" /></button>
            </header>
            <ErrorNotice message={error} />
            <div className="messages" aria-live="polite">
              {more && <button className="text-button center" onClick={older}>Mesaje mai vechi</button>}
              {!messages.length && <Empty title="Spune un bun venit">Primul mesaj deschide conversația.</Empty>}
              {messages.map(message => (
                <div key={message.id} className={'bubble ' + (message.sender_id === user.id ? 'is-sent' : 'is-received')}>
                  {message.body && <p>{message.body}</p>}
                  {message.attachment && <Attachment id={message.attachment.id} data={message.attachment} />}
                  <time dateTime={message.created_at}>{dateLabel(message.created_at)}</time>
                </div>
              ))}
              <div ref={end} />
            </div>
            <form className="chat-compose" onSubmit={send}>
              {file && (
                <div className="composer-preview">
                  <span className="file-chip"><Icon name="clip" size={18} /> {file.name}</span>
                  <button type="button" className="icon-button" disabled={pending} onClick={() => setFile(null)} aria-label="Elimină fișierul"><Icon name="x" /></button>
                </div>
              )}
              <div className="chat-compose-row">
                <EmojiPicker onPick={emoji => setText(value => value + emoji)} />
                <UploadButton disabled={pending} onUploaded={setFile} onError={setError} />
                <label className="sr-only" htmlFor="chat-message">Mesaj</label>
                <textarea id="chat-message" value={text} placeholder="Scrie un mesaj…" maxLength={3000} rows={1} disabled={pending}
                  onChange={event => setText(event.target.value)}
                  onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
                <button className="icon-button icon-button-primary" disabled={pending || (!text.trim() && !file)} aria-label="Trimite">
                  <Icon name="send" />
                </button>
              </div>
            </form>
          </>
        ) : <Empty title="Alege o conversație" />}
      </section>
    </div>
  );
}
