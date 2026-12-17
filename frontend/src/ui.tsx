import { useEffect, useRef, useState, type ReactNode } from 'react';
import { mediaBlob, mediaLink, upload, type AttachmentData, type Post, type User } from './api';
import { Icon, type IconName } from './icons';

export const visibilityLabels: Record<Post['visibility'], string> = {public: 'Public', friends: 'Doar prieteni', private: 'Doar eu'};
export const visibilityIcons: Record<Post['visibility'], IconName> = {public: 'globe', friends: 'users', private: 'lock'};
export const emojis = ['😊','❤️','👍','😂','🎉','🤗','🙏','🌻','👏','🔥','😍','🤔','😢','💚','✨','🇷🇴'];

export function Logo({href = '#acasa'}: {href?: string}) {
  return (
    <a className="brand" href={href} aria-label="Liberi laolaltă — Acasă">
      <svg viewBox="0 0 48 40" aria-hidden="true"><circle cx="17" cy="20" r="13"/><circle cx="31" cy="20" r="13"/></svg>
      <span>Liberi <strong>laolaltă</strong></span>
    </a>
  );
}

/** Bandă decorativă inspirată de cusăturile de pe ie. */
export function Motif({className = ''}: {className?: string}) {
  return <div className={'motif ' + className} aria-hidden="true" />;
}

export function Avatar({user, size = 'md'}: {user: User; size?: 'sm' | 'md' | 'lg' | 'xl'}) {
  const initials = user.display_name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toLocaleUpperCase('ro');
  return (
    <span className={`avatar avatar-${size}`}>
      {user.avatar_id ? <Attachment id={user.avatar_id} imageOnly /> : initials}
    </span>
  );
}

export function PageHeader({eyebrow, title, children}: {eyebrow?: string; title: string; children?: ReactNode}) {
  return (
    <div className="page-header">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
      </div>
      {children && <div className="page-header-actions">{children}</div>}
    </div>
  );
}

/** Încarcă un fișier protejat (cu sesiunea) și îl oferă ca adresă locală. */
export function useMedia(id: string | null) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    setUrl('');
    if (!id) return;
    let objectUrl = '';
    let disposed = false;
    const controller = new AbortController();
    mediaBlob(id, controller.signal)
      .then(result => { objectUrl = result; if (disposed) URL.revokeObjectURL(result); else setUrl(result); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { disposed = true; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id]);
  return {url, failed};
}

/** Videoclip redat direct de pe server (cu adresă semnată), ca să pornească imediat și să se poată derula. */
export function VideoPlayer({id}: {id: string}) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setUrl(''); setFailed(false);
    mediaLink(id).then(value => { if (active) setUrl(value); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id]);
  if (failed) return <span className="muted small">Videoclip indisponibil</span>;
  if (!url) return <span className="media-loading" aria-label="Se încarcă videoclipul" />;
  return <video className="media-video" src={url} controls playsInline preload="metadata" />;
}

export function Attachment({id, data, imageOnly = false}: {id: string; data?: AttachmentData | null; imageOnly?: boolean}) {
  if (data?.mime.startsWith('video/')) return <VideoPlayer id={id} />;
  return <FileAttachment id={id} data={data || undefined} imageOnly={imageOnly} />;
}

function FileAttachment({id, data, imageOnly}: {id: string; data?: AttachmentData; imageOnly: boolean}) {
  const {url, failed} = useMedia(id);

  if (failed) return <span className="muted small">Fișier indisponibil</span>;
  if (!url) return <span className="media-loading" aria-label="Se încarcă" />;
  if (imageOnly || data?.mime.startsWith('image/')) {
    return (
      <a className="media-link" href={url} target="_blank" rel="noreferrer" aria-label="Deschide imaginea">
        <img className="media-image" src={url} alt={data?.name || 'Fotografie atașată'} loading="lazy" />
      </a>
    );
  }
  return (
    <a className="file-chip" href={url} download={data?.name || 'fisier'}>
      <Icon name="clip" size={18} /> <span>{data?.name || 'Descarcă fișierul'}</span>
      {data && <small>{Math.ceil(data.size / 1024)} KB</small>}
    </a>
  );
}

const imageTypes = '.jpg,.jpeg,.png,.webp';
const videoTypes = '.mp4,.m4v,.mov,.webm,video/mp4,video/quicktime,video/webm';

export function UploadButton({onUploaded, onError, imagesOnly = false, visual = false, disabled = false, text, icon, className = 'tool-button'}: {
  onUploaded: (file: AttachmentData) => void; onError: (message: string) => void; imagesOnly?: boolean; visual?: boolean; disabled?: boolean;
  text?: string; icon?: IconName; className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const label = text || (imagesOnly ? 'Adaugă o fotografie' : visual ? 'Adaugă o fotografie sau un videoclip' : 'Atașează un fișier');
  const accept = imagesOnly ? imageTypes : visual ? imageTypes + ',' + videoTypes : imageTypes + ',' + videoTypes + ',.pdf,.txt,.zip,.docx,.xlsx';
  return (
    <label className={className + (busy || disabled ? ' is-disabled' : '')} title={label}>
      <Icon name={icon || (imagesOnly || visual ? 'image' : 'clip')} />
      <span className="tool-label">{busy ? 'Se încarcă…' : text || (imagesOnly ? 'Fotografie' : visual ? 'Foto / video' : 'Fișier')}</span>
      <input
        className="sr-only" type="file" aria-label={label} disabled={busy || disabled}
        accept={accept}
        onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          setBusy(true);
          try { onUploaded(await upload(file)); } catch (error) { onError((error as Error).message); } finally { setBusy(false); }
        }}
      />
    </label>
  );
}

export function EmojiPicker({onPick}: {onPick: (emoji: string) => void}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', escape); };
  }, [open]);
  return (
    <div className="emoji" ref={root}>
      <button type="button" className="tool-button" aria-label="Alege un emoji" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="smile" /><span className="tool-label">Emoji</span>
      </button>
      {open && (
        <div className="emoji-popover" role="dialog" aria-label="Emojiuri">
          {emojis.map(emoji => <button type="button" key={emoji} onClick={() => { onPick(emoji); setOpen(false); }}>{emoji}</button>)}
        </div>
      )}
    </div>
  );
}

export function ErrorNotice({message}: {message: string}) {
  return message ? <p role="alert" className="notice notice-error">{message}</p> : null;
}

export function SuccessNotice({message}: {message: string}) {
  return <p role="status" className={message ? 'notice notice-success' : 'sr-only'}>{message}</p>;
}

export function Empty({title, children}: {title: string; children?: ReactNode}) {
  return (
    <div className="empty">
      <Motif className="motif-short" />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function dateLabel(iso: string) {
  return new Intl.DateTimeFormat('ro-RO', {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(iso));
}
