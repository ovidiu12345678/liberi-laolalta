import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

export type ReactionKind = 'like' | 'love' | 'care' | 'haha' | 'wow' | 'sad' | 'angry';
export const reactions: {kind: ReactionKind; emoji: string; label: string}[] = [
  {kind: 'like', emoji: '👍', label: 'Îmi place'}, {kind: 'love', emoji: '❤️', label: 'Ador'}, {kind: 'care', emoji: '🥰', label: 'Te susțin'},
  {kind: 'haha', emoji: '😂', label: 'Haha'}, {kind: 'wow', emoji: '😮', label: 'Wow'}, {kind: 'sad', emoji: '😢', label: 'Trist'}, {kind: 'angry', emoji: '😡', label: 'Furios'},
];
export const reactionOf = (kind: string | null) => reactions.find(item => item.kind === kind);

const LONG_PRESS = 450;
const HOVER_OPEN = 550;

/**
 * Butonul de reacție, ca la Facebook: apăsare scurtă = „Îmi place” (sau scoate reacția);
 * ținut apăsat (telefon) sau mouse-ul ținut deasupra (calculator) = bara cu emoji-uri. Săgeata sus o deschide de la tastatură.
 */
export function ReactionButton({current, onToggle, onPick}: {current: string | null; onToggle: () => void; onPick: (kind: ReactionKind) => void}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const firstOption = useRef<HTMLButtonElement>(null);
  const chosen = reactionOf(current);

  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const show = (focus = false) => { clear(); if (closer.current) clearTimeout(closer.current); setOpen(true); if (focus) setTimeout(() => firstOption.current?.focus(), 0); };

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  useEffect(() => () => { clear(); if (closer.current) clearTimeout(closer.current); }, []);

  return (
    <div className="reaction-wrap" ref={root}
      onPointerEnter={event => { if (event.pointerType !== 'mouse') return; clear(); if (closer.current) clearTimeout(closer.current); timer.current = setTimeout(() => setOpen(true), HOVER_OPEN); }}
      onPointerLeave={event => { if (event.pointerType !== 'mouse') return; clear(); closer.current = setTimeout(() => setOpen(false), 350); }}>
      {open && (
        <div className="reaction-picker" role="menu" aria-label="Alege o reacție">
          {reactions.map((item, index) => (
            <button key={item.kind} ref={index === 0 ? firstOption : undefined} type="button" role="menuitemradio" aria-checked={current === item.kind}
              className={'reaction-option' + (current === item.kind ? ' is-current' : '')} style={{animationDelay: index * 25 + 'ms'}}
              aria-label={item.label} title={item.label}
              onClick={() => { setOpen(false); onPick(item.kind); }}
              onKeyDown={event => {
                const buttons = [...(event.currentTarget.parentElement?.querySelectorAll('button') || [])];
                const at = buttons.indexOf(event.currentTarget);
                if (event.key === 'ArrowRight') { event.preventDefault(); buttons[(at + 1) % buttons.length]?.focus(); }
                if (event.key === 'ArrowLeft') { event.preventDefault(); buttons[(at - 1 + buttons.length) % buttons.length]?.focus(); }
              }}>
              <span aria-hidden="true">{item.emoji}</span>
              <span className="reaction-name">{item.label}</span>
            </button>
          ))}
        </div>
      )}
      <button type="button" className={'engage-button reaction-button' + (chosen ? ' is-reacted is-' + chosen.kind : '')} aria-pressed={Boolean(chosen)} aria-haspopup="menu"
        aria-label={chosen ? `Reacția ta: ${chosen.label}. Apasă ca s-o scoți, ține apăsat ca s-o schimbi.` : 'Îmi place. Ține apăsat pentru alte reacții.'}
        onPointerDown={event => {
          if (event.pointerType === 'mouse' && event.button !== 0) return;
          longPressed.current = false; clear();
          timer.current = setTimeout(() => { longPressed.current = true; show(); if ('vibrate' in navigator) navigator.vibrate(15); }, LONG_PRESS);
        }}
        onPointerUp={clear} onPointerCancel={clear}
        onContextMenu={event => event.preventDefault()}
        onClick={() => { if (longPressed.current) { longPressed.current = false; return; } clear(); setOpen(false); onToggle(); }}
        onKeyDown={event => { if (event.key === 'ArrowUp') { event.preventDefault(); show(true); } }}>
        {chosen ? <span className="reaction-emoji" aria-hidden="true">{chosen.emoji}</span> : <Icon name="heart" size={20} />}
        {chosen ? chosen.label : 'Îmi place'}
      </button>
    </div>
  );
}

/** Rezumatul reacțiilor: cele mai folosite emoji-uri și totalul. */
export function ReactionSummary({top, total}: {top: string[]; total: number}) {
  const emojis = top.map(kind => reactionOf(kind)).filter(Boolean);
  return (
    <span className="reaction-summary" aria-label={`${total} ${total === 1 ? 'reacție' : 'reacții'}: ${emojis.map(item => item!.label).join(', ')}`}>
      <span className="reaction-stack" aria-hidden="true">{emojis.map(item => <span key={item!.kind}>{item!.emoji}</span>)}</span>
      {total}
    </span>
  );
}
