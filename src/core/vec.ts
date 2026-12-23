export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const add = (a: Vec3, b: Vec3): Vec3 => vec(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => vec(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: Vec3, k: number): Vec3 => vec(a.x * k, a.y * k, a.z * k);
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const length = (a: Vec3): number => Math.sqrt(dot(a, a));
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1));
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, scale(sub(b, a), t));

/**
 * Places a two-bone limb (arm or leg). Returns the middle joint and the end,
 * pulled in if the target is out of reach. `pole` is the way the joint bends.
 */
export function solveLimb(
  root: Vec3,
  target: Vec3,
  upper: number,
  lower: number,
  pole: Vec3,
): { middle: Vec3; end: Vec3 } {
  const direction = normalize(sub(target, root));
  const nearest = Math.abs(upper - lower) + 1e-3;
  const furthest = upper + lower - 1e-3;
  const distance = Math.min(Math.max(length(sub(target, root)), nearest), furthest);
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, upper * upper - along * along));
  const bend = normalize(sub(pole, scale(direction, dot(pole, direction))));
  return {
    middle: add(add(root, scale(direction, along)), scale(bend, height)),
    end: add(root, scale(direction, distance)),
  };
}
