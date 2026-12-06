export type Target = { x: number; y: number };
const clamp = (v: number, low = -1, high = 1) =>
  Math.max(low, Math.min(high, v));
export function pointerTarget(
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
): Target {
  if (
    ![x, y, rect.width, rect.height].every(Number.isFinite) ||
    rect.width <= 0 ||
    rect.height <= 0
  )
    return { x: 0, y: 0 };
  return {
    x: clamp((2 * (x - rect.left)) / rect.width - 1),
    y: clamp(1 - (2 * (y - rect.top)) / rect.height),
  };
}
export function gazePose(target: Target, head: Target = target) {
  const x = Number.isFinite(target.x) ? clamp(target.x) : 0;
  const y = Number.isFinite(target.y) ? clamp(target.y) : 0;
  return {
    headYaw: (Number.isFinite(head.x) ? clamp(head.x) : 0) * 0.52,
    headPitch: (Number.isFinite(head.y) ? clamp(head.y) : 0) * 0.16,
    eyeYaw: x * 0.3,
    eyePitch: y * 0.22,
  };
}
export function facePointerTarget(
  x: number,
  y: number,
  origin: Target,
  radius: number,
): Target {
  if (![x, y, origin.x, origin.y, radius].every(Number.isFinite) || radius <= 0)
    return { x: 0, y: 0 };
  return {
    x: Math.tanh((x - origin.x) / radius),
    y: Math.tanh((origin.y - y) / radius),
  };
}
export function smoothTowards(
  current: number,
  target: number,
  delta: number,
  rate = 10,
) {
  if (!Number.isFinite(delta) || delta <= 0) return current;
  return current + (target - current) * (1 - Math.exp(-rate * delta));
}
export function aimBlend(jawOpen: number) {
  const t = clamp((jawOpen - 0.48) / 0.37, 0, 1);
  return t * t * t * (10 - 15 * t + 6 * t * t);
}
