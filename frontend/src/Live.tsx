import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type LiveStream, type User } from './api';
import { Icon } from './icons';
import { mediaError, mediaSupported, realtime, rtcConfig, type RealtimeEvent } from './realtime';
import LudoPanel, { type LudoState } from './Ludo';
import BoomPanel, { type BoomState } from './Boom';
import { Avatar, Empty, ErrorNotice, PageHeader } from './ui';

type Comment = {id: string; user: {id: number; name: string}; body: string};
type Score = {id: number; name: string; points: number};
type Game =
  | {kind: 'riddle'; question: string; status: 'open' | 'solved' | 'revealed'; answer?: string; winner?: {id: number; name: string}}
  | {kind: 'poll'; question: string; options: string[]; counts: number[]; status: 'open' | 'closed'}
  | {kind: 'wheel'; names: string[]; winner: {id: number; name: string}; spin: string};
type Floating = {id: number; emoji: string; left: number};
type Join = {id: number; user: User};

const REACTIONS = ['❤️', '👏', '😂', '🔥', '🌸', '🎻', '🇷🇴', '😮'];
const loadIce = () => api<RTCConfiguration>('/rtc/config');

/** Comentarii, reacții, joc și clasament: tot ce ține de camera live, comun gazdei și spectatorilor. */
function useLiveRoom(liveId: number | null) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [game, setGame] = useState<Game | null>(null);
  const [scores, setScores] = useState<Score[]>([]);
  const [viewers, setViewers] = useState(0);
  const [floating, setFloating] = useState<Floating[]>([]);
  const [ludo, setLudo] = useState<LudoState | null>(null);
  const [boom, setBoom] = useState<BoomState | null>(null);
  const [guests, setGuests] = useState<User[]>([]);
  const [requests, setRequests] = useState<User[]>([]);
  const [joins, setJoins] = useState<Join[]>([]);
  const [error, setError] = useState('');
  const counter = useRef(0);

  useEffect(() => {
    setComments([]); setGame(null); setScores([]); setViewers(0); setError(''); setLudo(null); setBoom(null); setGuests([]); setRequests([]); setJoins([]);
    if (!liveId) return;
    return realtime.on(event => {
      if (event.type === 'error' && String(event.scope || '').startsWith('live-')) setError(event.detail);
      if (event.live_id !== liveId && event.live?.id !== liveId) return;
      if (event.type === 'live-state') { setComments(event.comments); setGame(event.game); setScores(event.scores); setViewers(event.live.viewers); setLudo(event.ludo || null); setBoom(event.boom || null); setGuests(event.guests || []); setRequests(event.requests || []); }
      if (event.type === 'live-stage') { setGuests(event.guests); setRequests(event.requests); }
      if (event.type === 'live-joined') {
        const id = ++counter.current;
        setJoins(list => list.some(item => item.user.id === event.viewer.id) ? list : [...list.slice(-2), {id, user: event.viewer}]);
        setTimeout(() => setJoins(list => list.filter(item => item.id !== id)), 3800);
      }
      if (event.type === 'live-ludo') setLudo(event.game);
      if (event.type === 'live-boom') setBoom(event.game);
      if (event.type === 'live-comment') setComments(list => [...list.slice(-60), event.comment]);
      if (event.type === 'live-game') setGame(event.game);
      if (event.type === 'live-scores') setScores(event.scores);
      if (event.type === 'live-count') setViewers(event.viewers);
      if (event.type === 'live-react') {
        const id = ++counter.current;
        setFloating(list => [...list.slice(-24), {id, emoji: event.emoji, left: 10 + Math.random() * 70}]);
        setTimeout(() => setFloating(list => list.filter(item => item.id !== id)), 2600);
      }
    });
  }, [liveId]);

  const send = useCallback((data: object) => {
    setError('');
    if (!liveId || !realtime.send({...data, live_id: liveId})) setError('Fără conexiune la server. Încearcă din nou.');
  }, [liveId]);

  return {comments, game, scores, viewers, floating, ludo, boom, guests, requests, joins, error, setError, send};
}

function StreamVideo({stream, muted, mirrored = false, onBlocked}: {stream: MediaStream | null; muted: boolean; mirrored?: boolean; onBlocked?: () => void}) {
  const element = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = element.current;
    if (!video || !stream) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    video.play().catch(() => onBlocked?.());
  }, [stream, muted, onBlocked]);
  return <video ref={element} className={'live-video' + (mirrored ? ' is-mirrored' : '')} autoPlay playsInline muted={muted} />;
}

/** Roata norocului: derulează numele câteva secunde și se oprește la câștigătorul ales de server. */
function Wheel({game}: {game: Extract<Game, {kind: 'wheel'}>}) {
  const [shown, setShown] = useState(game.names[0] || '');
  const [done, setDone] = useState(false);
  useEffect(() => {
    setDone(false);
    let step = 0;
    let delay = 60;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      step++;
      setShown(game.names[step % game.names.length]);
      delay *= 1.12;
      if (delay > 420) { setShown(game.winner.name); setDone(true); return; }
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, delay);
    return () => clearTimeout(timer);
  }, [game.spin, game.names, game.winner.name]);
  return (
    <div className={'wheel' + (done ? ' is-done' : '')}>
      <span className="wheel-name">{shown}</span>
      <span className="small">{done ? `🎉 Roata l-a ales pe ${game.winner.name}! +1 punct` : 'Se învârte roata…'}</span>
    </div>
  );
}

function GameCard({game, me, hostId, vote}: {game: Game | null; me: number; hostId: number; vote: (option: number) => void}) {
  const [voted, setVoted] = useState<number | null>(null);
  useEffect(() => { setVoted(null); }, [game?.kind === 'poll' ? game.question : game?.kind]);
  if (!game) return null;
  if (game.kind === 'riddle') {
    return (
      <div className="game-card" aria-live="polite">
        <span className="game-label">🧩 Ghicitoare</span>
        <p className="game-question">{game.question}</p>
        {game.status === 'open' && <span className="small">{me === hostId ? 'Spectatorii răspund în comentarii.' : 'Scrie răspunsul în comentarii. Primul care ghicește ia un punct!'}</span>}
        {game.status === 'solved' && <span className="game-result">🎉 {game.winner?.name} a ghicit: <strong>{game.answer}</strong></span>}
        {game.status === 'revealed' && <span className="game-result">Răspunsul era: <strong>{game.answer}</strong></span>}
      </div>
    );
  }
  if (game.kind === 'poll') {
    const total = game.counts.reduce((sum, value) => sum + value, 0);
    const canVote = game.status === 'open' && me !== hostId;
    return (
      <div className="game-card" aria-live="polite">
        <span className="game-label">📊 Sondaj{game.status === 'closed' ? ' · închis' : ''}</span>
        <p className="game-question">{game.question}</p>
        <div className="poll-options">
          {game.options.map((option, index) => {
            const share = total ? Math.round(game.counts[index] / total * 100) : 0;
            return (
              <button key={option} type="button" className={'poll-option' + (voted === index ? ' is-picked' : '')} disabled={!canVote}
                onClick={() => { setVoted(index); vote(index); }}>
                <span className="poll-bar" style={{width: share + '%'}} />
                <span className="poll-text">{option}</span>
                <span className="poll-count">{share}%</span>
              </button>
            );
          })}
        </div>
        <span className="small">{total} {total === 1 ? 'vot' : 'voturi'}</span>
      </div>
    );
  }
  return (
    <div className="game-card" aria-live="polite">
      <span className="game-label">🎡 Roata norocului</span>
      <Wheel game={game} />
    </div>
  );
}

function HostGames({game, ludoOpen, boomOpen, send}: {game: Game | null; ludoOpen: boolean; boomOpen: boolean; send: (data: object) => void}) {
  const [polling, setPolling] = useState(false);
  const action = (name: string, extra: object = {}) => send({type: 'live-game', action: name, ...extra});

  function startPoll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const options = [1, 2, 3, 4].map(index => String(data.get('option' + index) || '').trim()).filter(Boolean);
    action('poll', {question: data.get('question'), options});
    setPolling(false);
  }

  return (
    <div className="host-games">
      <div className="host-games-row">
        {!ludoOpen && <button className="chip-button chip-ludo" onClick={() => action('ludo-open', {theme: 'tropical'})}>🎲 Nu te supăra, frate</button>}
        {!boomOpen && <button className="chip-button chip-boom" onClick={() => action('boom-open', {theme: 'gradina', map: 'clasic'})}>🧨 Pocnitori</button>}
        <button className="chip-button" onClick={() => action('riddle')}>🧩 Ghicitoare nouă</button>
        {game?.kind === 'riddle' && game.status === 'open' && <button className="chip-button" onClick={() => action('reveal')}>Arată răspunsul</button>}
        <button className="chip-button" onClick={() => setPolling(!polling)} aria-expanded={polling}>📊 Sondaj</button>
        {game?.kind === 'poll' && game.status === 'open' && <button className="chip-button" onClick={() => action('poll-end')}>Închide sondajul</button>}
        <button className="chip-button" onClick={() => action('wheel')}>🎡 Roata norocului</button>
        {game && <button className="chip-button" onClick={() => action('clear')}>Ascunde jocul</button>}
      </div>
      {polling && (
        <form className="poll-form" onSubmit={startPoll}>
          <input name="question" placeholder="Întrebarea (ex. Sarmale sau mici?)" maxLength={140} required aria-label="Întrebarea sondajului" />
          <div className="poll-form-options">
            {[1, 2, 3, 4].map(index => <input key={index} name={'option' + index} placeholder={`Varianta ${index}${index > 2 ? ' (opțional)' : ''}`} maxLength={60} required={index <= 2} aria-label={'Varianta ' + index} />)}
          </div>
          <button className="button button-primary button-small">Pornește sondajul</button>
        </form>
      )}
    </div>
  );
}

function LiveChat({room, me}: {room: ReturnType<typeof useLiveRoom>; me: User}) {
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({block: 'nearest'}); }, [room.comments.length]);
  return (
    <div className="live-chat">
      <div className="live-comments" aria-live="polite">
        {!room.comments.length && <p className="muted small">Comentariile apar aici. Spune bună!</p>}
        {room.comments.map(comment => (
          <p key={comment.id} className={'live-comment' + (comment.user.id === me.id ? ' is-mine' : '')}><strong>{comment.user.name}</strong> {comment.body}</p>
        ))}
        <div ref={end} />
      </div>
      <div className="live-reactions" role="group" aria-label="Reacții">
        {REACTIONS.map(emoji => <button key={emoji} type="button" onClick={() => room.send({type: 'live-react', emoji})} aria-label={'Trimite ' + emoji}>{emoji}</button>)}
      </div>
      <form className="live-compose" onSubmit={event => { event.preventDefault(); if (text.trim()) { room.send({type: 'live-comment', body: text}); setText(''); } }}>
        <label className="sr-only" htmlFor="live-comment">Comentariu</label>
        <input id="live-comment" value={text} onChange={event => setText(event.target.value)} maxLength={200} placeholder="Scrie un comentariu sau un răspuns…" autoComplete="off" />
        <button className="icon-button icon-button-primary" disabled={!text.trim()} aria-label="Trimite comentariul"><Icon name="send" /></button>
      </form>
    </div>
  );
}

function Scoreboard({scores}: {scores: Score[]}) {
  if (!scores.length) return null;
  return (
    <ol className="scoreboard" aria-label="Clasament">
      {scores.map((score, index) => <li key={score.id}><span>{['🥇', '🥈', '🥉'][index] || index + 1 + '.'}</span> {score.name} <strong>{score.points}</strong></li>)}
    </ol>
  );
}

type Signal = {kind: 'want' | 'offer' | 'answer' | 'ice'; pub: number; sdp?: string; candidate?: RTCIceCandidateInit};

/**
 * Imaginea tuturor celor de pe scenă (gazda + invitații). Fiecare conexiune are un emițător („pub”):
 * cine vrea să vadă pe cineva îi cere imaginea („want”), iar emițătorul îi trimite oferta.
 * Așa nu se ciocnesc ofertele, iar o conexiune căzută se reface singură.
 */
function useStageMedia(liveId: number, meId: number, publishers: number[], local: MediaStream | null) {
  const outgoing = useRef(new Map<number, RTCPeerConnection>());
  const incoming = useRef(new Map<number, RTCPeerConnection>());
  const pending = useRef(new Map<string, RTCIceCandidateInit[]>());
  const asked = useRef(new Map<number, number>());
  const localRef = useRef(local);
  localRef.current = local;
  const publishersRef = useRef(publishers);
  publishersRef.current = publishers;
  const [remote, setRemote] = useState<Record<number, MediaStream>>({});

  const signal = useCallback((to: number, data: Signal) => realtime.send({type: 'live-signal', live_id: liveId, to, signal: data}), [liveId]);
  const dropOut = useCallback((id: number) => {
    outgoing.current.get(id)?.close(); outgoing.current.delete(id); pending.current.delete('out' + id);
  }, []);
  const dropIn = useCallback((id: number) => {
    incoming.current.get(id)?.close(); incoming.current.delete(id); pending.current.delete('in' + id); asked.current.delete(id);
    setRemote(list => { if (!(id in list)) return list; const next = {...list}; delete next[id]; return next; });
  }, []);

  const sync = useCallback(() => {
    const wanted = new Set(publishersRef.current.filter(id => id !== meId));
    for (const id of new Set([...incoming.current.keys(), ...asked.current.keys()])) if (!wanted.has(id)) dropIn(id);
    const now = Date.now();
    for (const id of wanted) {
      if (incoming.current.get(id)?.connectionState === 'connected') continue;
      if (now - (asked.current.get(id) || 0) < 9000) continue;
      asked.current.set(id, now);
      signal(id, {kind: 'want', pub: id});
    }
  }, [meId, signal, dropIn]);

  useEffect(() => {
    let config: RTCConfiguration | null = null;
    const queue = (key: string, candidate: RTCIceCandidateInit) => pending.current.set(key, [...(pending.current.get(key) || []), candidate]);
    const flush = async (key: string, connection: RTCPeerConnection) => {
      for (const candidate of pending.current.get(key) || []) await connection.addIceCandidate(candidate);
      pending.current.delete(key);
    };
    const off = realtime.on(async (event: RealtimeEvent) => {
      if (event.live_id !== liveId) return;
      if (event.type === 'live-viewer-left') { dropOut(event.viewer_id); return; }
      if (event.type === 'live-state') {
        // Am (re)intrat în cameră: cerem din nou imaginea tuturor.
        for (const id of [...incoming.current.keys()]) dropIn(id);
        asked.current.clear();
        setTimeout(sync, 60);
        return;
      }
      if (event.type !== 'live-signal') return;
      const from = event.from as number;
      const data = event.signal as Signal;
      try {
        if (data.pub === meId) {
          if (data.kind === 'want') {
            const stream = localRef.current;
            if (!stream) return;
            config ??= await rtcConfig(loadIce);
            dropOut(from);
            const connection = new RTCPeerConnection(config);
            outgoing.current.set(from, connection);
            stream.getTracks().forEach(track => connection.addTrack(track, stream));
            connection.onicecandidate = item => { if (item.candidate) signal(from, {kind: 'ice', pub: meId, candidate: item.candidate.toJSON()}); };
            connection.onconnectionstatechange = () => { if (connection.connectionState === 'failed' && outgoing.current.get(from) === connection) dropOut(from); };
            const offer = await connection.createOffer();
            await connection.setLocalDescription(offer);
            signal(from, {kind: 'offer', pub: meId, sdp: offer.sdp});
            return;
          }
          const connection = outgoing.current.get(from);
          if (!connection) return;
          if (data.kind === 'answer') {
            await connection.setRemoteDescription({type: 'answer', sdp: data.sdp});
            await flush('out' + from, connection);
          } else if (data.kind === 'ice' && data.candidate) {
            if (connection.remoteDescription) await connection.addIceCandidate(data.candidate); else queue('out' + from, data.candidate);
          }
        } else if (data.pub === from) {
          if (data.kind === 'offer') {
            config ??= await rtcConfig(loadIce);
            incoming.current.get(from)?.close();
            pending.current.delete('in' + from);
            const connection = new RTCPeerConnection(config);
            incoming.current.set(from, connection);
            connection.ontrack = item => {
              const stream = item.streams[0] || new MediaStream([item.track]);
              setRemote(list => list[from] === stream ? list : {...list, [from]: stream});
            };
            connection.onicecandidate = item => { if (item.candidate) signal(from, {kind: 'ice', pub: from, candidate: item.candidate.toJSON()}); };
            await connection.setRemoteDescription({type: 'offer', sdp: data.sdp});
            await flush('in' + from, connection);
            const answer = await connection.createAnswer();
            await connection.setLocalDescription(answer);
            signal(from, {kind: 'answer', pub: from, sdp: answer.sdp});
          } else if (data.kind === 'ice' && data.candidate) {
            const connection = incoming.current.get(from);
            if (connection?.remoteDescription) await connection.addIceCandidate(data.candidate); else queue('in' + from, data.candidate);
          }
        }
      } catch { /* următoarea verificare cere din nou imaginea */ }
    });
    const timer = setInterval(sync, 3000);
    const out = outgoing.current, inn = incoming.current;
    return () => {
      off(); clearInterval(timer);
      out.forEach(connection => connection.close()); out.clear();
      inn.forEach(connection => connection.close()); inn.clear();
      pending.current.clear(); asked.current.clear();
    };
  }, [liveId, meId, signal, sync, dropIn, dropOut]);

  const key = publishers.join(',');
  useEffect(() => { sync(); }, [key, sync]);
  // Cine coboară de pe scenă nu mai trimite imagine nimănui.
  useEffect(() => { if (!local) for (const id of [...outgoing.current.keys()]) dropOut(id); }, [local, dropOut]);

  return remote;
}

let speakingContext: AudioContext | null = null;

/** Cine vorbește acum: inelul din jurul imaginii lui se aprinde. */
function useSpeaking(stream: MediaStream | null) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    const track = stream?.getAudioTracks()[0];
    if (!track || typeof AudioContext === 'undefined') return;
    try {
      speakingContext ??= new AudioContext();
      const context = speakingContext;
      if (context.state === 'suspended') document.addEventListener('pointerdown', () => void context.resume(), {once: true});
      const source = context.createMediaStreamSource(new MediaStream([track]));
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      let loud = false;
      const timer = setInterval(() => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const value of data) peak = Math.max(peak, Math.abs(value - 128));
        const next = track.enabled && (loud ? peak > 5 : peak > 11);
        if (next !== loud) { loud = next; setSpeaking(next); }
      }, 160);
      return () => { clearInterval(timer); source.disconnect(); setSpeaking(false); };
    } catch { return; }
  }, [stream]);
  return speaking;
}

function StageTile({user, stream, self = false, host = false, muted, cameraOff = false, micOff = false, onBlocked, onRemove}: {
  user: User; stream: MediaStream | null; self?: boolean; host?: boolean; muted: boolean; cameraOff?: boolean; micOff?: boolean; onBlocked?: () => void; onRemove?: () => void;
}) {
  const speaking = useSpeaking(stream);
  return (
    <figure className={'stage-tile' + (speaking ? ' is-speaking' : '') + (host ? ' is-host' : '')}>
      {stream && <StreamVideo stream={stream} muted={self || muted} mirrored={self} onBlocked={onBlocked} />}
      {(!stream || cameraOff) && (
        <div className="stage-tile-wait">
          <span className="stage-tile-halo"><Avatar user={user} size="xl" /></span>
          <span>{!stream ? 'Se conectează…' : 'Camera e oprită'}</span>
        </div>
      )}
      <figcaption className="stage-tile-name">
        {host && <span className="stage-badge">Gazdă</span>}
        <span className="stage-tile-label">{user.display_name}{self ? ' · tu' : ''}</span>
        {micOff && <Icon name="micOff" size={14} />}
        {speaking && <span className="stage-wave" aria-label="vorbește"><i /><i /><i /></span>}
      </figcaption>
      {onRemove && <button type="button" className="stage-tile-remove" onClick={onRemove} aria-label={`Scoate-l pe ${user.display_name} de pe scenă`}><Icon name="x" size={16} /></button>}
    </figure>
  );
}

function JoinToasts({joins}: {joins: Join[]}) {
  return (
    <div className="live-joins" aria-live="polite">
      {joins.map(item => (
        <span key={item.id} className="live-join"><Avatar user={item.user} size="sm" /><span><strong>{item.user.display_name}</strong> a intrat</span><span aria-hidden="true">👋</span></span>
      ))}
    </div>
  );
}

function Stage({live, room, me, count, tiles, children}: {
  live: LiveStream; room: ReturnType<typeof useLiveRoom>; me: User; count: number; tiles: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <div className="live-stage">
      <div className="live-grid" data-count={count}>{tiles}</div>
      <div className="live-top">
        <span className="live-pill">LIVE</span>
        <span className="live-pill is-soft"><Icon name="eye" size={16} /> {room.viewers}</span>
        <span className="live-title">{live.title}</span>
      </div>
      <div className="live-floating" aria-hidden="true">
        {room.floating.map(item => <span key={item.id} style={{left: item.left + '%'}}>{item.emoji}</span>)}
      </div>
      <div className="live-overlay">
        <JoinToasts joins={room.joins} />
        <GameCard game={room.game} me={me.id} hostId={live.host.id} vote={option => room.send({type: 'live-vote', option})} />
        <Scoreboard scores={room.scores} />
      </div>
      {children}
    </div>
  );
}

function StageRequests({room}: {room: ReturnType<typeof useLiveRoom>}) {
  if (!room.requests.length && !room.guests.length) {
    return <p className="muted small stage-hint">Spectatorii pot cere să intre pe cameră lângă tine. Cererile apar aici.</p>;
  }
  return (
    <div className="stage-requests">
      {room.requests.map(user => (
        <div key={user.id} className="stage-request">
          <Avatar user={user} size="sm" />
          <span className="stage-request-text"><strong>{user.display_name}</strong> vrea să intre pe cameră ✋</span>
          <button className="button button-primary button-small" onClick={() => room.send({type: 'live-stage', action: 'accept', user_id: user.id})} disabled={room.guests.length >= 3}>Acceptă</button>
          <button className="button button-secondary button-small" onClick={() => room.send({type: 'live-stage', action: 'decline', user_id: user.id})}>Refuză</button>
        </div>
      ))}
      {room.guests.length > 0 && <p className="muted small">Pe scenă: {room.guests.map(user => user.display_name).join(', ')} ({room.guests.length}/3)</p>}
    </div>
  );
}

function useTrackToggle(stream: MediaStream | null) {
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  useEffect(() => { setMicOn(true); setCameraOn(true); }, [stream]);
  const toggle = (kind: 'audio' | 'video') => {
    const track = kind === 'audio' ? stream?.getAudioTracks()[0] : stream?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    if (kind === 'audio') setMicOn(track.enabled); else setCameraOn(track.enabled);
  };
  return {micOn, cameraOn, toggle};
}

function HostRoom({live, me, stream, onEnd}: {live: LiveStream; me: User; stream: MediaStream; onEnd: (note: string) => void}) {
  const room = useLiveRoom(live.id);
  const remote = useStageMedia(live.id, me.id, room.guests.map(user => user.id), stream);
  const {micOn, cameraOn, toggle} = useTrackToggle(stream);

  useEffect(() => {
    const offStatus = realtime.onStatus(connected => { if (!connected) onEnd('Conexiunea cu serverul s-a pierdut, așa că live-ul s-a încheiat.'); });
    realtime.send({type: 'live-join', live_id: live.id});
    return offStatus;
  }, [live.id, onEnd]);

  async function finish() {
    try { await api('/live/' + live.id + '/end', {method: 'POST'}); } catch { /* serverul îl închide oricum la deconectare */ }
    onEnd('Ai încheiat live-ul. Mulțumim!');
  }

  const tiles = [
    <StageTile key={me.id} user={me} stream={stream} self host muted cameraOff={!cameraOn} micOff={!micOn} />,
    ...room.guests.map(guest => <StageTile key={guest.id} user={guest} stream={remote[guest.id] || null} muted={false}
      onRemove={() => room.send({type: 'live-stage', action: 'remove', user_id: guest.id})} />),
  ];

  return (
    <div className="live-room">
      <Stage live={live} room={room} me={me} count={tiles.length} tiles={tiles}>
        <div className="live-host-controls">
          <button className={'call-button' + (micOn ? '' : ' is-off')} onClick={() => toggle('audio')} aria-pressed={!micOn} aria-label="Microfon"><Icon name={micOn ? 'mic' : 'micOff'} size={22} /></button>
          <button className={'call-button' + (cameraOn ? '' : ' is-off')} onClick={() => toggle('video')} aria-pressed={!cameraOn} aria-label="Cameră"><Icon name={cameraOn ? 'video' : 'videoOff'} size={22} /></button>
          <button className="call-button is-danger" onClick={() => { if (confirm('Închei live-ul?')) void finish(); }} aria-label="Încheie live-ul"><Icon name="x" size={22} /><span>Încheie</span></button>
        </div>
      </Stage>
      <aside className={'live-side card' + (room.ludo || room.boom ? ' has-ludo' : '')}>
        <h2 className="card-title">Invitați pe cameră {room.requests.length > 0 && <span className="count">{room.requests.length}</span>}</h2>
        <StageRequests room={room} />
        <h2 className="card-title">Jocuri pentru spectatori</h2>
        <HostGames game={room.game} ludoOpen={Boolean(room.ludo)} boomOpen={Boolean(room.boom)} send={room.send} />
        <ErrorNotice message={room.error} />
        {room.boom && <BoomPanel game={room.boom} me={me} isHost send={room.send} />}
        {room.ludo && <LudoPanel game={room.ludo} me={me} isHost send={room.send} />}
        <LiveChat room={room} me={me} />
      </aside>
    </div>
  );
}

function ViewerRoom({live, me, onLeave}: {live: LiveStream; me: User; onLeave: (note?: string) => void}) {
  const room = useLiveRoom(live.id);
  const [camera, setCamera] = useState<MediaStream | null>(null);
  const [asking, setAsking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const cameraRef = useRef<MediaStream | null>(null);
  cameraRef.current = camera;
  const onStage = room.guests.some(user => user.id === me.id);
  const remote = useStageMedia(live.id, me.id, [live.host.id, ...room.guests.map(user => user.id)], onStage ? camera : null);
  const {micOn, cameraOn, toggle} = useTrackToggle(camera);
  const wasOnStage = useRef(false);
  const {setError} = room;

  const stopCamera = useCallback(() => {
    cameraRef.current?.getTracks().forEach(track => track.stop());
    setCamera(null); setAsking(false);
  }, []);

  useEffect(() => {
    const offEvents = realtime.on((event: RealtimeEvent) => {
      if (event.live_id !== live.id) return;
      if (event.type === 'live-ended') onLeave('Live-ul s-a încheiat.');
      if (event.type === 'live-declined') { stopCamera(); setError('Gazda nu te-a primit pe cameră de data asta.'); }
    });
    // La reconectare intrăm din nou în live (serverul ne-a scos când conexiunea s-a pierdut).
    const offStatus = realtime.onStatus(connected => { if (connected) { stopCamera(); realtime.send({type: 'live-join', live_id: live.id}); } });
    realtime.send({type: 'live-join', live_id: live.id});
    return () => {
      offEvents(); offStatus();
      realtime.send({type: 'live-leave', live_id: live.id});
      cameraRef.current?.getTracks().forEach(track => track.stop());
    };
  }, [live.id, onLeave, stopCamera, setError]);

  // Gazda te-a scos de pe scenă (sau ai coborât): camera se oprește.
  useEffect(() => {
    if (onStage) { wasOnStage.current = true; setAsking(false); }
    else if (wasOnStage.current) { wasOnStage.current = false; stopCamera(); }
  }, [onStage, stopCamera]);

  async function askToJoin() {
    setError('');
    if (!mediaSupported()) { setError(mediaError(null)); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'user', width: {ideal: 960}, height: {ideal: 720}}, audio: {echoCancellation: true, noiseSuppression: true}});
      setCamera(stream); setAsking(true);
      room.send({type: 'live-stage', action: 'request'});
    } catch (failure) { setError(mediaError(failure)); }
  }

  function stepDown() {
    room.send({type: 'live-stage', action: asking ? 'cancel' : 'leave'});
    stopCamera();
  }

  const handleBlocked = useCallback(() => { setMuted(true); setBlocked(true); }, []);
  const tiles = [
    <StageTile key={live.host.id} user={live.host} stream={remote[live.host.id] || null} host muted={muted} onBlocked={handleBlocked} />,
    ...room.guests.map(guest => guest.id === me.id
      ? <StageTile key={guest.id} user={me} stream={camera} self muted cameraOff={!cameraOn} micOff={!micOn} />
      : <StageTile key={guest.id} user={guest} stream={remote[guest.id] || null} muted={muted} onBlocked={handleBlocked} />),
  ];

  return (
    <div className="live-room">
      <Stage live={live} room={room} me={me} count={tiles.length} tiles={tiles}>
        {asking && camera && (
          <div className="stage-preview">
            <StreamVideo stream={camera} muted mirrored />
            <span>Aștepți să te primească gazda…</span>
          </div>
        )}
        <div className="live-host-controls">
          {(blocked || muted) && <button className="call-button" onClick={() => { setMuted(false); setBlocked(false); }}><Icon name="mic" size={22} /><span>Pornește sunetul</span></button>}
          {onStage && <>
            <button className={'call-button' + (micOn ? '' : ' is-off')} onClick={() => toggle('audio')} aria-pressed={!micOn} aria-label="Microfon"><Icon name={micOn ? 'mic' : 'micOff'} size={22} /></button>
            <button className={'call-button' + (cameraOn ? '' : ' is-off')} onClick={() => toggle('video')} aria-pressed={!cameraOn} aria-label="Cameră"><Icon name={cameraOn ? 'video' : 'videoOff'} size={22} /></button>
          </>}
          {onStage || asking
            ? <button className="call-button is-danger" onClick={stepDown}><Icon name="videoOff" size={22} /><span>{asking ? 'Renunță' : 'Coboară'}</span></button>
            : room.guests.length < 3 && <button className="call-button stage-join-button" onClick={() => void askToJoin()}><Icon name="video" size={22} /><span>Intră pe cameră</span></button>}
          <button className="call-button" onClick={() => onLeave()} aria-label="Ieși din live"><Icon name="back" size={22} /><span>Ieși</span></button>
        </div>
      </Stage>
      <aside className={'live-side card' + (room.ludo || room.boom ? ' has-ludo' : '')}>
        <div className="live-host-card"><Avatar user={live.host} size="sm" /><span><strong>{live.host.display_name}</strong><span className="muted small"> e în direct</span></span></div>
        <ErrorNotice message={room.error} />
        {room.boom && <BoomPanel game={room.boom} me={me} isHost={false} send={room.send} />}
        {room.ludo && <LudoPanel game={room.ludo} me={me} isHost={false} send={room.send} />}
        <LiveChat room={room} me={me} />
      </aside>
    </div>
  );
}

export default function Live({user, openProfile}: {user: User; openProfile: (user: User) => void}) {
  const [lives, setLives] = useState<LiveStream[] | null>(null);
  const [watching, setWatching] = useState<LiveStream | null>(null);
  const [hosting, setHosting] = useState<{live: LiveStream; stream: MediaStream} | null>(null);
  const [preview, setPreview] = useState<MediaStream | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const previewRef = useRef<MediaStream | null>(null);
  previewRef.current = preview;

  const load = useCallback(async () => {
    try { setLives(await api<LiveStream[]>('/live')); } catch (failure) { setError((failure as Error).message); }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(load, 15000);
    const off = realtime.on(event => { if (event.type === 'live-started' || event.type === 'live-ended') void load(); });
    return () => { clearInterval(timer); off(); };
  }, [load]);

  // Camera se oprește când pleci de pe pagină.
  useEffect(() => () => { previewRef.current?.getTracks().forEach(track => track.stop()); }, []);

  async function openCamera() {
    setError('');
    if (!mediaSupported()) { setError(mediaError(null)); return; }
    try {
      setPreview(await navigator.mediaDevices.getUserMedia({video: {facingMode: 'user', width: {ideal: 1280}, height: {ideal: 720}}, audio: {echoCancellation: true, noiseSuppression: true}}));
    } catch (failure) { setError(mediaError(failure)); }
  }

  function closeCamera() {
    preview?.getTracks().forEach(track => track.stop());
    setPreview(null);
  }

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview) return;
    if (!realtime.connected) { setError('Fără conexiune în timp real. Așteaptă câteva secunde și încearcă din nou.'); return; }
    const data = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      const live = await api<LiveStream>('/live', {method: 'POST', body: JSON.stringify({title: data.get('title'), visibility: data.get('visibility')})});
      setHosting({live, stream: preview});
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  const endHosting = useCallback((note: string) => {
    previewRef.current?.getTracks().forEach(track => track.stop());
    setPreview(null); setHosting(null); setNotice(note); void load();
  }, [load]);

  const leave = useCallback((note?: string) => { setWatching(null); setNotice(note || ''); void load(); }, [load]);

  if (hosting) return <HostRoom live={hosting.live} me={user} stream={hosting.stream} onEnd={endHosting} />;
  if (watching) return <ViewerRoom live={watching} me={user} onLeave={leave} />;

  const others = (lives || []).filter(live => live.host.id !== user.id);

  return (
    <>
      <PageHeader eyebrow="În direct, cu oamenii tăi" title="Live" />
      <ErrorNotice message={error} />
      {notice && <p className="notice notice-info" role="status">{notice}</p>}

      <section className="card">
        <h2 className="card-title">Intră live</h2>
        {preview ? (
          <form className="form" onSubmit={start}>
            <div className="live-preview"><StreamVideo stream={preview} muted mirrored /></div>
            <div className="field">
              <label htmlFor="live-title">Despre ce e live-ul?</label>
              <input id="live-title" name="title" minLength={2} maxLength={120} required placeholder="ex. Gătim sarmale împreună" />
            </div>
            <fieldset className="field">
              <legend className="field-label">Cine poate intra</legend>
              <div className="choice-group">
                <label className="choice"><input type="radio" name="visibility" value="friends" defaultChecked /><span>Prietenii mei</span></label>
                <label className="choice"><input type="radio" name="visibility" value="public" /><span>Oricine din comunitate</span></label>
              </div>
            </fieldset>
            <div className="form-actions">
              <button className="button button-primary" disabled={busy}><Icon name="live" size={20} /> {busy ? 'Se pornește…' : 'Pornește live-ul'}</button>
              <button type="button" className="button button-secondary" onClick={closeCamera}>Renunță</button>
            </div>
            <small className="field-hint">Prietenii primesc o notificare. În live poți porni ghicitori, sondaje și roata norocului.</small>
          </form>
        ) : (
          <>
            <p className="muted">Arată-le prietenilor ce faci, răspunde la întrebări și joacă-te cu ei: ghicitori, sondaje, roata norocului.</p>
            <button className="button button-primary" onClick={openCamera}><Icon name="video" size={20} /> Pornește camera</button>
          </>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Acum în direct {others.length > 0 && <span className="count">{others.length}</span>}</h2>
        {lives === null ? <p className="muted">Se încarcă…</p> : !others.length ? (
          <Empty title="Nimeni nu e live acum">Când un prieten intră live, îl vezi aici și primești o notificare.</Empty>
        ) : (
          <ul className="live-list">
            {others.map(live => (
              <li key={live.id} className="live-card">
                <button type="button" className="avatar-link" onClick={() => openProfile(live.host)} aria-label={'Profilul lui ' + live.host.display_name}><Avatar user={live.host} size="lg" /></button>
                <div className="live-card-text">
                  <span className="live-pill">LIVE</span>
                  <strong>{live.title}</strong>
                  <span className="muted small">{live.host.display_name} · {live.viewers} {live.viewers === 1 ? 'spectator' : 'spectatori'} · {live.visibility === 'public' ? 'Public' : 'Prieteni'}</span>
                </div>
                <button className="button button-primary button-small" onClick={() => { setNotice(''); setWatching(live); }}>Intră</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
