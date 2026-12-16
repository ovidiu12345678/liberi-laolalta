import { useEffect, useState } from 'react';
import { mediaBlob, upload, type AttachmentData, type User } from './api';
export const visibilityLabels = {public:'Public',friends:'Doar prieteni',private:'Doar eu'};
export const emojis=['😊','❤️','👍','😂','🎉','🤗','🙏','🌻','👏','🔥','😍','🤔','😢','💚','✨','🇷🇴'];
export function Logo() {return <a className="brand" href="#acasa"><svg viewBox="0 0 48 40" aria-hidden="true"><circle cx="17" cy="20" r="13"/><circle cx="31" cy="20" r="13"/></svg><span>Liberi <strong>laolaltă</strong></span></a>;}
export function Avatar({user}:{user:User}) {return <span className={'avatar theme-'+user.theme}>{user.avatar_id?<Attachment id={user.avatar_id} imageOnly/>:user.display_name.slice(0,2).toLocaleUpperCase('ro')}</span>;}
export function Attachment({id,data,imageOnly=false}:{id:string;data?:AttachmentData;imageOnly?:boolean}) {
  const [url,setUrl]=useState('');const [failed,setFailed]=useState(false);
  useEffect(()=>{let objectUrl='';let disposed=false;const controller=new AbortController();setFailed(false);setUrl('');mediaBlob(id,controller.signal).then(result=>{objectUrl=result;if(disposed)URL.revokeObjectURL(result);else setUrl(result);}).catch(()=>{if(!controller.signal.aborted)setFailed(true);});return()=>{disposed=true;controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};},[id]);
  if(failed)return <span className="muted">Fișier indisponibil</span>;
  if(!url)return <span className="muted">Se încarcă…</span>;
  if(imageOnly || data?.mime.startsWith('image/'))return <a href={url} target="_blank" rel="noreferrer" aria-label="Deschide imaginea"><img className="attachment-image" src={url} alt={data?.name||'Fotografie atașată'} loading="lazy"/></a>;
  return <a className="file-link" href={url} download={data?.name||'fisier'}>📎 {data?.name||'Descarcă fișierul'} <small>{data?Math.ceil(data.size/1024)+' KB':''}</small></a>;
}
export function UploadButton({onUploaded,onError,imagesOnly=false,disabled=false}:{onUploaded:(file:AttachmentData)=>void;onError:(message:string)=>void;imagesOnly?:boolean;disabled?:boolean}) {
 const [busy,setBusy]=useState(false);
 return <label className={'attach-button '+(busy||disabled?'disabled':'')}><span>{busy?'Se încarcă…':imagesOnly?'Adaugă o poză':'Atașează fișier'}</span><input aria-label={imagesOnly?'Încarcă fotografie':'Încarcă fișier'} type="file" disabled={busy||disabled} accept={imagesOnly?'.jpg,.jpeg,.png,.webp':'.jpg,.jpeg,.png,.webp,.pdf,.txt,.zip,.docx,.xlsx'} onChange={async event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;setBusy(true);try{onUploaded(await upload(file));}catch(error){onError((error as Error).message);}finally{setBusy(false);}}}/></label>;
}
export function EmojiPicker({onPick}:{onPick:(emoji:string)=>void}) {const [open,setOpen]=useState(false);return <div className="emoji-control"><button type="button" className="ghost" aria-label="Alege un emoji" aria-expanded={open} onClick={()=>setOpen(!open)}>😊 Emoji</button>{open&&<div className="emoji-grid" aria-label="Emojiuri">{emojis.map(emoji=><button type="button" key={emoji} onClick={()=>{onPick(emoji);setOpen(false);}}>{emoji}</button>)}</div>}</div>;}
export function ErrorNotice({message}:{message:string}){return message?<p role="alert" className="error-notice">{message}</p>:null;}
export function Empty({title,children}:{title:string;children?:React.ReactNode}){return <div className="empty"><span aria-hidden="true">✳</span><h3>{title}</h3>{children&&<p>{children}</p>}</div>;}
export function dateLabel(iso:string){return new Intl.DateTimeFormat('ro-RO',{dateStyle:'short',timeStyle:'short'}).format(new Date(iso));}
