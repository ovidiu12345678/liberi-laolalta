import { API, getToken } from './api';

/**
 * Semnalele implicite, ca la marile rețele: cât stă o postare pe ecran și cât din video se vede.
 * Se adună local și se trimit în pachete (la 10 secunde și când pleci de pe pagină).
 */
const pending = new Map<number, {dwell: number; video: number}>();

function entry(postId: number) {
  let item = pending.get(postId);
  if (!item) { item = {dwell: 0, video: 0}; pending.set(postId, item); }
  return item;
}

export function trackDwell(postId: number, ms: number) {
  if (ms >= 300) entry(postId).dwell += Math.round(ms);
}

export function trackVideo(postId: number, percent: number) {
  const item = entry(postId);
  item.video = Math.max(item.video, Math.min(100, Math.round(percent)));
}

export function flushSignals(leaving = false) {
  if (!pending.size || !API || !getToken()) return;
  const items = [...pending].slice(0, 50).map(([post_id, value]) => ({post_id, dwell_ms: Math.min(value.dwell, 600000), video_pct: value.video}));
  items.forEach(item => pending.delete(item.post_id));
  // keepalive: cererea pleacă și dacă pagina se închide.
  fetch(API + '/signals', {method: 'POST', keepalive: leaving, headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + getToken()}, body: JSON.stringify({items})})
    .catch(() => { /* un semnal pierdut nu contează */ });
}

setInterval(() => flushSignals(), 10000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSignals(true); });
window.addEventListener('pagehide', () => flushSignals(true));

/** Urmărește o postare: timpul cât e vizibilă cel puțin pe jumătate și progresul oricărui video din ea. */
export function observePost(element: HTMLElement, postId: number) {
  let since = 0;
  const stop = () => { if (since) { trackDwell(postId, performance.now() - since); since = 0; } };
  const observer = new IntersectionObserver(([item]) => {
    if (item.isIntersecting && document.visibilityState === 'visible') since = performance.now();
    else stop();
  }, {threshold: 0.5});
  observer.observe(element);
  const onHidden = () => { if (document.visibilityState === 'hidden') stop(); };
  document.addEventListener('visibilitychange', onHidden);
  // „timeupdate” nu urcă prin pagină, dar ajunge la părinți în faza de captură.
  const onVideo = (event: Event) => {
    const video = event.target as HTMLVideoElement;
    if (video.duration > 0) trackVideo(postId, video.currentTime / video.duration * 100);
  };
  element.addEventListener('timeupdate', onVideo, true);
  return () => { stop(); observer.disconnect(); document.removeEventListener('visibilitychange', onHidden); element.removeEventListener('timeupdate', onVideo, true); };
}
