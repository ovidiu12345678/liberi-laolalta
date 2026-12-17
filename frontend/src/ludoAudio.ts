/*
 * Muzica și sunetele jocului, generate în browser (Web Audio), fără fișiere și fără melodii existente:
 * pentru fiecare temă, un mic „compozitor” alege note dintr-o gamă și le cântă cu un instrument potrivit,
 * pe fundal, încet. Sunetele de joc (zar, pași, scos din joc, steluță, câștig) sunt separate.
 */

type Voice = 'marimba' | 'flute' | 'pluck' | 'bell' | 'piano' | 'synth' | 'pad' | 'nai';
type Ambience = 'shaker' | 'birds' | 'wind' | 'waves' | 'sleigh' | 'twinkle' | 'kick' | null;
type Style = {root: number; scale: number[]; bpm: number; voice: Voice; bass: Voice; ambience: Ambience; drone?: boolean; swing?: number};

const STYLES: Record<string, Style> = {
  tropical: {root: 60, scale: [0, 2, 4, 7, 9], bpm: 104, voice: 'marimba', bass: 'pluck', ambience: 'shaker', swing: 0.1},
  padure: {root: 57, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 80, voice: 'flute', bass: 'pad', ambience: 'birds'},
  primavara: {root: 64, scale: [0, 2, 4, 5, 7, 9, 11], bpm: 96, voice: 'pluck', bass: 'pad', ambience: 'birds'},
  vara: {root: 62, scale: [0, 2, 4, 7, 9], bpm: 112, voice: 'pluck', bass: 'pluck', ambience: 'shaker', swing: 0.12},
  toamna: {root: 57, scale: [0, 2, 3, 5, 7, 8, 10], bpm: 72, voice: 'piano', bass: 'pad', ambience: 'wind'},
  iarna: {root: 65, scale: [0, 2, 4, 6, 7, 9, 11], bpm: 70, voice: 'bell', bass: 'pad', ambience: 'wind'},
  craciun: {root: 62, scale: [0, 2, 4, 5, 7, 9, 11], bpm: 100, voice: 'bell', bass: 'pluck', ambience: 'sleigh'},
  paste: {root: 64, scale: [0, 2, 4, 7, 9], bpm: 90, voice: 'flute', bass: 'pad', ambience: 'birds'},
  revelion: {root: 57, scale: [0, 3, 5, 7, 10], bpm: 120, voice: 'synth', bass: 'synth', ambience: 'kick'},
  ocean: {root: 55, scale: [0, 2, 4, 7, 9], bpm: 66, voice: 'pad', bass: 'pad', ambience: 'waves'},
  folclor: {root: 57, scale: [0, 1, 4, 5, 7, 8, 10], bpm: 92, voice: 'nai', bass: 'pad', ambience: null, drone: true},
  noapte: {root: 57, scale: [0, 3, 5, 7, 10], bpm: 60, voice: 'pad', bass: 'pad', ambience: 'twinkle'},
  dulciuri: {root: 67, scale: [0, 2, 4, 5, 7, 9, 11], bpm: 120, voice: 'pluck', bass: 'pluck', ambience: 'twinkle', swing: 0.08},
};
// Progresie pe treptele gamei (I–V–vi–IV), câte un acord pe măsură.
const PROGRESSION = [0, 4, 5, 3];

const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

class LudoAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private theme = 'tropical';
  private nextTime = 0;
  private step = 0;
  private motif: number[] = [];
  private droneNodes: AudioNode[] = [];
  musicOn = read('liberi.ludo-music', true);
  sfxOn = read('liberi.ludo-sfx', true);

  /** Pornește contextul audio (browserele cer o atingere sau un clic înainte). */
  unlock() {
    if (!this.ctx) {
      const Context = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      if (!Context) return;
      this.ctx = new Context();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.0; this.musicGain.connect(this.master);
      this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.55; this.sfxGain.connect(this.master);
      const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
      this.noise = buffer;
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.visibilityState === 'hidden') void this.ctx.suspend(); else void this.ctx.resume();
      });
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (this.musicOn && !this.timer) this.startMusic();
  }

  setTheme(theme: string) {
    if (theme === this.theme && this.motif.length) return;
    this.theme = STYLES[theme] ? theme : 'tropical';
    this.motif = [];
    if (this.timer) { this.stopMusic(); this.startMusic(); }
  }

  toggleMusic() {
    this.musicOn = !this.musicOn; write('liberi.ludo-music', this.musicOn);
    if (this.musicOn) { this.unlock(); this.startMusic(); } else this.stopMusic();
    return this.musicOn;
  }

  toggleSfx() {
    this.sfxOn = !this.sfxOn; write('liberi.ludo-sfx', this.sfxOn);
    return this.sfxOn;
  }

  stop() { this.stopMusic(); }

  // ---------- muzica ----------

  private startMusic() {
    if (!this.ctx || !this.musicGain || this.timer) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, now);
    this.musicGain.gain.linearRampToValueAtTime(0.16, now + 2.5); // intră încet, rămâne pe surdină
    this.nextTime = now + 0.1; this.step = 0;
    if (STYLES[this.theme].drone) this.startDrone();
    this.timer = setInterval(() => this.schedule(), 100);
  }

  private stopMusic() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.droneNodes.forEach(node => { try { (node as OscillatorNode).stop?.(); node.disconnect(); } catch { /* deja oprit */ } });
    this.droneNodes = [];
    if (this.ctx && this.musicGain) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, now);
      this.musicGain.gain.linearRampToValueAtTime(0, now + 0.6);
    }
  }

  private schedule() {
    if (!this.ctx) return;
    const style = STYLES[this.theme];
    const sixteenth = 60 / style.bpm / 4;
    while (this.nextTime < this.ctx.currentTime + 0.35) {
      this.playStep(style, this.step, this.nextTime, sixteenth);
      const swing = style.swing && this.step % 2 === 0 ? style.swing * sixteenth : style.swing ? -style.swing * sixteenth : 0;
      this.nextTime += sixteenth + swing;
      this.step = (this.step + 1) % 256;
    }
  }

  private degree(style: Style, index: number, octave = 0) {
    const length = style.scale.length;
    const wrapped = ((index % length) + length) % length;
    return style.root + style.scale[wrapped] + 12 * (octave + Math.floor(index / length));
  }

  /** Un motiv de 2 măsuri, repetat cu mici variații: sună a melodie, nu a note la întâmplare. */
  private makeMotif(style: Style) {
    const notes: number[] = [];
    let position = Math.floor(Math.random() * style.scale.length);
    for (let index = 0; index < 32; index++) {
      const rest = index % 4 !== 0 && Math.random() < (style.bpm > 100 ? 0.45 : 0.6);
      if (rest) { notes.push(-99); continue; }
      position += [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)];
      position = Math.max(-2, Math.min(style.scale.length + 3, position));
      notes.push(position);
    }
    return notes;
  }

  private playStep(style: Style, step: number, time: number, sixteenth: number) {
    if (!this.motif.length || step % 64 === 0) this.motif = step % 128 === 0 || !this.motif.length ? this.makeMotif(style) : this.motif.map(note => note === -99 || Math.random() < 0.8 ? note : note + (Math.random() < 0.5 ? 1 : -1));
    const bar = Math.floor(step / 16) % 4;
    const chord = PROGRESSION[bar];
    const inBar = step % 16;
    // Acordul (pad), la începutul fiecărei măsuri.
    if (inBar === 0) [0, 2, 4].forEach(offset => this.note(style.bass === 'pad' ? 'pad' : 'pad', freq(this.degree(style, chord + offset, -1)), time, sixteenth * 15, 0.05));
    // Basul, pe timpi.
    if (inBar === 0 || inBar === 8 || (style.bpm >= 100 && (inBar === 6 || inBar === 12))) {
      this.note(style.bass, freq(this.degree(style, chord + (inBar === 8 ? 4 : 0), -2)), time, sixteenth * 3, 0.22);
    }
    // Melodia.
    const note = this.motif[step % 32];
    if (note !== -99) this.note(style.voice, freq(this.degree(style, chord + note, 0)), time, sixteenth * (style.bpm < 80 ? 3 : 2), 0.2);
    this.ambience(style.ambience, step, time, sixteenth);
  }

  private startDrone() {
    if (!this.ctx || !this.musicGain) return;
    const style = STYLES[this.theme];
    [0, 7].forEach(interval => {
      const oscillator = this.ctx!.createOscillator(); const gain = this.ctx!.createGain();
      oscillator.type = 'sawtooth'; oscillator.frequency.value = freq(style.root - 24 + interval);
      const filter = this.ctx!.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
      gain.gain.value = 0.035;
      oscillator.connect(filter).connect(gain).connect(this.musicGain!);
      oscillator.start();
      this.droneNodes.push(oscillator, gain, filter);
    });
  }

  private note(voice: Voice, frequency: number, time: number, length: number, volume: number, target: GainNode | null = this.musicGain) {
    if (!this.ctx || !target) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.connect(target);
    const env = (attack: number, decay: number, peak = volume) => {
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(peak, time + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + attack + decay);
    };
    const osc = (type: OscillatorType, hz: number, start = time, stop = time + length + 1.2, into: AudioNode = gain) => {
      const oscillator = ctx.createOscillator(); oscillator.type = type; oscillator.frequency.setValueAtTime(hz, start);
      oscillator.connect(into); oscillator.start(start); oscillator.stop(stop); return oscillator;
    };
    if (voice === 'marimba') { env(0.005, 0.45); osc('sine', frequency); const partial = ctx.createGain(); partial.gain.value = 0.25; partial.connect(gain); osc('sine', frequency * 4, time, time + 0.15, partial); }
    else if (voice === 'pluck') { env(0.004, 0.35); osc('triangle', frequency); }
    else if (voice === 'bell') { env(0.003, 1.4, volume * 0.8); osc('sine', frequency * 2); const partial = ctx.createGain(); partial.gain.value = 0.35; partial.connect(gain); osc('sine', frequency * 5.04, time, time + 0.8, partial); }
    else if (voice === 'piano') { env(0.006, 1.1); osc('triangle', frequency); const partial = ctx.createGain(); partial.gain.value = 0.2; partial.connect(gain); osc('sine', frequency * 2, time, time + 0.6, partial); }
    else if (voice === 'flute' || voice === 'nai') {
      gain.gain.setValueAtTime(0.0001, time); gain.gain.linearRampToValueAtTime(volume * 0.8, time + 0.06); gain.gain.setValueAtTime(volume * 0.8, time + length); gain.gain.exponentialRampToValueAtTime(0.0001, time + length + 0.25);
      const vibrato = ctx.createOscillator(); const depth = ctx.createGain(); vibrato.frequency.value = 5.2; depth.gain.value = frequency * 0.008;
      const tone = osc('sine', frequency); vibrato.connect(depth).connect(tone.frequency); vibrato.start(time); vibrato.stop(time + length + 0.4);
      if (voice === 'nai') this.breath(time, length, volume * 0.25, frequency, gain);
    }
    else if (voice === 'synth') { env(0.01, 0.3); const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.setValueAtTime(2400, time); filter.frequency.exponentialRampToValueAtTime(500, time + 0.3); filter.connect(gain); osc('sawtooth', frequency, time, time + length + 0.5, filter); }
    else { gain.gain.setValueAtTime(0.0001, time); gain.gain.linearRampToValueAtTime(volume, time + 0.6); gain.gain.linearRampToValueAtTime(0.0001, time + length + 0.8); osc('sine', frequency); osc('triangle', frequency * 1.005); }
  }

  private breath(time: number, length: number, volume: number, frequency: number, into: AudioNode) {
    if (!this.ctx || !this.noise) return;
    const source = this.ctx.createBufferSource(); source.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = frequency * 2; filter.Q.value = 3;
    const gain = this.ctx.createGain(); gain.gain.setValueAtTime(volume, time); gain.gain.exponentialRampToValueAtTime(0.0001, time + length + 0.2);
    source.connect(filter).connect(gain).connect(into); source.start(time); source.stop(time + length + 0.3);
  }

  private hiss(time: number, length: number, volume: number, type: BiquadFilterType, hz: number, target: GainNode | null = this.musicGain, q = 1) {
    if (!this.ctx || !this.noise || !target) return;
    const source = this.ctx.createBufferSource(); source.buffer = this.noise;
    source.loopStart = Math.random(); source.loop = true;
    const filter = this.ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = hz; filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time); gain.gain.exponentialRampToValueAtTime(volume, time + Math.min(0.01, length / 3) + 0.001); gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    source.connect(filter).connect(gain).connect(target); source.start(time); source.stop(time + length + 0.05);
    return filter;
  }

  private ambience(kind: Ambience, step: number, time: number, sixteenth: number) {
    if (!this.ctx) return;
    if (kind === 'shaker' && step % 2 === 0) this.hiss(time, 0.06, step % 4 === 0 ? 0.05 : 0.025, 'highpass', 6000);
    if (kind === 'kick' && step % 4 === 0) { const gain = this.ctx.createGain(); gain.connect(this.musicGain!); gain.gain.setValueAtTime(0.35, time); gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.25); const oscillator = this.ctx.createOscillator(); oscillator.frequency.setValueAtTime(130, time); oscillator.frequency.exponentialRampToValueAtTime(45, time + 0.2); oscillator.connect(gain); oscillator.start(time); oscillator.stop(time + 0.3); }
    if (kind === 'sleigh' && step % 2 === 0) this.hiss(time, 0.08, 0.035, 'bandpass', 7500, this.musicGain, 6);
    if (kind === 'birds' && step % 16 === 0 && Math.random() < 0.35) {
      const base = 2400 + Math.random() * 1600;
      for (let chirp = 0; chirp < 3; chirp++) {
        const start = time + chirp * 0.09; const gain = this.ctx.createGain(); gain.connect(this.musicGain!);
        gain.gain.setValueAtTime(0.0001, start); gain.gain.exponentialRampToValueAtTime(0.06, start + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.07);
        const oscillator = this.ctx.createOscillator(); oscillator.frequency.setValueAtTime(base, start); oscillator.frequency.exponentialRampToValueAtTime(base * 1.35, start + 0.06);
        oscillator.connect(gain); oscillator.start(start); oscillator.stop(start + 0.08);
      }
    }
    if ((kind === 'wind' || kind === 'waves') && step % 32 === 0) {
      const filter = this.hiss(time, sixteenth * 32, kind === 'waves' ? 0.07 : 0.04, 'lowpass', kind === 'waves' ? 500 : 900);
      if (filter) { filter.frequency.setValueAtTime(kind === 'waves' ? 250 : 500, time); filter.frequency.linearRampToValueAtTime(kind === 'waves' ? 1100 : 1400, time + sixteenth * 16); filter.frequency.linearRampToValueAtTime(kind === 'waves' ? 250 : 500, time + sixteenth * 32); }
    }
    if (kind === 'twinkle' && step % 8 === 4 && Math.random() < 0.4) this.note('bell', freq(84 + [0, 4, 7, 12][Math.floor(Math.random() * 4)]), time, 0.2, 0.05);
  }

  // ---------- sunetele jocului ----------

  private get ready() { return Boolean(this.ctx && this.sfxOn); }

  dice() {
    if (!this.ready) return;
    const now = this.ctx!.currentTime;
    // Zarul se rostogolește: lovituri scurte tot mai rare, apoi se oprește.
    let time = now;
    for (let hit = 0; hit < 9; hit++) {
      this.hiss(time, 0.035, 0.5 - hit * 0.04, 'bandpass', 1800 + Math.random() * 2200, this.sfxGain, 4);
      this.note('pluck', 300 + Math.random() * 250, time, 0.02, 0.08, this.sfxGain);
      time += 0.035 + hit * 0.012;
    }
    this.hiss(time + 0.02, 0.09, 0.45, 'lowpass', 900, this.sfxGain);
  }

  stepTick(index = 0) {
    if (!this.ready) return;
    this.note('marimba', freq(72 + (index % 5) * 2), this.ctx!.currentTime, 0.05, 0.12, this.sfxGain);
  }

  capture() {
    if (!this.ready) return;
    const ctx = this.ctx!; const now = ctx.currentTime;
    const gain = ctx.createGain(); gain.connect(this.sfxGain!);
    gain.gain.setValueAtTime(0.25, now); gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
    const oscillator = ctx.createOscillator(); oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(700, now); oscillator.frequency.exponentialRampToValueAtTime(120, now + 0.6);
    const wobble = ctx.createOscillator(); const depth = ctx.createGain(); wobble.frequency.value = 14; depth.gain.value = 40;
    wobble.connect(depth).connect(oscillator.frequency); wobble.start(now); wobble.stop(now + 0.7);
    oscillator.connect(gain); oscillator.start(now); oscillator.stop(now + 0.7);
  }

  star() {
    if (!this.ready) return;
    const now = this.ctx!.currentTime;
    [84, 88, 91, 96].forEach((midi, index) => this.note('bell', freq(midi - 12), now + index * 0.06, 0.15, 0.12, this.sfxGain));
  }

  yourTurn() {
    if (!this.ready) return;
    const now = this.ctx!.currentTime;
    this.note('bell', freq(67), now, 0.2, 0.12, this.sfxGain);
    this.note('bell', freq(72), now + 0.12, 0.3, 0.12, this.sfxGain);
  }

  /** Pocnitori: lași o pocnitoare. */
  place() {
    if (!this.ready) return;
    const now = this.ctx!.currentTime;
    this.note('pluck', freq(55), now, 0.05, 0.18, this.sfxGain);
    this.hiss(now + 0.03, 0.25, 0.05, 'highpass', 5000, this.sfxGain);
  }

  /** Pocnitori: explozie (mai multe deodată se aud mai tare, dar nu de-a valma). */
  boom(count = 1) {
    if (!this.ready) return;
    const ctx = this.ctx!; const now = ctx.currentTime;
    const volume = Math.min(0.9, 0.45 + 0.12 * (count - 1));
    const filter = this.hiss(now, 0.9, volume, 'lowpass', 1600, this.sfxGain);
    if (filter) filter.frequency.exponentialRampToValueAtTime(180, now + 0.8);
    const gain = ctx.createGain(); gain.connect(this.sfxGain!);
    gain.gain.setValueAtTime(0.5, now); gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    const thump = ctx.createOscillator(); thump.frequency.setValueAtTime(110, now); thump.frequency.exponentialRampToValueAtTime(38, now + 0.45);
    thump.connect(gain); thump.start(now); thump.stop(now + 0.55);
  }

  /** Pocnitori: ai luat un bonus. */
  pickup() {
    if (!this.ready) return;
    const now = this.ctx!.currentTime;
    [76, 81, 88].forEach((midi, index) => this.note('marimba', freq(midi), now + index * 0.05, 0.08, 0.14, this.sfxGain));
  }

  win() {
    if (!this.ready) return;
    const now = this.ctx!.currentTime;
    [60, 64, 67, 72, 67, 72, 76].forEach((midi, index) => this.note(index < 4 ? 'pluck' : 'bell', freq(midi), now + index * 0.13, index === 6 ? 0.8 : 0.15, 0.2, this.sfxGain));
  }
}

function read(key: string, fallback: boolean) {
  try { const value = localStorage.getItem(key); return value === null ? fallback : value === 'on'; } catch { return fallback; }
}
function write(key: string, value: boolean) {
  try { localStorage.setItem(key, value ? 'on' : 'off'); } catch { /* opțional */ }
}

export const ludoAudio = new LudoAudio();
