/** Three framings of the same Zen Ritual set. No second camera, clock or scene. */
export const SELECTED_FINALE = 'zen';

// [eye, focus, vertical field of view]. Portrait places the subject below
// the copy; landscape leaves the central sight line quiet for booking.
const lenses = {
  candle: {
    wide: [[3.08, 1.12, 2.48], [2.26, .79, -.58], 32],
    tall: [[3.2, 1.45, 3.36], [1.71, 1.64, -.53], 40],
  },
  water: {
    wide: [[3.16, .43, 4.95], [.55, .08, .27], 39],
    tall: [[2.62, .55, 6.33], [.68, 1.46, -.2], 44],
  },
  zen: {
    wide: [[4.68, 2.07, 5.30], [2.15, .81, -1.32], 37],
    tall: [[2.16, 1.83, 7.12], [.65, 2.58, -.06], 43],
  },
};

export function finalePose(variant, aspect, progress = .5) {
  const shot = lenses[variant] || lenses[SELECTED_FINALE];
  const a = Number.isFinite(aspect) ? Math.max(.3, aspect) : 1;
  const blend = Math.min(1, Math.max(0, (a - .72) / .64));
  const t = blend * blend * (3 - 2 * blend);
  const mix = (x, y) => x + (y - x) * t;
  const target = shot.tall[1].map((v, i) => mix(v, shot.wide[1][i]));
  const eye = shot.tall[0].map((v, i) => mix(v, shot.wide[0][i]));
  const dolly = 1 + .035 * (.5 - Math.max(0, Math.min(1, progress)));
  return { position: eye.map((v, i) => target[i] + (v - target[i]) * dolly),
    target, fov: mix(shot.tall[2], shot.wide[2]) };
}
