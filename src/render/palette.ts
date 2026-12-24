import type { PlayerId } from '../core/input';

/** Shared colours for every game. See docs/07-art-direction.md. */
export const PALETTE = {
  p1: { main: 0xff6b3d, dark: 0xb83a1b },
  p2: { main: 0x2fa8e0, dark: 0x17618c },
  light: 0xf4efe6,
  mid: 0x8d93a1,
  dark: 0x232838,
  night: 0x171a26,
  grassLight: 0x7cc45a,
  grassDark: 0x5fa847,
  canvas: 0xe8dcc0,
  highlight: 0xffd23f,
  sky: 0x9fd4ee,
  wood: 0x8a5f3c,
} as const;

export interface Outfit {
  main: number;
  dark: number;
  skin: number;
  hair: number;
  /** Kits differ by pattern too, so colour is never the only cue. */
  pattern: 'stripes' | 'band' | 'plain';
}

export const OUTFITS: Record<PlayerId | 'coach', Outfit> = {
  p1: { ...PALETTE.p1, skin: 0xe0ac84, hair: 0x4a2f20, pattern: 'stripes' },
  p2: { ...PALETTE.p2, skin: 0x9c6b48, hair: 0x201a1e, pattern: 'band' },
  coach: { main: PALETTE.mid, dark: PALETTE.dark, skin: 0xd9a066, hair: 0xb9bcc6, pattern: 'plain' },
};
