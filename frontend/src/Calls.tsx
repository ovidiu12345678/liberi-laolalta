import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, type User } from './api';
import { Icon } from './icons';
import { mediaError, mediaSupported, realtime, rtcConfig, type RealtimeEvent } from './realtime';
import { Avatar } from './ui';

export type CallMedia = 'audio' | 'video';
export type CallRequest = {peer: User; media: CallMedia; at: number};
type Phase = 'outgoing' | 'incoming' | 'connecting' | 'active' | 'ended';
type Call = {id: string; peer: User; media: CallMedia; phase: Phase; direction: 'in' | 'out'; note: string};

const RING_TIMEOUT = 45000;
const newCallId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('');
const loadIce = () => api<RTCConfiguration>('/rtc/config');

/** Ton de apel generat în browser (fără fișiere audio): sună la primire, ton de așteptare la apelare. */
function useRingtone() {
  const context = useRef<AudioContext | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    if ('vibrate' in navigator) navigator.vibrate(0);
  }, []);
  const play = useCallback((kind: 'incoming' | 'outgoing') => {
    stop();
    try {
      context.current ??= new AudioContext();
      const audio = context.current;
      void audio.resume();
      const beep = (frequency: number, start: number, length: number) => {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, audio.currentTime + start);
        gain.gain.linearRampToValueAtTime(kind === 'incoming' ? 0.18 : 0.08, audio.currentTime + start + 0.03);
        gain.gain.setValueAtTime(kind === 'incoming' ? 0.18 : 0.08, audio.currentTime + start + length - 0.05);
        gain.gain.linearRampToValueAtTime(0, audio.currentTime + start + length);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start(audio.currentTime + start);
        oscillator.stop(audio.currentTime + start + length);
      };
      const ring = () => {
        if (kind === 'incoming') {
          beep(660, 0, 0.35); beep(880, 0.4, 0.35); beep(660, 1.0, 0.35); beep(880, 1.4, 0.35);
          if ('vibrate' in navigator) navigator.vibrate([400, 200, 400]);
        } else {
          beep(425, 0, 1);
        }
      };
      ring();
      timer.current = setInterval(ring, kind === 'incoming' ? 3000 : 4000);
    } catch { /* fără sunet: apelul merge oricum */ }
  }, [stop]);
  useEffect(() => stop, [stop]);
  return useMemo(() => ({play, stop}), [play, stop]);
}

function useDuration(active: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) { setSeconds(0); return; }
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function StreamVideo({stream, muted = false, className}: {stream: MediaStream | null; muted?: boolean; className: string}) {
  const element = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (element.current && element.current.srcObject !== stream) element.current.srcObject = stream;
  }, [stream]);
  return <video ref={element} className={className} autoPlay playsInline muted={muted} />;
}

export default function CallManager({request}: {request: CallRequest | null}) {
  const [call, setCall] = useState<Call | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [reconnecting, setReconnecting] = useState(false);
  const callRef = useRef<Call | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const local = useRef<MediaStream | null>(null);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ringtone = useRingtone();
  const duration = useDuration(call?.phase === 'active');

  const update = useCallback((changes: Partial<Call> | null) => {
    const next = changes === null ? null : callRef.current ? {...callRef.current, ...changes} : null;
    callRef.current = next;
    setCall(next);
  }, []);

  const signal = useCallback((kind: string, extra: object = {}) => {
    const current = callRef.current;
    if (!current) return false;
    return realtime.send({type: 'call', to: current.peer.id, signal: {kind, call_id: current.id, ...extra}});
  }, []);

  /** Închide tot (cameră, conexiune, ton) și arată pentru scurt timp motivul. */
  const finish = useCallback((note: string) => {
    ringtone.stop();
    if (timeout.current) clearTimeout(timeout.current);
    peer.current?.close();
    peer.current = null;
    local.current?.getTracks().forEach(track => track.stop());
    local.current = null;
    pendingIce.current = [];
    setLocalStream(null); setRemoteStream(null); setReconnecting(false);
    if (!callRef.current) return;
    update({phase: 'ended', note});
    if (closing.current) clearTimeout(closing.current);
    closing.current = setTimeout(() => update(null), 2600);
  }, [ringtone, update]);

  const getMedia = useCallback(async (media: CallMedia, facingMode: 'user' | 'environment' = 'user') => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true},
      video: media === 'video' ? {facingMode, width: {ideal: 1280}, height: {ideal: 720}} : false,
    });
    local.current = stream;
    setLocalStream(stream); setMicOn(true); setCameraOn(media === 'video'); setFacing(facingMode);
    return stream;
  }, []);

  const createPeer = useCallback(async (stream: MediaStream) => {
    const connection = new RTCPeerConnection(await rtcConfig(loadIce));
    peer.current = connection;
    stream.getTracks().forEach(track => connection.addTrack(track, stream));
    connection.ontrack = event => setRemoteStream(event.streams[0] || new MediaStream([event.track]));
    connection.onicecandidate = event => { if (event.candidate) signal('ice', {candidate: event.candidate.toJSON()}); };
    connection.onconnectionstatechange = () => {
      if (peer.current !== connection) return;
      const state = connection.connectionState;
      if (state === 'connected') { setReconnecting(false); if (callRef.current?.phase !== 'active') update({phase: 'active'}); }
      if (state === 'disconnected') setReconnecting(true);
      if (state === 'failed') {
        signal('end');
        finish('Conexiunea nu s-a putut stabili. Rețeaua poate bloca apelurile directe.');
      }
    };
    return connection;
  }, [signal, update, finish]);

  const flushIce = useCallback(async () => {
    const connection = peer.current;
    if (!connection?.remoteDescription) return;
    for (const candidate of pendingIce.current.splice(0)) {
      try { await connection.addIceCandidate(candidate); } catch { /* candidat expirat */ }
    }
  }, []);

  const start = useCallback(async (person: User, media: CallMedia) => {
    if (callRef.current && callRef.current.phase !== 'ended') return;
    if (closing.current) clearTimeout(closing.current);
    callRef.current = {id: newCallId(), peer: person, media, phase: 'outgoing', direction: 'out', note: ''};
    setCall(callRef.current);
    if (!mediaSupported()) { finish(mediaError(null)); return; }
    try { await getMedia(media); } catch (error) { finish(mediaError(error)); return; }
    if (!signal('invite', {media})) { finish('Nu există conexiune la server. Încearcă din nou peste câteva secunde.'); return; }
    ringtone.play('outgoing');
    timeout.current = setTimeout(() => { signal('end', {missed: true}); finish(`${person.display_name} nu răspunde.`); }, RING_TIMEOUT);
  }, [finish, getMedia, ringtone, signal]);

  async function acceptCall() {
    const current = callRef.current;
    if (!current || current.phase !== 'incoming') return;
    ringtone.stop();
    if (timeout.current) clearTimeout(timeout.current);
    update({phase: 'connecting'});
    if (!mediaSupported()) { signal('decline'); finish(mediaError(null)); return; }
    try {
      const stream = await getMedia(current.media);
      await createPeer(stream);
      signal('accept');
    } catch (error) {
      signal('decline');
      finish(mediaError(error));
    }
  }

  function declineCall() {
    signal('decline');
    finish('Ai refuzat apelul.');
  }

  function hangUp() {
    const current = callRef.current;
    if (!current) return;
    signal('end', {missed: current.phase === 'outgoing'});
    finish(current.phase === 'active' ? `Apel încheiat · ${duration}` : 'Apel anulat.');
  }

  // Semnalele de apel care vin prin conexiunea în timp real.
  useEffect(() => realtime.on(async (event: RealtimeEvent) => {
    if (event.type !== 'call') return;
    const from = event.from as User;
    const data = event.signal as {kind: string; call_id: string; media?: CallMedia; sdp?: string; candidate?: RTCIceCandidateInit; missed?: boolean};
    const current = callRef.current;

    if (data.kind === 'invite') {
      if (current && current.phase !== 'ended') {
        realtime.send({type: 'call', to: from.id, signal: {kind: 'busy', call_id: data.call_id}});
        return;
      }
      if (closing.current) clearTimeout(closing.current);
      callRef.current = {id: data.call_id, peer: from, media: data.media === 'audio' ? 'audio' : 'video', phase: 'incoming', direction: 'in', note: ''};
      setCall(callRef.current);
      ringtone.play('incoming');
      timeout.current = setTimeout(() => finish(`Apel ratat de la ${from.display_name}.`), RING_TIMEOUT);
      return;
    }
    if (!current || current.id !== data.call_id || current.peer.id !== from.id || current.phase === 'ended') return;

    try {
      if (data.kind === 'accept' && current.direction === 'out') {
        ringtone.stop();
        if (timeout.current) clearTimeout(timeout.current);
        update({phase: 'connecting'});
        const connection = await createPeer(local.current!);
        const offer = await connection.createOffer();
        await connection.setLocalDescription(offer);
        signal('offer', {sdp: offer.sdp});
      } else if (data.kind === 'offer' && peer.current) {
        await peer.current.setRemoteDescription({type: 'offer', sdp: data.sdp});
        await flushIce();
        const answer = await peer.current.createAnswer();
        await peer.current.setLocalDescription(answer);
        signal('answer', {sdp: answer.sdp});
      } else if (data.kind === 'answer' && peer.current) {
        await peer.current.setRemoteDescription({type: 'answer', sdp: data.sdp});
        await flushIce();
      } else if (data.kind === 'ice' && data.candidate) {
        pendingIce.current.push(data.candidate);
        await flushIce();
      } else if (data.kind === 'decline') {
        finish(`${from.display_name} a refuzat apelul.`);
      } else if (data.kind === 'busy') {
        finish(`${from.display_name} este în alt apel.`);
      } else if (data.kind === 'unavailable') {
        finish(`${from.display_name} nu este conectat acum. Am lăsat o notificare.`);
      } else if (data.kind === 'end') {
        finish(current.phase === 'incoming' ? `Apel ratat de la ${from.display_name}.` : 'Apelul s-a încheiat.');
      }
    } catch {
      signal('end');
      finish('Apelul nu a putut porni.');
    }
  }), [createPeer, finish, flushIce, ringtone, signal, update]);

  // Un apel pornește doar când vine o cerere nouă (apăsarea butonului), nu la fiecare redesenare.
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => { if (request) void startRef.current(request.peer, request.media); }, [request]);

  // Ieșirea din cont sau închiderea paginii încheie apelul.
  useEffect(() => {
    const leave = () => { if (callRef.current && callRef.current.phase !== 'ended') signal('end', {missed: callRef.current.phase === 'outgoing'}); };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); local.current?.getTracks().forEach(track => track.stop()); peer.current?.close(); };
  }, [signal]);

  function toggleMic() {
    const track = local.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMicOn(track.enabled);
  }

  function toggleCamera() {
    const track = local.current?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setCameraOn(track.enabled);
  }

  async function switchCamera() {
    const stream = local.current;
    const old = stream?.getVideoTracks()[0];
    if (!stream || !old) return;
    const next = facing === 'user' ? 'environment' : 'user';
    try {
      const fresh = (await navigator.mediaDevices.getUserMedia({video: {facingMode: {exact: next}}})).getVideoTracks()[0];
      await peer.current?.getSenders().find(sender => sender.track?.kind === 'video')?.replaceTrack(fresh);
      stream.removeTrack(old); old.stop(); stream.addTrack(fresh);
      setLocalStream(new MediaStream(stream.getTracks())); setFacing(next); setCameraOn(true);
    } catch { /* dispozitivul are o singură cameră */ }
  }

  if (!call) return null;
  const video = call.media === 'video';
  const live = call.phase === 'active' || call.phase === 'connecting';
  const status = {
    outgoing: 'Sună…', incoming: video ? 'Te sună (video)' : 'Te sună', connecting: 'Se conectează…',
    active: reconnecting ? 'Reconectare…' : duration, ended: call.note,
  }[call.phase];

  return (
    <div className={'call-overlay' + (video ? ' is-video' : '')} role="dialog" aria-modal="true" aria-label={'Apel cu ' + call.peer.display_name}>
      <div className="call-stage">
        {video && remoteStream && call.phase === 'active' ? <StreamVideo stream={remoteStream} className="call-remote" />
          : (
            <div className="call-person">
              <Avatar user={call.peer} size="xl" />
              <h2>{call.peer.display_name}</h2>
              <p className="call-status" aria-live="polite">{status}</p>
            </div>
          )}
        {!video && remoteStream && <StreamVideo stream={remoteStream} className="sr-only" />}
        {video && localStream && call.phase !== 'ended' && <StreamVideo stream={localStream} muted className={'call-self' + (facing === 'user' ? ' is-mirrored' : '') + (cameraOn ? '' : ' is-off')} />}
        {video && call.phase === 'active' && remoteStream && (
          <div className="call-badge"><strong>{call.peer.display_name}</strong> · {status}</div>
        )}
      </div>

      <div className="call-controls">
        {call.phase === 'incoming' ? (
          <>
            <button className="call-button is-danger" onClick={declineCall} aria-label="Refuză"><Icon name="phoneOff" size={26} /><span>Refuză</span></button>
            <button className="call-button is-accept" onClick={acceptCall} aria-label="Răspunde"><Icon name={video ? 'video' : 'phone'} size={26} /><span>Răspunde</span></button>
          </>
        ) : call.phase === 'ended' ? (
          <button className="call-button" onClick={() => update(null)}><Icon name="x" size={26} /><span>Închide</span></button>
        ) : (
          <>
            <button className={'call-button' + (micOn ? '' : ' is-off')} onClick={toggleMic} aria-pressed={!micOn} aria-label={micOn ? 'Oprește microfonul' : 'Pornește microfonul'}>
              <Icon name={micOn ? 'mic' : 'micOff'} size={24} /><span>{micOn ? 'Microfon' : 'Fără sunet'}</span>
            </button>
            {video && (
              <button className={'call-button' + (cameraOn ? '' : ' is-off')} onClick={toggleCamera} aria-pressed={!cameraOn} aria-label={cameraOn ? 'Oprește camera' : 'Pornește camera'}>
                <Icon name={cameraOn ? 'video' : 'videoOff'} size={24} /><span>Cameră</span>
              </button>
            )}
            {video && live && (
              <button className="call-button" onClick={switchCamera} aria-label="Schimbă camera"><Icon name="switchCamera" size={24} /><span>Întoarce</span></button>
            )}
            <button className="call-button is-danger" onClick={hangUp} aria-label="Închide apelul"><Icon name="phoneOff" size={26} /><span>Închide</span></button>
          </>
        )}
      </div>
    </div>
  );
}
