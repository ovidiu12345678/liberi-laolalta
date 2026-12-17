export const API = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? '/api/v1' : '');
export const apiConfigured = Boolean(API);

const SESSION_KEY = 'liberi.session';
let token = readStoredToken();

// Sesiunea rămâne în tab (supraviețuiește unui refresh), nu după închiderea browserului.
function readStoredToken() {
  try { return sessionStorage.getItem(SESSION_KEY) || ''; } catch { return ''; }
}

export function setToken(value: string) {
  token = value;
  try {
    if (value) sessionStorage.setItem(SESSION_KEY, value);
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* stocare indisponibilă: sesiunea rămâne doar în memorie */ }
}
export function getToken() { return token; }

export type User = {id:number; username:string; display_name:string; bio:string; theme:string; avatar_id:string|null; cover_id:string|null; city:string; country:string; is_admin?:boolean; email?:string|null};
// Profilul complet. Contactul și data nașterii sunt goale dacă cel care privește nu are voie să le vadă.
export type ProfileDetails = User & {education:string; occupation:string; birth_date:string|null; phone:string; contact_email:string; website:string; contact_visible:boolean; contact_visibility?:'public'|'friends'|'private'; email_verified?:boolean; gender?:''|'f'|'m'; personalized_ads?:boolean};
export type AttachmentData = {id:string; name:string; mime:string; size:number};
export type Post = {id:number; body:string; visibility:'public'|'friends'|'private'; created_at:string; author:User; media_id:string|null; attachment:AttachmentData|null; moderation_status:string; likes:number; comments:number; liked:boolean; saved:boolean; reaction:string|null; top_reactions:string[]; topics:string[]; reasons:string[]};
export type Comment = {id:number; body:string; created_at:string; author:User; can_delete:boolean};
export type LiveStream = {id:number; title:string; visibility:'public'|'friends'; started_at:string; host:User; viewers:number};
export type Friend = {user:User; status:string; incoming:boolean};
export type Message = {id:number; sender_id:number; recipient_id:number; body:string; created_at:string; client_id:string; attachment:AttachmentData|null};
export type Notice = {id:number; text:string; kind:string; read:boolean; created_at:string};
export type Conversation = {user:User; unread:number; last_message:{id:number; body:string; created_at:string; from_me:boolean} | null};

export class ApiError extends Error {constructor(public status:number, message:string) { super(message); }}

export async function api<T>(path:string, options:RequestInit = {}, timeout = 20000):Promise<T> {
  if (!API) throw new Error('Comunitatea nu este încă disponibilă online. Înscrierea se deschide la lansare.');
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type','application/json');
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), timeout);
  try {
    const response = await fetch(API+path, {...options,headers,signal:controller.signal,cache:'no-store'});
    if (!response.ok) {
      const body = await response.json().catch(()=>({}));
      const text = typeof body.detail === 'string' ? body.detail
        : Array.isArray(body.detail) ? body.detail.map((d:{msg:string})=>d.msg.replace(/^Value error, /,'')).join(' ')
        : 'Verifică datele introduse și încearcă din nou.';
      if (response.status === 401 && token) {setToken(''); window.dispatchEvent(new Event('session-expired'));}
      throw new ApiError(response.status,text);
    }
    return response.status === 204 ? undefined as T : await response.json();
  } catch(error) {
    if (error instanceof ApiError) throw error;
    throw new Error('Nu am putut contacta comunitatea. Verifică dacă serverul local este pornit.');
  } finally {clearTimeout(timer);}
}

export const isVideoFile = (name:string) => /\.(mp4|m4v|mov|webm)$/i.test(name);

export async function upload(file:File):Promise<AttachmentData> {
  if (isVideoFile(file.name) && file.size > 50*1024*1024) throw new Error('Videoclipul trebuie să aibă cel mult 50 MB.');
  if (!isVideoFile(file.name) && file.size > 10*1024*1024) throw new Error('Fișierul trebuie să aibă cel mult 10 MB.');
  const data = new FormData(); data.append('file',file);
  return api('/media',{method:'POST',body:data}, 5*60*1000);
}

export async function mediaBlob(id:string, signal:AbortSignal) {
  const response = await fetch(API+'/media/'+encodeURIComponent(id),{headers:token?{Authorization:'Bearer '+token}:{},signal,cache:'no-store'});
  if (!response.ok) throw new Error('Fișier indisponibil.');
  return URL.createObjectURL(await response.blob());
}

/** Adresă semnată (15 minute) pentru <video>, ca browserul să poată derula videoclipul fără să-l descarce întreg. */
export async function mediaLink(id:string) {
  const result = await api<{path:string; mime:string}>('/media/'+encodeURIComponent(id)+'/link');
  return new URL(API+result.path, location.href).href;
}

export function socketUrl() {const url=new URL(API+'/chat/ws',location.href);url.protocol=url.protocol==='https:'?'wss:':'ws:';return url.href;}
