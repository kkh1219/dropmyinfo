export function gazeAngles(x: number, y: number) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { yaw: 0, pitch: 0 };
  return {
    yaw: Math.max(-0.1, Math.min(0.1, x * 0.1)),
    pitch: Math.max(-0.07, Math.min(0.07, y * 0.07)),
  };
}
export function tongueMotion(seconds: number) {
  const t = Math.max(0, seconds);
  const extension =
    t < 0.09
      ? 0
      : t < 0.16
        ? 1 - Math.pow(1 - (t - 0.09) / 0.07, 3)
        : t < 0.29
          ? Math.pow(1 - (t - 0.16) / 0.13, 2)
          : 0;
  const jaw =
    t < 0.09
      ? (0.34 * t) / 0.09
      : t < 0.29
        ? 0.34
        : t < 0.48
          ? 0.34 * (1 - (t - 0.29) / 0.19)
          : 0;
  return { extension, jaw, done: t >= 0.5, catching: t >= 0.16 && t < 0.29 };
}
