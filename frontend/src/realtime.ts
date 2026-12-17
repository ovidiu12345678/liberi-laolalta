import { getToken, socketUrl } from './api';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type RealtimeEvent = {type: string; [key: string]: any};
type Listener = (event: RealtimeEvent) => void;

/**
 * O singură conexiune în timp real pentru toată aplicația: mesaje, apeluri și live-uri.
 * Se reconectează singură; dacă sesiunea a expirat, anunță aplicația.
 */
class Realtime {
  private socket: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private statusListeners = new Set<(connected: boolean) => void>();
  private retry: ReturnType<typeof setTimeout> | null = null;
  private delay = 1000;
  private active = false;
  connected = false;

  start() {
    if (this.active) return;
    this.active = true;
    this.open();
  }

  stop() {
    this.active = false;
    if (this.retry) clearTimeout(this.retry);
    this.socket?.close();
    this.socket = null;
    this.setConnected(false);
  }

  reconnect() {
    if (!this.active) return;
    if (this.retry) clearTimeout(this.retry);
    this.delay = 1000;
    this.socket?.close();
    this.open();
  }

  private open() {
    if (!getToken()) return;
    const ws = new WebSocket(socketUrl());
    this.socket = ws;
    ws.onopen = () => ws.send(JSON.stringify({token: getToken()}));
    ws.onmessage = message => {
      const data = JSON.parse(message.data) as RealtimeEvent;
      if (data.type === 'ready') { this.delay = 1000; this.setConnected(true); }
      this.listeners.forEach(listener => listener(data));
    };
    ws.onclose = event => {
      if (this.socket !== ws) return;
      this.socket = null;
      this.setConnected(false);
      if (event.code === 1008) { window.dispatchEvent(new Event('session-expired')); return; }
      if (!this.active) return;
      this.retry = setTimeout(() => this.open(), this.delay);
      this.delay = Math.min(this.delay * 2, 15000);
    };
  }

  private setConnected(value: boolean) {
    if (this.connected === value) return;
    this.connected = value;
    this.statusListeners.forEach(listener => listener(value));
  }

  /** Trimite un mesaj; întoarce false dacă nu există conexiune. */
  send(data: object) {
    if (this.socket?.readyState !== WebSocket.OPEN || !this.connected) return false;
    this.socket.send(JSON.stringify(data));
    return true;
  }

  on(listener: Listener) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  onStatus(listener: (connected: boolean) => void) {
    this.statusListeners.add(listener);
    return () => { this.statusListeners.delete(listener); };
  }
}

export const realtime = new Realtime();

let iceCache: Promise<RTCConfiguration> | null = null;
/** Serverele STUN/TURN de la backend (cu parole temporare pentru TURN, dacă e configurat). */
export function rtcConfig(load: () => Promise<RTCConfiguration>) {
  iceCache ??= load().catch(error => { iceCache = null; throw error; });
  return iceCache;
}

export function mediaSupported() {
  return Boolean(navigator.mediaDevices?.getUserMedia) && window.isSecureContext;
}

export function mediaError(error: unknown) {
  const name = (error as DOMException)?.name;
  if (!window.isSecureContext) return 'Camera și microfonul merg doar pe o adresă sigură (https). Deschide platforma cu https://.';
  if (name === 'NotAllowedError') return 'Ai refuzat accesul la cameră sau microfon. Permite-l din setările browserului și încearcă din nou.';
  if (name === 'NotFoundError') return 'Nu am găsit o cameră sau un microfon pe acest dispozitiv.';
  if (name === 'NotReadableError') return 'Camera sau microfonul sunt folosite de altă aplicație.';
  return 'Nu am putut porni camera sau microfonul.';
}
