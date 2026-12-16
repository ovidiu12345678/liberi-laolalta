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

export type User = {id:number; username:string; display_name:string; bio:string; theme:string; avatar_id:string|null; is_admin?:boolean; email?:string|null};
export type AttachmentData = {id:string; name:string; mime:string; size:number};
export type Post = {id:number; body:string; visibility:'public'|'friends'|'private'; created_at:string; author:User; media_id:string|null; moderation_status:string};
export type Friend = {user:User; status:string; incoming:boolean};
export type Message = {id:number; sender_id:number; recipient_id:number; body:string; created_at:string; client_id:string; attachment:AttachmentData|null};
export type Notice = {id:number; text:string; kind:string; read:boolean; created_at:string};

export class ApiError extends Error {constructor(public status:number, message:string) { super(message); }}

export async function api<T>(path:string, options:RequestInit = {}):Promise<T> {
  if (!API) throw new Error('Comunitatea nu este încă disponibilă online. Înscrierea se deschide la lansare.');
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type','application/json');
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), 20000);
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

export async function upload(file:File):Promise<AttachmentData> {
  if (file.size > 10*1024*1024) throw new Error('Fișierul trebuie să aibă cel mult 10 MB.');
  const data = new FormData(); data.append('file',file);
  return api('/media',{method:'POST',body:data});
}

export async function mediaBlob(id:string, signal:AbortSignal) {
  const response = await fetch(API+'/media/'+encodeURIComponent(id),{headers:token?{Authorization:'Bearer '+token}:{},signal,cache:'no-store'});
  if (!response.ok) throw new Error('Fișier indisponibil.');
  return URL.createObjectURL(await response.blob());
}

export function socketUrl() {const url=new URL(API+'/chat/ws',location.href);url.protocol=url.protocol==='https:'?'wss:':'ws:';return url.href;}
