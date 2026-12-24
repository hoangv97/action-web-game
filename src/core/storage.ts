import type { Quality } from './game';

/** Small values saved in this browser. */
export interface GameStorage {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): void;
}

const PREFIX = 'motion-games';

/** Works without saving if the browser refuses storage. */
export function openStorage(area: string, store: Pick<Storage, 'getItem' | 'setItem'> = localStorage): GameStorage {
  const name = (key: string) => `${PREFIX}:${area}:${key}`;
  return {
    get<T>(key: string, fallback: T): T {
      try {
        const text = store.getItem(name(key));
        return text === null ? fallback : (JSON.parse(text) as T);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        store.setItem(name(key), JSON.stringify(value));
      } catch (error) {
        console.warn('Could not save on this device.', error);
      }
    },
  };
}

export type Stance = 'auto' | 'left' | 'right';

export interface Settings {
  input: 'camera' | 'keyboard';
  sound: boolean;
  quality: Quality;
  reducedMotion: boolean;
  model: 'lite' | 'full' | 'heavy';
  delegate: 'GPU' | 'CPU';
  resolution: 480 | 720;
  stance: { p1: Stance; p2: Stance };
}

export function defaultSettings(): Settings {
  return {
    input: 'camera',
    sound: true,
    quality: 'high',
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    model: 'full',
    delegate: 'GPU',
    resolution: 720,
    stance: { p1: 'auto', p2: 'auto' },
  };
}
