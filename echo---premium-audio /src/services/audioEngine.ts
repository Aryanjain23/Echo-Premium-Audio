// Web Audio API synth and playback manager for Echo Premium Audio

class AudioEngine {
  private ctx: AudioContext | null = null;
  private isPlaying = false;
  private timer: number | null = null;
  private onTimeUpdate: ((currentTime: number, duration: number) => void) | null = null;
  private onEnded: (() => void) | null = null;
  private currentTime = 0;
  private duration = 240;
  private volume = 0.8;
  private activeGenre = 'synthwave';

  private masterGain: GainNode | null = null;
  private currentNodes: (AudioNode | number)[] = [];

  private initCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
    if (this.audioElement) {
      this.audioElement.volume = this.volume;
    }
  }

  public setTimeUpdateListener(cb: (currentTime: number, duration: number) => void) {
    this.onTimeUpdate = cb;
  }

  public setEndedListener(cb: () => void) {
    this.onEnded = cb;
  }

  private audioElement: HTMLAudioElement | null = null;

  public playTrack(genreOrAudioUrl: string = 'synthwave', startSeconds: number = 0, totalDuration: number = 240, audioUrl?: string, isSpotifyTrack?: boolean) {
    this.initCtx();
    this.stopSynth();
    if (this.audioElement) {
      this.audioElement.pause();
      this.audioElement = null;
    }

    this.currentTime = startSeconds;
    this.duration = totalDuration;

    if (audioUrl) {
      this.isPlaying = true;
      try {
        this.audioElement = new Audio(audioUrl);
        this.audioElement.volume = this.volume;
        this.audioElement.currentTime = startSeconds;
        this.audioElement.play().catch((err) => {
          console.warn('HTML5 Audio preview play failed:', err);
          this.isPlaying = false;
        });

        this.audioElement.ontimeupdate = () => {
          if (!this.audioElement) return;
          this.currentTime = Math.floor(this.audioElement.currentTime);
          this.duration = Math.floor(this.audioElement.duration) || totalDuration;
          if (this.onTimeUpdate) {
            this.onTimeUpdate(this.currentTime, this.duration);
          }
        };

        this.audioElement.onended = () => {
          this.currentTime = 0;
          this.isPlaying = false;
          if (this.onEnded) this.onEnded();
        };
      } catch (e) {
        this.isPlaying = false;
      }
    } else {
      // If no preview URL and track is a Spotify track, DO NOT start fake demo synth
      if (isSpotifyTrack || !genreOrAudioUrl) {
        this.isPlaying = false;
        return;
      }
      this.activeGenre = genreOrAudioUrl;
      this.isPlaying = true;
      this.startSynth();
    }

    if (this.timer) clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      if (!this.isPlaying) return;
      if (!this.audioElement) {
        this.currentTime += 1;
        if (this.currentTime >= this.duration) {
          this.currentTime = 0;
          if (this.onEnded) this.onEnded();
        }
        if (this.onTimeUpdate) {
          this.onTimeUpdate(this.currentTime, this.duration);
        }
      }
    }, 1000);
  }

  public pause() {
    this.isPlaying = false;
    this.stopSynth();
    if (this.audioElement) {
      this.audioElement.pause();
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public resume() {
    if (!this.isPlaying) {
      if (this.audioElement) {
        this.isPlaying = true;
        this.audioElement.play().catch(() => this.startSynth());
      } else if (this.ctx) {
        this.playTrack(this.activeGenre, this.currentTime, this.duration);
      }
    }
  }

  public seek(seconds: number) {
    this.currentTime = Math.max(0, Math.min(this.duration, seconds));
    if (this.audioElement) {
      this.audioElement.currentTime = this.currentTime;
    }
    if (this.onTimeUpdate) {
      this.onTimeUpdate(this.currentTime, this.duration);
    }
  }

  private startSynth() {
    if (!this.ctx || !this.masterGain) return;

    // Create pleasant ambient chord progression based on genre
    const baseFreqs = this.getGenreFrequencies(this.activeGenre);
    const now = this.ctx.currentTime;

    baseFreqs.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      // Subtle LFO modulation for warmth
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.2 + i * 0.1;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 3;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(now);

      gain.gain.setValueAtTime(0.01, now);
      gain.gain.exponentialRampToValueAtTime(0.12 / baseFreqs.length, now + 1.5);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);

      this.currentNodes.push(osc, gain, lfo, lfoGain);
    });
  }

  private stopSynth() {
    this.currentNodes.forEach((node) => {
      if (typeof node !== 'number' && 'stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
        try {
          (node as AudioScheduledSourceNode).stop();
        } catch {}
      }
    });
    this.currentNodes = [];
  }

  private getGenreFrequencies(genre: string): number[] {
    switch (genre) {
      case 'synthwave':
        return [110, 164.81, 196.00, 246.94, 329.63]; // A minor 7 / C synth chord
      case 'lofi':
        return [130.81, 155.56, 196.00, 233.08]; // C minor 7 lo-fi warmth
      case 'jazz':
        return [146.83, 174.61, 220.00, 261.63, 311.13]; // Dm9 jazz chord
      case 'electronic':
        return [123.47, 164.81, 246.94, 370.00]; // Bm synth pulse
      case 'pop':
        return [130.81, 164.81, 196.00, 261.63]; // C Major
      case 'rock':
        return [82.41, 123.47, 164.81, 220.00]; // E power chord
      default:
        return [130.81, 164.81, 196.00, 246.94];
    }
  }
}

export const audioEngine = new AudioEngine();
