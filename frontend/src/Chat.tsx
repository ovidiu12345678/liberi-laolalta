import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, getToken, socketUrl, type AttachmentData, type Message, type User } from './api';
import { Icon } from './icons';
import { Attachment, Avatar, dateLabel, EmojiPicker, Empty, ErrorNotice, UploadButton } from './ui';

export default function Chat({user, friends, initialPeer, openPeople}: {user: User; friends: User[]; initialPeer: User | null; openPeople: () => void}) {
  const startPeer = initialPeer && friends.some(friend => friend.id === initialPeer.id) ? initialPeer : null;
  const [peer, setPeer] = useState<User | null>(startPeer || friends[0] || null);
  // Pe telefon se vede fie lista de conversații, fie conversația deschisă.
  const [threadOpen, setThreadOpen] = useState(Boolean(startPeer));
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState<AttachmentData | null>(null);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [more, setMore] = useState(false);
  const socket = useRef<WebSocket | null>(null);
  const peerRef = useRef(peer);
  const end = useRef<HTMLDivElement>(null);
  const draft = useRef<{client_id: string; body: string; media_id: string | null} | null>(null);

  useEffect(() => {
    peerRef.current = peer;
    setMessages([]); setText(''); setFile(null); setError(''); draft.current = null; setPending(false);
    if (!peer) return;
    let active = true;
    api<Message[]>('/chat/' + peer.id + '/messages')
      .then(result => { if (active) { setMessages(result); setMore(result.length === 50); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [peer?.id]);

  useEffect(() => {
    const ws = new WebSocket(socketUrl());
    socket.current = ws;
    setConnected(false);
    let disposed = false;
    ws.onopen = () => ws.send(JSON.stringify({token: getToken()}));
    ws.onmessage = event => {
      const data = JSON.parse(event.data);
      if (data.type === 'ready') setConnected(true);
      if (data.type === 'error') { setError(data.detail); setPending(false); }
      if (data.type === 'message') {
        const message: Message = data.message;
        if (message.sender_id === user.id && message.client_id === draft.current?.client_id) {
          draft.current = null; setPending(false); setText(''); setFile(null);
        }
        if (message.sender_id === peerRef.current?.id || message.recipient_id === peerRef.current?.id) {
          setMessages(previous => previous.some(item => item.id === message.id) ? previous : [...previous, message]);
        }
      }
    };
    ws.onclose = event => {
      if (disposed) return;
      setConnected(false); setPending(false);
      if (event.code === 1008) window.dispatchEvent(new Event('session-expired'));
    };
    ws.onerror = () => { if (!disposed) setError('Conexiunea la chat nu este disponibilă. Poți încerca reconectarea.'); };
    return () => { disposed = true; ws.close(); socket.current = null; };
  }, [user.id, attempt]);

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

  function send(event: FormEvent) {
    event.preventDefault();
    if (!peer || !connected || pending || (!text.trim() && !file)) return;
    setError('');
    if (!draft.current || draft.current.body !== text || draft.current.media_id !== (file?.id || null)) {
      draft.current = {client_id: crypto.randomUUID(), body: text, media_id: file?.id || null};
    }
    socket.current?.send(JSON.stringify({...draft.current, recipient_id: peer.id}));
    setPending(true);
  }

  if (!friends.length) {
    return (
      <div className="card">
        <Empty title="Mesajele sunt între prieteni">Adaugă pe cineva în lista de prieteni ca să începi o conversație.</Empty>
        <div className="center"><button className="button button-primary" onClick={openPeople}>Găsește prieteni</button></div>
      </div>
    );
  }

  return (
    <div className={'chat card' + (threadOpen ? ' is-thread-open' : '')}>
      <aside className="chat-list" aria-label="Conversații">
        <div className="chat-list-header">
          <h1>Mesaje</h1>
          <span className={'status-dot' + (connected ? ' is-online' : '')}>{connected ? 'Conectat' : 'Deconectat'}</span>
        </div>
        <ul>
          {friends.map(person => (
            <li key={person.id}>
              <button className={'conversation' + (peer?.id === person.id ? ' is-active' : '')} onClick={() => { setPeer(person); setThreadOpen(true); }}>
                <Avatar user={person} />
                <span className="person-text"><strong>{person.display_name}</strong><span className="muted small">@{person.username}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="chat-thread" aria-label="Conversație">
        {peer ? (
          <>
            <header className="chat-thread-header">
              <button className="icon-button chat-back" onClick={() => setThreadOpen(false)} aria-label="Înapoi la conversații"><Icon name="back" /></button>
              <Avatar user={peer} />
              <div className="person-text"><strong>{peer.display_name}</strong><span className="muted small">@{peer.username}</span></div>
              {!connected && <button className="button button-secondary button-small" onClick={() => setAttempt(value => value + 1)}>Reconectează</button>}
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
                <button className="icon-button icon-button-primary" disabled={!connected || pending || (!text.trim() && !file)} aria-label="Trimite">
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
