export type SoundName =
  | 'click'
  | 'tick'
  | 'go'
  | 'bell'
  | 'whistle'
  | 'swing'
  | 'hit'
  | 'block'
  | 'combo'
  | 'kick'
  | 'cheer'
  | 'groan'
  | 'good'
  | 'bad'
  | 'win';

export interface AudioPlayer {
  /** `strength` is 0..1. */
  play(name: SoundName, strength?: number): void;
}

interface Tone {
  wave: OscillatorType;
  from: number;
  to?: number;
  /** Seconds. */
  length: number;
  at?: number;
  gain?: number;
}
interface Noise {
  /** Filter frequency. */
  from: number;
  to?: number;
  length: number;
  at?: number;
  gain?: number;
}

/** Every sound is made in code, so there are no files to load or license. */
const SOUNDS: Record<SoundName, { tones?: Tone[]; noise?: Noise[] }> = {
  click: { tones: [{ wave: 'triangle', from: 660, length: 0.05, gain: 0.3 }] },
  tick: { tones: [{ wave: 'square', from: 440, length: 0.09, gain: 0.2 }] },
  go: { tones: [{ wave: 'square', from: 880, length: 0.3, gain: 0.25 }] },
  bell: {
    tones: [0, 0.22, 0.44].flatMap((at): Tone[] => [
      { wave: 'sine', from: 880, length: 0.7, at, gain: 0.35 },
      { wave: 'sine', from: 2217, length: 0.4, at, gain: 0.15 },
    ]),
  },
  whistle: {
    tones: [
      { wave: 'square', from: 2300, to: 2380, length: 0.4, gain: 0.12 },
      { wave: 'square', from: 2350, to: 2290, length: 0.4, gain: 0.1 },
    ],
  },
  swing: { noise: [{ from: 900, to: 2600, length: 0.12, gain: 0.2 }] },
  hit: {
    tones: [{ wave: 'sine', from: 170, to: 50, length: 0.2, gain: 0.9 }],
    noise: [{ from: 1800, to: 300, length: 0.1, gain: 0.6 }],
  },
  block: { tones: [{ wave: 'triangle', from: 220, to: 140, length: 0.1, gain: 0.5 }], noise: [{ from: 600, length: 0.06, gain: 0.4 }] },
  combo: {
    tones: [523, 659, 784].map((from, i): Tone => ({ wave: 'triangle', from, length: 0.16, at: i * 0.07, gain: 0.35 })),
  },
  kick: { tones: [{ wave: 'sine', from: 130, to: 60, length: 0.16, gain: 1 }], noise: [{ from: 1200, length: 0.05, gain: 0.5 }] },
  cheer: { noise: [{ from: 700, to: 1500, length: 1.6, gain: 0.5 }, { from: 1400, to: 900, length: 1.8, gain: 0.3 }] },
  groan: { noise: [{ from: 500, to: 220, length: 1.1, gain: 0.5 }] },
  good: { tones: [{ wave: 'triangle', from: 660, to: 880, length: 0.14, gain: 0.35 }] },
  bad: { tones: [{ wave: 'triangle', from: 240, to: 180, length: 0.2, gain: 0.35 }] },
  win: {
    tones: [523, 659, 784, 1047].map((from, i): Tone => ({ wave: 'triangle', from, length: 0.3, at: i * 0.13, gain: 0.4 })),
  },
};

export class SynthAudio implements AudioPlayer {
  enabled = true;
  private context: AudioContext | undefined;
  private output: GainNode | undefined;
  private hiss: AudioBuffer | undefined;

  /** Browsers only allow sound after a click or key press. Call this from one. */
  unlock(): void {
    if (!this.context) {
      this.context = new AudioContext();
      this.output = this.context.createGain();
      this.output.gain.value = 0.5;
      this.output.connect(this.context.destination);
      this.hiss = this.context.createBuffer(1, this.context.sampleRate * 2, this.context.sampleRate);
      const data = this.hiss.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    void this.context.resume();
  }

  play(name: SoundName, strength = 1): void {
    const { context, output } = this;
    if (!this.enabled || !context || !output || context.state !== 'running') return;
    const loudness = 0.4 + 0.6 * strength;
    const { tones = [], noise = [] } = SOUNDS[name];
    for (const { wave, from, to = from, length, at = 0, gain = 0.4 } of tones) {
      const start = context.currentTime + at;
      const source = context.createOscillator();
      source.type = wave;
      source.frequency.setValueAtTime(from, start);
      source.frequency.exponentialRampToValueAtTime(to, start + length);
      this.shape(source, start, length, gain * loudness);
    }
    for (const { from, to = from, length, at = 0, gain = 0.4 } of noise) {
      const start = context.currentTime + at;
      const source = context.createBufferSource();
      source.buffer = this.hiss!;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(from, start);
      filter.frequency.exponentialRampToValueAtTime(to, start + length);
      source.connect(filter);
      this.shape(source, start, length, gain * loudness, filter);
    }
  }

  /** Quick start, smooth fade. */
  private shape(source: AudioScheduledSourceNode, start: number, length: number, gain: number, from: AudioNode = source): void {
    const envelope = this.context!.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    from.connect(envelope).connect(this.output!);
    source.start(start);
    source.stop(start + length + 0.02);
  }
}
