import type { BgmTrackId } from '../../shared/types.js';

export interface BuiltInBgmMeta {
  id: Exclude<BgmTrackId, 'none' | 'custom'>;
  name: string;
  subtitle: string;
  bpm: number;
}

export const BUILT_IN_BGM_TRACKS: readonly BuiltInBgmMeta[] = [
  {
    id: 'sunny_marimba',
    name: 'Sunny Marimba',
    subtitle: 'มาริมบ้าสดใส • อบอุ่น เหมาะกับทุกวัย',
    bpm: 96,
  },
  {
    id: 'gentle_quiz',
    name: 'Gentle Quiz Groove',
    subtitle: 'จังหวะเกมเบาๆ • Active Learning ไม่กดดัน',
    bpm: 106,
  },
  {
    id: 'acoustic_cafe',
    name: 'Acoustic Cafe Pluck',
    subtitle: 'อะคูสติกชิลล์ • ฟังสบายหู ไม่รบกวนสมาธิ',
    bpm: 86,
  },
] as const;

const NOTES = {
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  G5: 783.99,
} as const;

type BuiltInTrackId = Exclude<BgmTrackId, 'none' | 'custom'>;

export interface BgmEngineState {
  playing: boolean;
  muted: boolean;
  track: BgmTrackId;
}

type BgmStateListener = (state: BgmEngineState) => void;

const BGM_SYNC_CHANNEL = 'dent-qa-bgm-sync';
const BGM_SYNC_STORAGE_KEY = 'dent-qa-bgm-sync';

function createTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export class BgmEngine {
  private readonly tabId: string = createTabId();
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<BgmStateListener>();
  private playGeneration = 0;

  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private loopTimer: number | null = null;
  private stepIndex = 0;
  private customAudioEl: HTMLAudioElement | null = null;

  private activeTrack: BgmTrackId = 'none';
  private customUrl: string | null = null;
  private volume = 0.6;
  private muted = false;
  private playing = false;

  constructor() {
    if (typeof window === 'undefined') return;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(BGM_SYNC_CHANNEL);
        this.channel.addEventListener('message', (event: MessageEvent) => {
          this.handleSyncMessage(event.data);
        });
      } catch {
        this.channel = null;
      }
    }

    window.addEventListener('storage', (event: StorageEvent) => {
      if (event.key !== BGM_SYNC_STORAGE_KEY || !event.newValue) return;
      try {
        const parsed: unknown = JSON.parse(event.newValue);
        this.handleSyncMessage(parsed);
      } catch {
        // ignore malformed payload
      }
    });
  }

  private handleSyncMessage(data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const msg = data as { type?: unknown; tabId?: unknown };
    if (msg.type === 'BGM_CLAIM' && typeof msg.tabId === 'string' && msg.tabId !== this.tabId) {
      this.stop();
    }
  }

  private broadcastClaim(): void {
    const payload = { type: 'BGM_CLAIM', tabId: this.tabId };
    if (this.channel) {
      try {
        this.channel.postMessage(payload);
      } catch {
        // ignore channel errors
      }
    }
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          BGM_SYNC_STORAGE_KEY,
          JSON.stringify({ ...payload, ts: Date.now() }),
        );
      } catch {
        // ignore storage quota/privacy errors
      }
    }
  }

  private notifyListeners(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // ignore listener errors
      }
    }
  }

  subscribe(listener: BgmStateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private ensureAudioCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!this.audioCtx) {
      this.audioCtx = new AC();
      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume * 0.45;
      this.masterGain.connect(this.audioCtx.destination);
    }
    return this.audioCtx;
  }

  private playTone(opts: {
    freq: number;
    type?: OscillatorType;
    startOffset?: number;
    duration?: number;
    gain?: number;
    filterFreq?: number;
    attack?: number;
  }): void {
    if (!this.audioCtx || !this.masterGain) return;
    const now = this.audioCtx.currentTime + (opts.startOffset ?? 0);
    const duration = opts.duration ?? 0.4;
    const attack = opts.attack ?? 0.012;
    const osc = this.audioCtx.createOscillator();
    const flt = this.audioCtx.createBiquadFilter();
    const env = this.audioCtx.createGain();

    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.freq, now);

    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(opts.filterFreq ?? 1800, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(opts.gain ?? 0.16, now + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(flt);
    flt.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  private playSoftTick(gain = 0.025): void {
    if (!this.audioCtx || !this.masterGain) return;
    const bufferSize = Math.max(1, Math.floor(this.audioCtx.sampleRate * 0.03));
    const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }
    const noise = this.audioCtx.createBufferSource();
    noise.buffer = buffer;
    const flt = this.audioCtx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 3200;
    const env = this.audioCtx.createGain();
    env.gain.value = gain;
    noise.connect(flt);
    flt.connect(env);
    env.connect(this.masterGain);
    noise.start();
  }

  private playSynthStep(trackId: BuiltInTrackId, step: number): void {
    if (trackId === 'sunny_marimba') {
      const melody = [
        NOTES.C5, NOTES.E5, NOTES.G5, NOTES.E5,
        NOTES.A4, NOTES.C5, NOTES.E5, NOTES.D5,
        NOTES.G4, NOTES.B4, NOTES.D5, NOTES.G5,
        NOTES.E5, NOTES.D5, NOTES.C5, 0,
      ];
      const bass = [
        NOTES.C3, 0, 0, 0,
        NOTES.A3, 0, 0, 0,
        NOTES.F3, 0, 0, 0,
        NOTES.G3, 0, NOTES.C3, 0,
      ];
      const m = melody[step % 16];
      const b = bass[step % 16];
      if (m) {
        this.playTone({ freq: m, type: 'sine', duration: 0.28, gain: 0.22, filterFreq: 2200, attack: 0.008 });
        this.playTone({ freq: m * 2, type: 'triangle', duration: 0.09, gain: 0.04, filterFreq: 1800, attack: 0.005 });
      }
      if (b) {
        this.playTone({ freq: b, type: 'triangle', duration: 0.55, gain: 0.16, filterFreq: 500, attack: 0.02 });
      }
      if (step % 2 === 1) this.playSoftTick(0.022);
    } else if (trackId === 'gentle_quiz') {
      const pluck = [
        NOTES.C5, 0, NOTES.E5, NOTES.G5,
        0, NOTES.E5, NOTES.D5, 0,
        NOTES.A4, 0, NOTES.C5, NOTES.E5,
        0, NOTES.D5, NOTES.B4, 0,
      ];
      const bass = [
        NOTES.C3, 0, NOTES.C3, 0,
        NOTES.G3, 0, NOTES.G3, 0,
        NOTES.A3, 0, NOTES.A3, 0,
        NOTES.F3, 0, NOTES.G3, 0,
      ];
      const p = pluck[step % 16];
      const b = bass[step % 16];
      if (p) {
        this.playTone({ freq: p, type: 'triangle', duration: 0.22, gain: 0.16, filterFreq: 1800, attack: 0.008 });
      }
      if (b) {
        this.playTone({ freq: b, type: 'sine', duration: 0.28, gain: 0.18, filterFreq: 480, attack: 0.01 });
      }
      if (step % 2 === 0) this.playSoftTick(step % 4 === 0 ? 0.035 : 0.018);
    } else if (trackId === 'acoustic_cafe') {
      const arp = [
        NOTES.D4, NOTES.Fs4, NOTES.A4, NOTES.D5,
        NOTES.B4, NOTES.A4, NOTES.Fs4, NOTES.A4,
        NOTES.G4, NOTES.B4, NOTES.D5, NOTES.B4,
        NOTES.A4, NOTES.G4, NOTES.Fs4, NOTES.E4,
      ];
      const a = arp[step % 16];
      if (a) {
        this.playTone({ freq: a, type: 'triangle', duration: 0.38, gain: 0.14, filterFreq: 1450, attack: 0.012 });
      }
      if (step % 4 === 0) {
        const roots = [NOTES.D3, NOTES.B3 * 0.5, NOTES.G3, NOTES.A3];
        const rootFreq = roots[Math.floor((step % 16) / 4)];
        if (rootFreq) {
          this.playTone({
            freq: rootFreq,
            type: 'sine',
            duration: 1.1,
            gain: 0.14,
            filterFreq: 600,
            attack: 0.03,
          });
        }
      }
    }
  }

  async play(
    trackId: BgmTrackId,
    options?: { customUrl?: string | null; volume?: number; muted?: boolean },
  ): Promise<boolean> {
    this.stopInternal(false);
    const gen = ++this.playGeneration;

    if (trackId === 'none') {
      this.notifyListeners();
      return false;
    }

    this.activeTrack = trackId;
    this.customUrl = options?.customUrl ?? null;
    if (options?.volume !== undefined) this.volume = Math.max(0, Math.min(1, options.volume));
    if (options?.muted !== undefined) this.muted = options.muted;

    if (trackId === 'custom') {
      if (!this.customUrl) {
        this.activeTrack = 'none';
        this.notifyListeners();
        return false;
      }
      if (!this.customAudioEl) {
        this.customAudioEl = new Audio();
      }
      this.customAudioEl.src = this.customUrl;
      this.customAudioEl.loop = true;
      this.customAudioEl.volume = this.volume;
      this.customAudioEl.muted = this.muted;
      try {
        await this.customAudioEl.play();
        if (gen !== this.playGeneration) {
          this.customAudioEl.pause();
          return false;
        }
        this.playing = true;
        this.broadcastClaim();
        this.notifyListeners();
        return true;
      } catch {
        if (gen === this.playGeneration) {
          this.playing = false;
          this.activeTrack = 'none';
          this.notifyListeners();
        }
        return false;
      }
    }

    const ctx = this.ensureAudioCtx();
    if (!ctx || !this.masterGain) {
      this.activeTrack = 'none';
      this.notifyListeners();
      return false;
    }
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch {
      if (gen === this.playGeneration) {
        this.activeTrack = 'none';
        this.notifyListeners();
      }
      return false;
    }

    if (gen !== this.playGeneration || ctx.state !== 'running') {
      if (gen === this.playGeneration) {
        this.activeTrack = 'none';
        this.notifyListeners();
      }
      return false;
    }

    this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume * 0.45, ctx.currentTime);
    const meta = BUILT_IN_BGM_TRACKS.find((t) => t.id === trackId) ?? BUILT_IN_BGM_TRACKS[0]!;
    const stepMs = 60000 / meta.bpm / 2;
    this.stepIndex = 0;
    this.playing = true;
    this.broadcastClaim();
    this.notifyListeners();
    this.playSynthStep(trackId, this.stepIndex++);
    this.loopTimer = window.setInterval(() => {
      if (!this.playing) return;
      this.playSynthStep(trackId, this.stepIndex++);
    }, stepMs);
    return true;
  }

  private stopInternal(notify: boolean): void {
    this.playGeneration++;
    const hadActivity = this.playing || this.activeTrack !== 'none';
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.customAudioEl) {
      this.customAudioEl.pause();
      try {
        this.customAudioEl.currentTime = 0;
      } catch {
        // ignore if not seekable
      }
    }
    this.playing = false;
    this.activeTrack = 'none';
    if (notify && hadActivity) {
      this.notifyListeners();
    }
  }

  stop(): void {
    this.stopInternal(true);
  }

  setMuted(muted: boolean): void {
    const changed = this.muted !== muted;
    this.muted = muted;
    if (this.customAudioEl) {
      this.customAudioEl.muted = muted;
    }
    if (this.audioCtx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : this.volume * 0.45,
        this.audioCtx.currentTime,
        0.04,
      );
    }
    if (changed) {
      this.notifyListeners();
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.customAudioEl) {
      this.customAudioEl.volume = this.volume;
    }
    if (this.audioCtx && this.masterGain && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.45, this.audioCtx.currentTime, 0.04);
    }
  }

  getState(): { playing: boolean; muted: boolean; track: BgmTrackId } {
    return { playing: this.playing, muted: this.muted, track: this.activeTrack };
  }
}

export const bgmEngine = new BgmEngine();
