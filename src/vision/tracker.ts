import { PLAYER_IDS, type PlayerId, type Vec2 } from '../core/input';
import { measurePicture, type PictureBody } from './measure';
import type { PoseFrame, RawPose } from './types';

/** Distances are in picture heights. */
export const TRACKER = {
  /** Two detections closer than this, in torso lengths, are the same person seen twice. */
  duplicateTorsos: 0.35,
  /** The furthest a player can be from the predicted place, plus the growth per second unseen. */
  maxJump: 0.22,
  jumpPerSecond: 0.6,
  /** Cost of a body that looks twice or half as big. */
  sizeWeight: 0.35,
  /** A match is refused if the body size changed by more than this factor. */
  maxSizeChange: 1.8,
  lostAfterMs: 1000,
} as const;

interface Track {
  id: PlayerId;
  position: Vec2;
  velocity: Vec2;
  torso: number;
  seenMs: number;
}

export interface TrackedPlayer {
  id: PlayerId;
  /** Null when this player was not found in the frame. */
  pose: RawPose | null;
  /** False once the player has been missing for a second. */
  present: boolean;
}

interface Candidate {
  pose: RawPose;
  body: PictureBody;
}

/** Keeps P1 and P2 the same people, whatever order the detector returns them in. */
export class PlayerTracker {
  private tracks: Track[] = [];

  constructor(readonly playerCount: 1 | 2) {}

  get locked(): boolean {
    return this.tracks.length > 0;
  }

  reset(): void {
    this.tracks = [];
  }

  update(frame: PoseFrame): TrackedPlayer[] {
    const people = distinct(frame);
    if (!this.locked) {
      if (people.length < this.playerCount) return [];
      this.lock(people, frame.timeMs);
    }
    const matches = this.match(people, frame.timeMs);
    return this.tracks.map((track, i) => {
      const found = matches[i];
      if (found) follow(track, found.body, frame.timeMs);
      return {
        id: track.id,
        pose: found?.pose ?? null,
        present: frame.timeMs - track.seenMs < TRACKER.lostAfterMs,
      };
    });
  }

  /** The largest people are the players. P1 is on the left of the mirrored picture. */
  private lock(people: Candidate[], timeMs: number): void {
    this.tracks = [...people]
      .sort((a, b) => b.body.torso - a.body.torso)
      .slice(0, this.playerCount)
      .sort((a, b) => b.body.hips.x - a.body.hips.x)
      .map(({ body }, i) => ({
        id: PLAYER_IDS[i]!,
        position: body.hips,
        velocity: { x: 0, y: 0 },
        torso: body.torso,
        seenMs: timeMs,
      }));
  }

  /** Tries every pairing. Most players matched wins, then the lowest total cost. */
  private match(people: Candidate[], timeMs: number): (Candidate | null)[] {
    let best = { found: -1, cost: Infinity, picks: [] as (Candidate | null)[] };
    const search = (index: number, picks: (Candidate | null)[], found: number, cost: number) => {
      const track = this.tracks[index];
      if (!track) {
        if (found > best.found || (found === best.found && cost < best.cost)) best = { found, cost, picks };
        return;
      }
      for (const person of people) {
        if (picks.includes(person)) continue;
        const price = matchCost(track, person.body, timeMs);
        if (price !== null) search(index + 1, [...picks, person], found + 1, cost + price);
      }
      search(index + 1, [...picks, null], found, cost);
    };
    search(0, [], 0, 0);
    return best.picks;
  }
}

/** Null means this cannot be the same person. */
function matchCost(track: Track, body: PictureBody, timeMs: number): number | null {
  const seconds = (timeMs - track.seenMs) / 1000;
  const ahead = Math.min(seconds, 0.4);
  const distance = Math.hypot(
    body.hips.x - (track.position.x + track.velocity.x * ahead),
    body.hips.y - (track.position.y + track.velocity.y * ahead),
  );
  const sizeChange = Math.abs(Math.log2(body.torso / track.torso));
  if (distance > TRACKER.maxJump + TRACKER.jumpPerSecond * seconds) return null;
  if (sizeChange > Math.log2(TRACKER.maxSizeChange)) return null;
  return distance + sizeChange * TRACKER.sizeWeight;
}

function follow(track: Track, body: PictureBody, timeMs: number): void {
  const seconds = (timeMs - track.seenMs) / 1000;
  if (seconds > 0.5) {
    track.velocity = { x: 0, y: 0 };
  } else if (seconds > 0) {
    const blend = 1 - Math.exp(-seconds / 0.1);
    track.velocity.x += ((body.hips.x - track.position.x) / seconds - track.velocity.x) * blend;
    track.velocity.y += ((body.hips.y - track.position.y) / seconds - track.velocity.y) * blend;
  }
  track.position = body.hips;
  track.torso += (body.torso - track.torso) * 0.1;
  track.seenMs = timeMs;
}

/** The detector sometimes reports one person twice. Keep the first of each. */
function distinct({ people, aspect }: PoseFrame): Candidate[] {
  const kept: Candidate[] = [];
  for (const pose of people) {
    const body = measurePicture(pose, aspect);
    const near = (a: Vec2, b: Vec2) =>
      Math.hypot(a.x - b.x, a.y - b.y) < TRACKER.duplicateTorsos * body.torso;
    if (!kept.some((k) => near(k.body.hips, body.hips) && near(k.body.shoulders, body.shoulders))) {
      kept.push({ pose, body });
    }
  }
  return kept;
}
