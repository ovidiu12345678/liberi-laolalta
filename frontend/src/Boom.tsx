import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { User } from './api';
import { ludoAudio } from './ludoAudio';

type Dir = 'up' | 'down' | 'left' | 'right';
type Player = {x: number; y: number; alive: boolean; bombs: number; fire: number; speed: number; kick: boolean; face: Dir; step: number; got?: {item: string; at: number} | null};
export type BoomState = {
  status: 'lobby' | 'playing' | 'round-over' | 'finished'; theme: string; map: string; maps: Record<string, string>;
  seats: ({id: number; name: string; away?: boolean} | null)[]; wins: number[]; target: number; round: number; round_winner: number | null; winner: number | null;
  grid: string[]; items: [number, number, string][]; bombs: {id: string; x: number; y: number; seat: number; at: number}[]; flames: [number, number][];
  players: (Player | null)[]; hurry_at: number; next_round: number | null; now: number; log: string[]; version: number;
};

type Theme = {name: string; icon: string; floor: [string, string]; wall: string; wallTop: string; crate: string; crateLine: string; crateIcon: string; band: string; sky: [string, string]; music: string};

// Teme originale ale tablei; muzica folosește stilurile din „Nu te supăra, frate”.
const THEMES: Record<string, Theme> = {
  gradina: {name: 'Grădină', icon: '🌿', floor: ['#9bd775', '#8dcb68'], wall: '#64748b', wallTop: '#a3b1c2', crate: '#c08446', crateLine: '#7c4a1e', crateIcon: '🌻', band: '#16a34a', sky: ['#bbf7d0', '#fef9c3'], music: 'padure'},
  iarna: {name: 'Iarnă', icon: '❄️', floor: ['#f1f7ff', '#e3eefb'], wall: '#4f75a0', wallTop: '#a9c8ea', crate: '#c7e6f8', crateLine: '#5e9ccf', crateIcon: '⛄', band: '#38bdf8', sky: ['#e0f2fe', '#f8fafc'], music: 'iarna'},
  desert: {name: 'Deșert', icon: '🏜️', floor: ['#f4dcaa', '#ecd098'], wall: '#a8663a', wallTop: '#d99a62', crate: '#e7b56a', crateLine: '#93622a', crateIcon: '🌵', band: '#f59e0b', sky: ['#fde68a', '#fed7aa'], music: 'vara'},
  ocean: {name: 'Sub ape', icon: '🐠', floor: ['#44aed0', '#3ba0c2'], wall: '#1c4c6b', wallTop: '#2f7aa0', crate: '#f3a95f', crateLine: '#9c5627', crateIcon: '🐚', band: '#22d3ee', sky: ['#a5f3fc', '#bae6fd'], music: 'ocean'},
  noapte: {name: 'Noapte neon', icon: '🌃', floor: ['#1f1b4d', '#27225c'], wall: '#3b0a66', wallTop: '#c026d3', crate: '#312e81', crateLine: '#22d3ee', crateIcon: '✨', band: '#e879f9', sky: ['#c4b5fd', '#f0abfc'], music: 'revelion'},
  folclor: {name: 'Folclor', icon: '🪡', floor: ['#fbf4e6', '#f3e7d1'], wall: '#7f1d1d', wallTop: '#c0262d', crate: '#fde7a2', crateLine: '#1f2937', crateIcon: '🏺', band: '#dc2626', sky: ['#fecaca', '#fef3c7'], music: 'folclor'},
  craciun: {name: 'Crăciun', icon: '🎄', floor: ['#f8fafc', '#edf2f7'], wall: '#14532d', wallTop: '#22a052', crate: '#dc2626', crateLine: '#fde047', crateIcon: '🎁', band: '#ef4444', sky: ['#bbf7d0', '#fecaca'], music: 'craciun'},
  toamna: {name: 'Toamnă', icon: '🍂', floor: ['#eac66d', '#e1b95c'], wall: '#6d4c41', wallTop: '#9a7366', crate: '#c2410c', crateLine: '#7c2d12', crateIcon: '🎃', band: '#ea580c', sky: ['#fed7aa', '#fef3c7'], music: 'toamna'},
};
const COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#facc15'];
const COLOR_NAMES = ['Roșu', 'Albastru', 'Verde', 'Galben'];
const ITEM_ICONS: Record<string, string> = {bomb: '🧨', fire: '🔥', speed: '👟', kick: '🥾', max: '🌋'};
const ITEM_NAMES: Record<string, string> = {bomb: '+1 pocnitoare', fire: '+1 flacără', speed: 'viteză', kick: 'șut', max: 'flacără maximă'};
const MAP_ICONS: Record<string, string> = {clasic: '▦', labirint: '🌀', arena: '🏟️', insule: '🏝️', cetate: '🏰'};
const KEYS: Record<string, Dir> = {ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right'};
const EYES: Record<Dir, [number, number]> = {up: [0, -1], down: [0, 0.8], left: [-1, 0], right: [1, 0]};
const S = 10; // mărimea unei căsuțe în desen

function Board({game, theme, clock, mySeat}: {game: BoomState; theme: Theme; clock: number; mySeat: number | null}) {
  const width = game.grid[0].length * S, height = game.grid.length * S;
  const flames = useMemo(() => new Set(game.flames.map(([x, y]) => x + ',' + y)), [game.flames]);
  return (
    <svg className="boom-board" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Harta ${game.maps[game.map]}, tema ${theme.name}`}>
      <defs>
        <radialGradient id="boom-fire" cx="50%" cy="50%" r="60%"><stop offset="0" stopColor="#fffbe6" /><stop offset=".45" stopColor="#ffd34d" /><stop offset="1" stopColor="#ff6a1a" /></radialGradient>
        <radialGradient id="boom-shine" cx="35%" cy="30%" r="70%"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      {game.grid.map((row, y) => [...row].map((cell, x) => {
        const key = x + '-' + y;
        if (cell === '#') return (
          <g key={key}>
            <rect x={x * S} y={y * S} width={S} height={S} fill={theme.wall} />
            <rect x={x * S + .6} y={y * S + .6} width={S - 1.2} height={S - 2.6} rx="1.4" fill={theme.wallTop} />
            <rect x={x * S + 1.6} y={y * S + 1.4} width={S - 5} height="1.2" rx=".6" fill="#fff" opacity=".25" />
          </g>
        );
        const floor = <rect key={key + 'f'} x={x * S} y={y * S} width={S} height={S} fill={theme.floor[(x + y) % 2]} />;
        if (cell === '+') return (
          <g key={key}>
            {floor}
            <rect x={x * S + .7} y={y * S + .7} width={S - 1.4} height={S - 1.4} rx="1.3" fill={theme.crate} stroke={theme.crateLine} strokeWidth=".7" />
            <path d={`M${x * S + 1.5} ${y * S + 1.5}L${x * S + S - 1.5} ${y * S + S - 1.5}M${x * S + S - 1.5} ${y * S + 1.5}L${x * S + 1.5} ${y * S + S - 1.5}`} stroke={theme.crateLine} strokeWidth=".45" opacity=".45" />
            <text x={x * S + S / 2} y={y * S + S / 2 + 1.9} fontSize="5" textAnchor="middle" opacity=".9">{theme.crateIcon}</text>
          </g>
        );
        return floor;
      }))}
      {game.items.map(([x, y, kind]) => (
        <g key={'i' + x + '-' + y} className="boom-item" style={{transform: `translate(${x * S}px, ${y * S}px)`}}>
          <rect x="1.1" y="1.1" width={S - 2.2} height={S - 2.2} rx="2" fill="#fff" stroke={theme.band} strokeWidth=".7" />
          <text x={S / 2} y={S / 2 + 2} fontSize="5.6" textAnchor="middle">{ITEM_ICONS[kind]}</text>
        </g>
      ))}
      {game.bombs.map(bomb => {
        const left = bomb.at - clock;
        return (
          <g key={bomb.id} className={'boom-bomb' + (left < 900 ? ' is-hot' : '')} style={{transform: `translate(${bomb.x * S}px, ${bomb.y * S}px)`}}>
            <ellipse cx={S / 2} cy={S - 1.4} rx="3.2" ry="1" fill="#000" opacity=".22" />
            <g className="boom-bomb-body">
              <circle cx={S / 2} cy={S / 2 + .6} r="3.6" fill="#1f2433" />
              <rect x={S / 2 - 3.5} y={S / 2 + .1} width="7" height="1.3" fill={COLORS[bomb.seat]} opacity=".9" />
              <circle cx={S / 2} cy={S / 2 + .6} r="3.6" fill="url(#boom-shine)" />
              <path d={`M${S / 2 + 1.4} ${S / 2 - 2.6}q1.2 -1.6 2.4 -1`} stroke="#8b6b3e" strokeWidth=".7" fill="none" />
              <circle className="boom-spark" cx={S / 2 + 3.9} cy={S / 2 - 3.6} r=".9" fill="#ffd34d" />
            </g>
          </g>
        );
      })}
      {game.flames.map(([x, y]) => {
        const across = flames.has(x - 1 + ',' + y) || flames.has(x + 1 + ',' + y);
        const down = flames.has(x + ',' + (y - 1)) || flames.has(x + ',' + (y + 1));
        return (
          <g key={'f' + x + '-' + y} className="boom-flame">
            {(across || !down) && <rect x={x * S - .2} y={y * S + 1.8} width={S + .4} height={S - 3.6} rx="3" fill="url(#boom-fire)" />}
            {(down || !across) && <rect x={x * S + 1.8} y={y * S - .2} width={S - 3.6} height={S + .4} rx="3" fill="url(#boom-fire)" />}
          </g>
        );
      })}
      {game.players.map((player, seat) => player && (
        <g key={'p' + seat} className={'boom-player' + (player.alive ? '' : ' is-out') + (seat === mySeat ? ' is-me' : '')}
          style={{transform: `translate(${player.x * S}px, ${player.y * S}px)`, transition: `transform ${player.step}ms linear`}}>
          {seat === mySeat && player.alive && <ellipse className="boom-me-ring" cx={S / 2} cy={S - 1.3} rx="4" ry="1.4" fill="none" stroke="#fff" strokeWidth=".6" />}
          <ellipse cx={S / 2} cy={S - 1.2} rx="3.4" ry="1.1" fill="#000" opacity=".22" />
          <g className="boom-player-body">
            <path d={`M${S / 2} 1.4q.4 -1.3 1.6 -1.1`} stroke="#5b4630" strokeWidth=".6" fill="none" />
            <circle cx={S / 2 + 1.7} cy=".4" r=".7" fill="#ffd34d" className="boom-spark" />
            <circle cx={S / 2} cy={S / 2 + .3} r="4" fill={COLORS[seat]} stroke="#00000033" strokeWidth=".4" />
            <ellipse cx={S / 2} cy={S / 2 + 1.8} rx="2.4" ry="1.7" fill="#fff" opacity=".35" />
            <circle cx={S / 2} cy={S / 2 + .3} r="4" fill="url(#boom-shine)" />
            {[-1.3, 1.3].map(offset => (
              <g key={offset}>
                <ellipse cx={S / 2 + offset} cy={S / 2 - .4} rx="1.05" ry="1.3" fill="#fff" />
                {player.alive
                  ? <circle cx={S / 2 + offset + EYES[player.face][0] * .45} cy={S / 2 - .4 + EYES[player.face][1] * .5} r=".55" fill="#111" />
                  : <path d={`M${S / 2 + offset - .6} ${S / 2 - 1}l1.2 1.2m0 -1.2l-1.2 1.2`} stroke="#111" strokeWidth=".4" />}
              </g>
            ))}
          </g>
        </g>
      ))}
    </svg>
  );
}

export default function BoomPanel({game, me, isHost, send}: {game: BoomState; me: User; isHost: boolean; send: (data: object) => void}) {
  const [personalTheme, setPersonalTheme] = useState<string>(() => { try { return localStorage.getItem('liberi.boom-theme') || ''; } catch { return ''; } });
  const themeKey = THEMES[personalTheme || game.theme] ? personalTheme || game.theme : 'gradina';
  const theme = THEMES[themeKey];
  const [musicOn, setMusicOn] = useState(ludoAudio.musicOn);
  const [sfxOn, setSfxOn] = useState(ludoAudio.sfxOn);
  useEffect(() => { ludoAudio.setTheme(theme.music); }, [theme.music]);
  useEffect(() => () => ludoAudio.stop(), []);

  const seat = (() => { const index = game.seats.findIndex(player => player?.id === me.id); return index >= 0 ? index : null; })();
  const mine = seat !== null ? game.players[seat] : null;
  const playing = game.status === 'playing' && Boolean(mine?.alive);

  // Ceasul serverului: bombele și strânsoarea se numără după el, nu după ceasul telefonului.
  const offset = useRef(0);
  useEffect(() => { offset.current = Date.now() - game.now; }, [game.version, game.now]);
  const [clock, setClock] = useState(() => game.now);
  useEffect(() => {
    if (game.status !== 'playing' && game.status !== 'round-over') return;
    const timer = setInterval(() => setClock(Date.now() - offset.current), 100);
    return () => clearInterval(timer);
  }, [game.status]);

  const action = (name: string, extra: object = {}) => send({type: 'live-boom', action: name, ...extra});
  const host = (name: string, extra: object = {}) => send({type: 'live-game', action: name, ...extra});

  // Sunete: pocnitoare lăsată, explozii, bonusuri, câștig.
  const previous = useRef<BoomState | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = game;
    if (!before || before.round !== game.round) return;
    const ids = new Set(game.bombs.map(bomb => bomb.id));
    const gone = before.bombs.filter(bomb => !ids.has(bomb.id)).length;
    if (gone && game.flames.length) ludoAudio.boom(gone);
    if (game.bombs.some(bomb => !before.bombs.find(old => old.id === bomb.id))) ludoAudio.place();
    if (mine?.got && mine.got.at !== before.players[seat ?? -1]?.got?.at) ludoAudio.pickup();
    if (game.status === 'finished' && before.status !== 'finished') ludoAudio.win();
  }, [game.version]);

  // Tastatura: săgeți / WASD pentru mers, Spațiu / Enter pentru pocnitoare.
  const held = useRef<Dir[]>([]);
  const sentDir = useRef<Dir | null>(null);
  const steer = (dir: Dir | null) => { if (sentDir.current !== dir || dir) { sentDir.current = dir; action('dir', {dir}); } };
  useEffect(() => {
    if (!playing) { held.current = []; sentDir.current = null; return; }
    const typing = (event: KeyboardEvent) => event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
    const down = (event: KeyboardEvent) => {
      if (typing(event)) return;
      const dir = KEYS[event.code];
      if (dir) {
        event.preventDefault();
        if (event.repeat) return;
        held.current = [...held.current.filter(item => item !== dir), dir];
        steer(dir);
      } else if (event.code === 'Space' || event.code === 'Enter' || event.code === 'KeyX') {
        event.preventDefault();
        if (!event.repeat) action('bomb');
      }
    };
    const up = (event: KeyboardEvent) => {
      const dir = KEYS[event.code];
      if (!dir) return;
      held.current = held.current.filter(item => item !== dir);
      steer(held.current[held.current.length - 1] || null);
    };
    const blur = () => { held.current = []; steer(null); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, [playing]);

  // Butoanele de pe ecran (telefon): ții apăsat ca să mergi.
  const pad = (dir: Dir) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      steer(dir);
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* fără captură, tot merge */ }
    },
    onPointerUp: () => steer(null), onPointerCancel: () => steer(null), onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
  });

  // Ecran complet (pe iPhone jocul acoperă toată pagina).
  const panel = useRef<HTMLElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === panel.current || (!document.fullscreenElement && panel.current?.dataset.fallback === 'on'));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  useEffect(() => {
    if (!full || document.fullscreenElement) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') void toggleFull(); };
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
      try { await element.requestFullscreen({navigationUI: 'hide'}); return; } catch { /* varianta pe toată pagina */ }
    }
    element.dataset.fallback = 'on';
    setFull(true);
  }

  function pickPersonal(value: string) {
    setPersonalTheme(value);
    try { if (value) localStorage.setItem('liberi.boom-theme', value); else localStorage.removeItem('liberi.boom-theme'); } catch { /* opțional */ }
  }

  const players = game.seats.filter(Boolean).length;
  const hurry = Math.ceil((game.hurry_at - clock) / 1000);
  const nextRound = game.next_round ? Math.max(0, Math.ceil((game.next_round - clock) / 1000)) : 0;

  return (
    <section ref={panel} className={'boom' + (full ? ' is-full' : '')} onPointerDownCapture={() => ludoAudio.unlock()} onKeyDownCapture={() => ludoAudio.unlock()}
      style={{'--boom-a': theme.sky[0], '--boom-b': theme.sky[1], '--boom-band': theme.band} as CSSProperties} aria-label="Pocnitori">
      <header className="ludo-head">
        <h2>🧨 Pocnitori</h2>
        <button type="button" className="ludo-sound-button" aria-pressed={musicOn} onClick={() => setMusicOn(ludoAudio.toggleMusic())} aria-label={musicOn ? 'Oprește muzica' : 'Pornește muzica'} title={musicOn ? 'Oprește muzica' : 'Pornește muzica'}>
          <span aria-hidden="true">{musicOn ? '🎵' : '🔕'}</span>
        </button>
        <button type="button" className="ludo-sound-button" aria-pressed={sfxOn} onClick={() => { const on = ludoAudio.toggleSfx(); setSfxOn(on); if (on) { ludoAudio.unlock(); ludoAudio.place(); } }}
          aria-label={sfxOn ? 'Oprește sunetele jocului' : 'Pornește sunetele jocului'} title={sfxOn ? 'Oprește sunetele jocului' : 'Pornește sunetele jocului'}>
          <span aria-hidden="true">{sfxOn ? '🔊' : '🔇'}</span>
        </button>
        <button type="button" className="ludo-full-button boom-full-button" onClick={() => void toggleFull()} aria-pressed={full} title={full ? 'Ieși din ecran complet (Esc)' : 'Ecran complet'}>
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

      <ul className="boom-seats">
        {game.seats.map((player, index) => {
          const state = game.players[index];
          return (
            <li key={index} className={'boom-seat' + (player ? '' : ' is-empty') + (state && !state.alive && game.status === 'playing' ? ' is-out' : '')} style={{'--seat': COLORS[index]} as CSSProperties}>
              <span className="boom-seat-dot" aria-hidden="true" />
              <span className="boom-seat-name">{player ? player.name : COLOR_NAMES[index]}{player?.away ? ' · plecat' : ''}</span>
              {player && game.status !== 'lobby' && (
                <span className="boom-trophies" aria-label={`${game.wins[index]} runde câștigate`}>
                  {Array.from({length: game.target}, (_, mark) => <i key={mark} className={mark < game.wins[index] ? 'is-won' : ''} />)}
                </span>
              )}
              {!player && game.status === 'lobby' && seat === null && <button className="button button-primary button-small" onClick={() => action('join')}>Joacă</button>}
            </li>
          );
        })}
      </ul>

      {game.status === 'lobby' && (
        <div className="boom-maps" role="radiogroup" aria-label="Harta">
          {Object.entries(game.maps).map(([key, name]) => (
            <button key={key} type="button" role="radio" aria-checked={game.map === key} disabled={!isHost} className={'boom-map' + (game.map === key ? ' is-picked' : '')}
              onClick={() => host('boom-map', {map: key})}>
              <span aria-hidden="true">{MAP_ICONS[key] || '▦'}</span>{name}
            </button>
          ))}
        </div>
      )}

      <div className="boom-stage">
        <Board game={game} theme={theme} clock={clock} mySeat={seat} />
        {game.status === 'playing' && (
          <span className={'boom-hurry' + (hurry <= 0 ? ' is-on' : hurry <= 15 ? ' is-soon' : '')}>
            {hurry <= 0 ? '⚠️ Strânsoarea!' : `⏱ ${Math.floor(hurry / 60)}:${String(hurry % 60).padStart(2, '0')}`}
          </span>
        )}
        {game.status === 'lobby' && (
          <div className="boom-banner">
            <strong>{game.maps[game.map]}</strong>
            <span>{isHost ? 'Alege harta și tema, apoi pornește meciul.' : players < 2 ? 'Apasă „Joacă” ca să intri în meci.' : 'Gazda pornește meciul imediat…'}</span>
          </div>
        )}
        {game.status === 'round-over' && (
          <div className="boom-banner is-result" role="status">
            <strong>{game.round_winner === null ? '🤝 Egal!' : `🏅 ${game.seats[game.round_winner]?.name} câștigă runda`}</strong>
            <span>Runda următoare în {nextRound}…</span>
          </div>
        )}
        {game.status === 'finished' && game.winner !== null && (
          <div className="ludo-winner" role="status">
            <div className="ludo-confetti" aria-hidden="true">{['🧨', '🎉', theme.crateIcon, '✨', '🏆', '🎊', '🧨', theme.icon].concat(['🎉', '✨', '🎊', '🧨']).map((emoji, index) => <span key={index} style={{left: (index * 37) % 100 + '%', animationDelay: (index % 8) * 0.18 + 's'}}>{emoji}</span>)}</div>
            <strong>🏆 {game.seats[game.winner]?.name} câștigă meciul!</strong>
            {isHost && <button className="button button-primary" onClick={() => host('boom-again')}>Încă un meci</button>}
          </div>
        )}
      </div>

      {playing && mine && (
        <div className="boom-controls">
          <div className="boom-pad" aria-label="Direcții">
            <button type="button" className="boom-key is-up" aria-label="Sus" {...pad('up')}>▲</button>
            <button type="button" className="boom-key is-left" aria-label="Stânga" {...pad('left')}>◀</button>
            <button type="button" className="boom-key is-right" aria-label="Dreapta" {...pad('right')}>▶</button>
            <button type="button" className="boom-key is-down" aria-label="Jos" {...pad('down')}>▼</button>
          </div>
          <div className="boom-powers" aria-label="Puterile tale">
            <span title="Pocnitori deodată">🧨 {mine.bombs}</span>
            <span title="Lungimea flăcării">🔥 {mine.fire}</span>
            <span title="Viteză">👟 {mine.speed}</span>
            {mine.kick && <span title="Poți împinge pocnitorile">🥾</span>}
          </div>
          <button type="button" className="boom-drop" onPointerDown={event => { event.preventDefault(); action('bomb'); }} aria-label="Lasă o pocnitoare">🧨</button>
        </div>
      )}
      {playing && <p className="ludo-legend small boom-help">Tastatură: săgeți sau WASD ca să mergi, Spațiu ca să lași o pocnitoare.</p>}
      {seat !== null && mine && !mine.alive && game.status === 'playing' && <p className="ludo-legend small">💥 Ai fost pocnit. Urmărește restul rundei!</p>}
      {game.status === 'lobby' && (
        <p className="ludo-legend small">
          Bonusuri ascunse în lăzi: {Object.entries(ITEM_ICONS).map(([key, icon]) => <span key={key} className="boom-legend-item">{icon} {ITEM_NAMES[key]}</span>)}
        </p>
      )}
      {game.log.length > 0 && <ul className="ludo-log small">{game.log.slice(-3).map((line, index) => <li key={index}>{line}</li>)}</ul>}

      <div className="ludo-actions">
        {game.status === 'lobby' && seat !== null && <button className="button button-secondary button-small" onClick={() => action('leave')}>Ieși din meci</button>}
        {isHost && game.status === 'lobby' && (
          <>
            <label className="ludo-theme-pick">
              <span className="small">Tema pentru toți</span>
              <select value={game.theme} onChange={event => host('boom-theme', {theme: event.target.value})}>
                {Object.entries(THEMES).map(([key, item]) => <option key={key} value={key}>{item.icon} {item.name}</option>)}
              </select>
            </label>
            <button className="button button-primary button-small" disabled={players < 2} onClick={() => host('boom-start')}>{players < 2 ? 'Așteaptă jucători (min. 2)' : `Începe meciul (${players} jucători)`}</button>
          </>
        )}
        {isHost && <button className="text-button small" onClick={() => { if (confirm('Închizi jocul pentru toți?')) host('boom-close'); }}>Închide jocul</button>}
      </div>
    </section>
  );
}
