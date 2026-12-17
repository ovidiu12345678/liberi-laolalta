import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { User } from './api';
import { ludoAudio } from './ludoAudio';

/* „Nu te supăra, frate” — tabla, pionii și zarul. Regulile și zarul sunt pe server; aici doar desenăm și trimitem alegerile. */

type Seat = {id: number; name: string; away: boolean} | null;
export type LudoState = {
  status: 'lobby' | 'playing' | 'finished'; theme: string; seats: Seat[]; pawns: number[][]; turn: number; phase: 'roll' | 'move';
  dice: number | null; legal: number[]; tries: number; winner: number | null; move_id: number; deadline: number; log: string[];
  last: {seat: number; pawn?: number; from?: number; to?: number; roll?: number; captured?: {seat: number; pawn: number} | null} | null;
};

type Theme = {name: string; icon: string; sky: [string, string]; board: string; cell: string; line: string; ink: string; players: [string, string, string, string];
  pawns: [string, string, string, string]; decor: string[]; center: string};

export const THEMES: Record<string, Theme> = {
  tropical: {name: 'Tropical', icon: '🏝️', sky: ['#0f766e', '#2dd4bf'], board: '#fdf0c8', cell: '#fffaf0', line: '#d6a24a', ink: '#5b3b0a',
    players: ['#f43f5e', '#0284c7', '#16a34a', '#f59e0b'], pawns: ['🦜', '🐠', '🌴', '🍍'], decor: ['🌺', '🌴', '🥥', '🍹', '🐚', '🦩', '🌴', '🌺'], center: '🏝️'},
  padure: {name: 'Pădure', icon: '🌲', sky: ['#14532d', '#4d7c0f'], board: '#ecfccb', cell: '#f7fee7', line: '#65a30d', ink: '#1a2e05',
    players: ['#dc2626', '#2563eb', '#15803d', '#ca8a04'], pawns: ['🍄', '🦉', '🌲', '🦊'], decor: ['🌲', '🍄', '🦔', '🌿', '🦌', '🍂', '🐿️', '🌲'], center: '🌳'},
  primavara: {name: 'Primăvară', icon: '🌷', sky: ['#f472b6', '#86efac'], board: '#fdf2f8', cell: '#ffffff', line: '#f9a8d4', ink: '#831843',
    players: ['#e11d48', '#7c3aed', '#16a34a', '#eab308'], pawns: ['🌷', '🦋', '🌿', '🐝'], decor: ['🌸', '🌷', '🐝', '🦋', '🌼', '🐞', '🌸', '🌱'], center: '🌸'},
  vara: {name: 'Vară', icon: '☀️', sky: ['#facc15', '#fb923c'], board: '#fffbeb', cell: '#ffffff', line: '#fbbf24', ink: '#7c2d12',
    players: ['#ef4444', '#0ea5e9', '#22c55e', '#f97316'], pawns: ['🍉', '🐬', '🌻', '🍦'], decor: ['☀️', '🍉', '🍦', '🏖️', '🌻', '🕶️', '⛱️', '🍓'], center: '☀️'},
  toamna: {name: 'Toamnă', icon: '🍁', sky: ['#9a3412', '#d97706'], board: '#fff7ed', cell: '#fffbf5', line: '#ea8c3a', ink: '#431407',
    players: ['#b91c1c', '#1d4ed8', '#4d7c0f', '#ca8a04'], pawns: ['🍎', '🍇', '🌰', '🎃'], decor: ['🍂', '🍁', '🎃', '🌰', '🍄', '🍎', '🍂', '🦔'], center: '🍁'},
  iarna: {name: 'Iarnă', icon: '⛄', sky: ['#1e3a8a', '#7dd3fc'], board: '#f0f9ff', cell: '#ffffff', line: '#93c5fd', ink: '#0c4a6e',
    players: ['#e11d48', '#2563eb', '#059669', '#d97706'], pawns: ['🧣', '❄️', '🌲', '⭐'], decor: ['❄️', '⛄', '🌨️', '🧤', '🦌', '❄️', '🏔️', '☃️'], center: '⛄'},
  craciun: {name: 'Crăciun', icon: '🎄', sky: ['#7f1d1d', '#166534'], board: '#fffaf0', cell: '#ffffff', line: '#d4a017', ink: '#7f1d1d',
    players: ['#dc2626', '#1d4ed8', '#15803d', '#d4a017'], pawns: ['🎅', '🎁', '🎄', '⭐'], decor: ['🎄', '🎁', '⭐', '🔔', '🍪', '🦌', '🕯️', '❄️'], center: '🎄'},
  paste: {name: 'Paște', icon: '🐣', sky: ['#a78bfa', '#fde68a'], board: '#fefce8', cell: '#ffffff', line: '#c4b5fd', ink: '#4c1d95',
    players: ['#e11d48', '#6d28d9', '#16a34a', '#eab308'], pawns: ['🥚', '🐰', '🌷', '🐣'], decor: ['🥚', '🐣', '🐰', '🌷', '🐑', '🌼', '🥚', '🕊️'], center: '🐣'},
  revelion: {name: 'Revelion', icon: '🎆', sky: ['#0f172a', '#6b21a8'], board: '#1e1b4b', cell: '#2e2a6e', line: '#a78bfa', ink: '#ede9fe',
    players: ['#fb7185', '#38bdf8', '#4ade80', '#facc15'], pawns: ['🥂', '🎉', '✨', '🎆'], decor: ['🎆', '🥂', '🎉', '✨', '🕛', '🎇', '🍾', '✨'], center: '🎆'},
  ocean: {name: 'Ocean', icon: '🌊', sky: ['#075985', '#22d3ee'], board: '#ecfeff', cell: '#ffffff', line: '#67e8f9', ink: '#164e63',
    players: ['#f43f5e', '#1d4ed8', '#0d9488', '#f59e0b'], pawns: ['🦀', '🐙', '🐢', '🐠'], decor: ['🐠', '🐙', '🐚', '🐬', '🌊', '🦀', '🐳', '⚓'], center: '🌊'},
  folclor: {name: 'Folclor', icon: '🌻', sky: ['#7f1d1d', '#b45309'], board: '#fffbf5', cell: '#ffffff', line: '#b91c1c', ink: '#450a0a',
    players: ['#b91c1c', '#1e3a8a', '#166534', '#b45309'], pawns: ['🌹', '🐓', '🌿', '🌻'], decor: ['🌻', '🐓', '🏺', '🌾', '🧶', '🌹', '🌾', '🏺'], center: '✿'},
  noapte: {name: 'Noapte', icon: '🌙', sky: ['#020617', '#312e81'], board: '#0b1026', cell: '#1e293b', line: '#64748b', ink: '#e2e8f0',
    players: ['#f472b6', '#60a5fa', '#34d399', '#fbbf24'], pawns: ['☄️', '🪐', '🌍', '⭐'], decor: ['⭐', '🌙', '✨', '🪐', '☄️', '🌟', '✨', '🌌'], center: '🌙'},
  dulciuri: {name: 'Dulciuri', icon: '🍭', sky: ['#f472b6', '#a78bfa'], board: '#fff1f2', cell: '#ffffff', line: '#f9a8d4', ink: '#831843',
    players: ['#e11d48', '#7c3aed', '#10b981', '#f59e0b'], pawns: ['🍓', '🫐', '🍏', '🍯'], decor: ['🍭', '🍬', '🧁', '🍩', '🍫', '🍰', '🍪', '🍬'], center: '🍰'},
};
export const COLOR_NAMES = ['Roșu', 'Albastru', 'Verde', 'Galben'];

// Traseul comun de 40 de căsuțe pe o grilă 11×11, în sensul acelor de ceasornic (aceeași ordine ca pe server).
const TRACK: [number, number][] = [
  [0, 4], [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [4, 1], [4, 0], [5, 0],
  [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [7, 4], [8, 4], [9, 4], [10, 4], [10, 5],
  [10, 6], [9, 6], [8, 6], [7, 6], [6, 6], [6, 7], [6, 8], [6, 9], [6, 10], [5, 10],
  [4, 10], [4, 9], [4, 8], [4, 7], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 5],
];
const LANES: [number, number][][] = [
  [[1, 5], [2, 5], [3, 5], [4, 5]], [[5, 1], [5, 2], [5, 3], [5, 4]], [[9, 5], [8, 5], [7, 5], [6, 5]], [[5, 9], [5, 8], [5, 7], [5, 6]],
];
const HOMES: [number, number][][] = [
  [[0.5, 0.5], [1.5, 0.5], [0.5, 1.5], [1.5, 1.5]], [[8.5, 0.5], [9.5, 0.5], [8.5, 1.5], [9.5, 1.5]],
  [[8.5, 8.5], [9.5, 8.5], [8.5, 9.5], [9.5, 9.5]], [[0.5, 8.5], [1.5, 8.5], [0.5, 9.5], [1.5, 9.5]],
];
// Steluțele: locuri sigure (aceleași poziții ca pe server).
const SAFE = new Set([8, 18, 28, 38]);
const STAR = 'M0,-3.6 L1.06,-1.15 L3.42,-1.11 L1.71,0.56 L2.12,2.91 L0,1.8 L-2.12,2.91 L-1.71,0.56 L-3.42,-1.11 L-1.06,-1.15 Z';
const DECOR_SPOTS: [number, number][] = [[2.9, 1.2], [1.2, 2.9], [8, 2.9], [9.8, 2.9], [2.9, 8.1], [1.2, 7.8], [8.1, 8.1], [8.3, 9.9]];
const centerOf = ([x, y]: [number, number]) => [x * 10 + 5, y * 10 + 5] as const;

function spot(seat: number, pawn: number, step: number): readonly [number, number] {
  if (step < 0) return [HOMES[seat][pawn][0] * 10 + 5, HOMES[seat][pawn][1] * 10 + 5];
  if (step < 40) return centerOf(TRACK[(seat * 10 + step) % 40]);
  return centerOf(LANES[seat][step - 40]);
}

/** Pașii intermediari ai unei mutări, ca pionul să meargă pe traseu, nu în linie dreaptă peste tablă. */
function path(from: number, to: number) {
  if (from < 0) return [0];
  return Array.from({length: Math.max(0, to - from)}, (_, index) => from + index + 1);
}

const FACES: Record<number, string> = {1: 'rotateX(0deg) rotateY(0deg)', 2: 'rotateY(-90deg)', 3: 'rotateX(-90deg)', 4: 'rotateX(90deg)', 5: 'rotateY(90deg)', 6: 'rotateY(180deg)'};
const PIPS: Record<number, number[]> = {1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]};

function Dice({value, rolling, active, color, onRoll}: {value: number; rolling: boolean; active: boolean; color: string; onRoll: () => void}) {
  return (
    <button type="button" className={'dice-button' + (active ? ' is-active' : '')} disabled={!active} onClick={onRoll}
      aria-label={active ? 'Dă cu zarul' : `Zarul arată ${value}`} style={{'--dice-glow': color} as CSSProperties}>
      <span className={'dice' + (rolling ? ' is-rolling' : '')} style={{transform: rolling ? undefined : FACES[value]}}>
        {[1, 6, 2, 5, 3, 4].map(face => (
          <span key={face} className={'dice-face face-' + face}>
            {Array.from({length: 9}, (_, index) => <i key={index} className={PIPS[face].includes(index) ? 'pip' : ''} />)}
          </span>
        ))}
      </span>
    </button>
  );
}

function Board({game, theme, display, mySeat, onPawn}: {game: LudoState; theme: Theme; display: number[][]; mySeat: number | null; onPawn: (pawn: number) => void}) {
  const id = useMemo(() => 'ludo' + Math.random().toString(36).slice(2, 8), []);
  const canMove = game.status === 'playing' && game.phase === 'move' && mySeat === game.turn;
  return (
    <svg className="ludo-board" viewBox="-4 -4 118 118" role="img" aria-label={`Tabla de joc, tema ${theme.name}`}>
      <defs>
        <linearGradient id={id + 'sky'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={theme.sky[0]} /><stop offset="1" stopColor={theme.sky[1]} /></linearGradient>
        {theme.players.map((color, seat) => (
          <radialGradient key={seat} id={`${id}p${seat}`} cx="0.35" cy="0.3" r="0.75">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" /><stop offset="0.25" stopColor={color} /><stop offset="1" stopColor={color} stopOpacity="0.85" />
          </radialGradient>
        ))}
        <filter id={id + 'shadow'} x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0.8" stdDeviation="0.8" floodOpacity="0.35" /></filter>
      </defs>
      <rect x="-4" y="-4" width="118" height="118" rx="9" fill={`url(#${id}sky)`} />
      <rect x="-1" y="-1" width="112" height="112" rx="7" fill={theme.board} opacity="0.96" filter={`url(#${id}shadow)`} />
      {theme.decor.map((emoji, index) => (
        <text key={index} x={DECOR_SPOTS[index][0] * 10} y={DECOR_SPOTS[index][1] * 10} fontSize="7" textAnchor="middle" dominantBaseline="central" opacity="0.9" className="ludo-decor">{emoji}</text>
      ))}
      {/* Casele jucătorilor */}
      {HOMES.map((spots, seat) => {
        const [x, y] = [Math.min(...spots.map(item => item[0])) * 10 - 1, Math.min(...spots.map(item => item[1])) * 10 - 1];
        const empty = !game.seats[seat];
        return (
          <g key={seat} opacity={empty ? 0.35 : 1}>
            <rect x={x} y={y} width="22" height="22" rx="5" fill={theme.players[seat]} opacity="0.22" stroke={theme.players[seat]} strokeWidth="0.8" />
            {spots.map(([sx, sy], index) => <circle key={index} cx={sx * 10 + 5} cy={sy * 10 + 5} r="3.9" fill={theme.cell} stroke={theme.players[seat]} strokeWidth="0.7" />)}
          </g>
        );
      })}
      {/* Traseul, startul fiecăruia și căsuțele de final */}
      {TRACK.map((cell, index) => {
        const start = index % 10 === 0 ? index / 10 : -1;
        const [cx, cy] = centerOf(cell);
        return (
          <g key={index}>
            <circle cx={cx} cy={cy} r="4.3" fill={start >= 0 ? theme.players[start] : theme.cell} stroke={start >= 0 ? theme.players[start] : theme.line} strokeWidth="0.6" />
            {start >= 0 && <text x={cx} y={cy} fontSize="3.6" textAnchor="middle" dominantBaseline="central" fill="#fff" fontWeight="700">➜</text>}
            {SAFE.has(index) && (
              <g transform={`translate(${cx} ${cy})`} className="ludo-star">
                <title>Steluță: aici nu poți fi trimis acasă</title>
                <circle r="4.3" fill="#fde68a" opacity="0.55" />
                <path d={STAR} fill="#f59e0b" stroke="#b45309" strokeWidth="0.35" strokeLinejoin="round" />
              </g>
            )}
          </g>
        );
      })}
      {LANES.map((lane, seat) => lane.map((cell, index) => {
        const [cx, cy] = centerOf(cell);
        return <circle key={`${seat}-${index}`} cx={cx} cy={cy} r="4.3" fill={theme.players[seat]} opacity={0.35 + index * 0.15} stroke={theme.players[seat]} strokeWidth="0.6" />;
      }))}
      <circle cx="55" cy="55" r="4.6" fill={theme.cell} stroke={theme.line} strokeWidth="0.6" />
      <text x="55" y="55.5" fontSize="6.4" textAnchor="middle" dominantBaseline="central" fill={theme.ink} className="ludo-center">{theme.center}</text>
      {/* Pionii */}
      {display.map((pawns, seat) => !game.seats[seat] ? null : pawns.map((step, pawn) => {
        const [baseX, baseY] = spot(seat, pawn, step);
        // Mai mulți pioni pe aceeași steluță: îi așezăm ușor decalat, ca să se vadă toți.
        const together = step >= 0 && step < 40 ? display.flatMap((row, other) => game.seats[other] ? row.map((value, index) => ({other, index, value})) : [])
          .filter(item => item.value >= 0 && item.value < 40 && (item.other * 10 + item.value) % 40 === (seat * 10 + step) % 40) : [];
        const order = together.findIndex(item => item.other === seat && item.index === pawn);
        const shift = together.length > 1 ? (order - (together.length - 1) / 2) * 2.6 : 0;
        const [x, y] = [baseX + shift, baseY - Math.abs(shift) * 0.4];
        const selectable = canMove && seat === mySeat && (game.legal.includes(pawn) || (step < 0 && game.legal.some(index => game.pawns[seat][index] < 0)));
        return (
          <g key={`${seat}-${pawn}`} className={'ludo-pawn' + (selectable ? ' is-selectable' : '') + (seat === game.turn && game.status === 'playing' ? ' is-turn' : '')}
            style={{transform: `translate(${x}px, ${y}px)`}} onClick={selectable ? () => onPawn(pawn) : undefined}
            role={selectable ? 'button' : undefined} tabIndex={selectable ? 0 : undefined}
            aria-label={selectable ? `Mută pionul ${pawn + 1} (${COLOR_NAMES[seat]})` : undefined}
            onKeyDown={selectable ? event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPawn(pawn); } } : undefined}>
            {selectable && <circle r="5" className="ludo-pulse" fill="none" stroke={theme.players[seat]} strokeWidth="1" />}
            <ellipse cx="0" cy="3.1" rx="3.1" ry="1.1" fill="#000" opacity="0.22" />
            <circle r="3.5" fill={`url(#${id}p${seat})`} stroke="#fff" strokeWidth="0.7" />
            <text y="0.2" fontSize="3.4" textAnchor="middle" dominantBaseline="central">{theme.pawns[seat]}</text>
          </g>
        );
      }))}
    </svg>
  );
}

/** Panoul jocului din live: masa (locuri), tabla, zarul, jurnalul și comenzile gazdei. */
export default function LudoPanel({game, me, isHost, send}: {game: LudoState; me: User; isHost: boolean; send: (data: object) => void}) {
  const [personalTheme, setPersonalTheme] = useState<string>(() => { try { return localStorage.getItem('liberi.ludo-theme') || ''; } catch { return ''; } });
  const themeKey = THEMES[personalTheme || game.theme] ? personalTheme || game.theme : 'tropical';
  const theme = THEMES[themeKey];
  const [musicOn, setMusicOn] = useState(ludoAudio.musicOn);
  const [sfxOn, setSfxOn] = useState(ludoAudio.sfxOn);
  // Muzica urmează tema pe care o vezi; se oprește când jocul se închide.
  useEffect(() => { ludoAudio.setTheme(themeKey); }, [themeKey]);
  useEffect(() => () => ludoAudio.stop(), []);
  const mySeat = game.seats.findIndex(seat => seat?.id === me.id);
  const seat = mySeat >= 0 ? mySeat : null;
  const [display, setDisplay] = useState(game.pawns);
  const [rolling, setRolling] = useState(false);
  const [now, setNow] = useState(Date.now());
  const lastMove = useRef(game.move_id);
  const lastRoll = useRef<string>('');
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const panel = useRef<HTMLElement>(null);
  const [full, setFull] = useState(false);

  // Ecran complet: API-ul browserului unde există; pe iPhone (fără ecran complet pentru elemente) jocul acoperă toată pagina.
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === panel.current || (!document.fullscreenElement && panel.current?.dataset.fallback === 'on'));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  useEffect(() => {
    if (!full || document.fullscreenElement) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') toggleFull(); };
    document.addEventListener('keydown', escape);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', escape); document.body.style.overflow = ''; };
  }, [full]);

  async function toggleFull() {
    const element = panel.current;
    if (!element) return;
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => {}); return; }
    if (element.dataset.fallback === 'on') { element.dataset.fallback = ''; setFull(false); return; }
    if (document.fullscreenEnabled && element.requestFullscreen) {
      try { await element.requestFullscreen({navigationUI: 'hide'}); return; } catch { /* trecem la varianta pe toată pagina */ }
    }
    element.dataset.fallback = 'on';
    setFull(true);
  }

  // Animația: zarul se rostogolește, apoi pionul merge pas cu pas; pionul scos ajunge acasă la final.
  useEffect(() => {
    const last = game.last;
    const rollKey = last?.roll ? `${game.move_id}-${last.seat}-${last.roll}` : '';
    timers.current.forEach(clearTimeout); timers.current = [];
    if (rollKey && rollKey !== lastRoll.current && last?.pawn === undefined) {
      lastRoll.current = rollKey;
      setRolling(true); ludoAudio.dice();
      timers.current.push(setTimeout(() => setRolling(false), 650));
    }
    if (last && last.pawn !== undefined && last.from !== undefined && last.to !== undefined && game.move_id !== lastMove.current) {
      const steps = path(last.from, last.to);
      const base = display.map(row => [...row]);
      steps.forEach((step, index) => {
        timers.current.push(setTimeout(() => {
          base[last.seat][last.pawn!] = step;
          ludoAudio.stepTick(index);
          setDisplay(base.map(row => [...row]));
        }, 140 * (index + 1)));
      });
      timers.current.push(setTimeout(() => {
        setDisplay(game.pawns);
        if (last.captured) ludoAudio.capture();
        else if (last.to! < 40 && SAFE.has((last.seat * 10 + last.to!) % 40)) ludoAudio.star();
      }, 140 * (steps.length + 1)));
    } else {
      setDisplay(game.pawns);
    }
    lastMove.current = game.move_id;
    return () => { timers.current.forEach(clearTimeout); };
  }, [game.move_id]);

  useEffect(() => {
    if (game.status !== 'playing') return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [game.status]);

  const left = Math.max(0, Math.ceil((game.deadline - now) / 1000));
  const players = game.seats.filter(Boolean).length;
  const myTurn = game.status === 'playing' && seat === game.turn;
  const wasMyTurn = useRef(false);
  useEffect(() => {
    const now = myTurn && game.phase === 'roll';
    if (now && !wasMyTurn.current) ludoAudio.yourTurn();
    wasMyTurn.current = myTurn;
  }, [myTurn, game.phase]);
  const announcedWin = useRef<number | null>(null);
  useEffect(() => {
    if (game.status === 'finished' && game.winner !== null && announcedWin.current !== game.move_id) { announcedWin.current = game.move_id; ludoAudio.win(); }
  }, [game.status, game.winner, game.move_id]);
  const action = (name: string, extra: object = {}) => send({type: 'live-ludo', action: name, ...extra});
  const host = (name: string, extra: object = {}) => send({type: 'live-game', action: name, ...extra});

  function choose(pawn: number) {
    // Orice pion din casă e la fel: trimitem pionul din casă acceptat de server.
    const target = game.pawns[game.turn][pawn] < 0 ? game.legal.find(index => game.pawns[game.turn][index] < 0) ?? pawn : pawn;
    action('move', {pawn: target});
  }

  function pickPersonal(value: string) {
    setPersonalTheme(value);
    try { if (value) localStorage.setItem('liberi.ludo-theme', value); else localStorage.removeItem('liberi.ludo-theme'); } catch { /* opțional */ }
  }

  return (
    <section ref={panel} onPointerDownCapture={() => ludoAudio.unlock()} onKeyDownCapture={() => ludoAudio.unlock()} className={'ludo' + (full ? ' is-full' : '')} style={{'--ludo-a': theme.sky[0], '--ludo-b': theme.sky[1]} as CSSProperties} aria-label="Nu te supăra, frate">
      <header className="ludo-head">
        <h2>🎲 Nu te supăra, frate</h2>
        <button type="button" className="ludo-sound-button" aria-pressed={musicOn} onClick={() => setMusicOn(ludoAudio.toggleMusic())}
          title={musicOn ? 'Oprește muzica' : 'Pornește muzica'} aria-label={musicOn ? 'Oprește muzica' : 'Pornește muzica'}>
          <span aria-hidden="true">{musicOn ? '🎵' : '🔕'}</span>
        </button>
        <button type="button" className="ludo-sound-button" aria-pressed={sfxOn} onClick={() => { const on = ludoAudio.toggleSfx(); setSfxOn(on); if (on) { ludoAudio.unlock(); ludoAudio.stepTick(); } }}
          title={sfxOn ? 'Oprește sunetele jocului' : 'Pornește sunetele jocului'} aria-label={sfxOn ? 'Oprește sunetele jocului' : 'Pornește sunetele jocului'}>
          <span aria-hidden="true">{sfxOn ? '🔊' : '🔇'}</span>
        </button>
        <button type="button" className="ludo-full-button" onClick={toggleFull} aria-pressed={full} title={full ? 'Ieși din ecran complet (Esc)' : 'Ecran complet'}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
          </svg>
          <span>{full ? 'Ieși' : 'Ecran complet'}</span>
        </button>
        <label className="ludo-theme-pick">
          <span className="sr-only">Aspectul tablei pentru mine</span>
          <select value={personalTheme} onChange={event => pickPersonal(event.target.value)}>
            <option value="">Tema gazdei ({THEMES[game.theme]?.name})</option>
            {Object.entries(THEMES).map(([key, item]) => <option key={key} value={key}>{item.icon} {item.name}</option>)}
          </select>
        </label>
      </header>

      <ul className="ludo-seats">
        {game.seats.map((player, index) => (
          <li key={index} className={'ludo-seat' + (game.status === 'playing' && game.turn === index ? ' is-turn' : '') + (player ? '' : ' is-empty')}
            style={{'--seat': theme.players[index]} as CSSProperties}>
            <span className="ludo-seat-pawn" aria-hidden="true">{theme.pawns[index]}</span>
            <span className="ludo-seat-name">{player ? player.name : COLOR_NAMES[index]}{player?.away ? ' · plecat' : ''}</span>
            {player && game.status !== 'lobby' && <span className="ludo-seat-home">{game.pawns[index].filter(step => step >= 40).length}/4</span>}
            {!player && game.status === 'lobby' && seat === null && <button className="button button-primary button-small" onClick={() => action('join')}>Joacă</button>}
          </li>
        ))}
      </ul>

      <div className="ludo-stage">
        <Board game={game} theme={theme} display={display} mySeat={seat} onPawn={choose} />
        {game.status === 'finished' && game.winner !== null && (
          <div className="ludo-winner" role="status">
            <div className="ludo-confetti" aria-hidden="true">{theme.decor.concat(theme.decor).map((emoji, index) => <span key={index} style={{left: (index * 37) % 100 + '%', animationDelay: (index % 8) * 0.18 + 's'}}>{emoji}</span>)}</div>
            <strong>🏆 {game.seats[game.winner]?.name} a câștigat!</strong>
            {isHost && <button className="button button-primary" onClick={() => host('ludo-again')}>Încă o partidă</button>}
          </div>
        )}
      </div>

      {game.status === 'playing' && (
        <div className="ludo-turn">
          <Dice value={game.dice || game.last?.roll || 6} rolling={rolling} active={myTurn && game.phase === 'roll'} color={theme.players[game.turn]} onRoll={() => action('roll')} />
          <div className="ludo-turn-text" aria-live="polite">
            <strong style={{color: theme.players[game.turn]}}>{myTurn ? 'E rândul tău!' : `Rândul lui ${game.seats[game.turn]?.name}`}</strong>
            <span className="small muted">
              {myTurn ? (game.phase === 'roll' ? (game.last?.seat === game.turn && game.last?.roll === 6 ? 'Ai dat 6! Mai dai o dată' : 'Apasă zarul') : `Ai dat ${game.dice}. Alege un pion care strălucește.`)
                : game.phase === 'roll' ? 'dă cu zarul…' : `a dat ${game.dice}, alege pionul…`}
            </span>
            <span className="ludo-timer" aria-label={`${left} secunde rămase`}><span style={{width: Math.min(100, left / 25 * 100) + '%', background: theme.players[game.turn]}} /></span>
          </div>
        </div>
      )}

      <p className="ludo-legend"><span aria-hidden="true">⭐</span> Pe steluțe ești în siguranță: nimeni nu te poate trimite acasă.</p>
      {game.log.length > 0 && <ul className="ludo-log small">{game.log.slice(-3).map((line, index) => <li key={index}>{line}</li>)}</ul>}

      <div className="ludo-actions">
        {game.status === 'lobby' && seat !== null && <button className="button button-secondary button-small" onClick={() => action('leave')}>Ridică-te de la masă</button>}
        {isHost && game.status === 'lobby' && (
          <>
            <label className="ludo-theme-pick">
              <span className="small">Tema pentru toți</span>
              <select value={game.theme} onChange={event => host('ludo-theme', {theme: event.target.value})}>
                {Object.entries(THEMES).map(([key, item]) => <option key={key} value={key}>{item.icon} {item.name}</option>)}
              </select>
            </label>
            <button className="button button-primary button-small" disabled={players < 2} onClick={() => host('ludo-start')}>{players < 2 ? 'Așteaptă jucători (min. 2)' : `Începe jocul (${players} jucători)`}</button>
          </>
        )}
        {isHost && <button className="text-button small" onClick={() => { if (confirm('Închizi jocul pentru toți?')) host('ludo-close'); }}>Închide jocul</button>}
      </div>
    </section>
  );
}
