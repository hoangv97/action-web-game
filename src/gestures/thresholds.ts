/**
 * Every tuning number for gestures. Lengths are relative to the player's own
 * body: arm and leg speeds in limb lengths per second, body shifts in torso
 * lengths. These are starting values until they are tuned on recordings.
 */
export const THRESHOLDS = {
  /** Ignore joints the detector is less sure of than this. */
  minVisibility: 0.35,
  punch: {
    startSpeed: 2.5,
    /** Speed that gives full power. */
    fullPowerSpeed: 11,
    /** The strike ends when speed falls to this share of its peak. */
    endShare: 0.55,
    /** A strike must be recognised within this time. */
    maxMs: 480,
    /** Movement this long before the start still counts, to catch a slow wind-up. */
    lookBackMs: 130,
    /** The hand is ready again below this speed. */
    releaseSpeed: 1.4,
    /** Slow for this long means the strike is over. */
    restMs: 100,
    cooldownMs: 90,
    /** Below these the type is unclear and the punch becomes `straight`. */
    minScore: 0.5,
    minLead: 0.15,
    /** How far below the shoulder's neutral height a body shot finishes. */
    bodyDepth: 0.22,
    /** Straight reach gained that still counts when no type fits. */
    fallbackReach: 0.3,
  },
  guard: { enter: 0.42, exit: 0.55, holdMs: 100 },
  dodge: { side: 0.35, shoulderSide: 0.15, down: 0.3, release: 0.5, fullLean: 0.7 },
  /** Neutral follows a player who stands still, faster when they are near neutral. */
  neutral: { stillSpeed: 0.35, nearSeconds: 2, awaySeconds: 6 },
  kick: {
    startSpeed: 3,
    fullPowerSpeed: 10,
    endShare: 0.6,
    maxMs: 500,
    /** The foot must be this far in front of the hip's neutral, in leg lengths. */
    forward: 0.15,
    travel: 0.25,
    aimSide: 0.3,
    aimHeight: 0.7,
    releaseTravel: 0.2,
    cooldownMs: 250,
  },
  dive: { shift: 0.3, release: 0.15, handSpeed: 3, handReach: 0.75, fullReachX: 2.2, fullReachY: 1.6 },
} as const;
