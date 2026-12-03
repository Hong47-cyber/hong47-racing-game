// The circuit: a closed Catmull-Rom spline baked into samples, plus everything
// a car needs to know about where it is on it — nearest sample, distance from
// the centreline, curvature ahead, lap checkpoints and the start/finish line.
// No drawing here; the renderer reads the samples.
import { TRACK_HALF_WIDTH, TRACK_POINTS, TRACK_SAMPLES, WALL_HALF_WIDTH } from './config.js';

const TWO_PI = Math.PI * 2;

/** One Catmull-Rom point between p1 and p2, with p0 and p3 as neighbours. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TWO_PI;
  while (d < -Math.PI) d += TWO_PI;
  return d;
}

/** Bake the control points into evenly spaced samples with angles and distances. */
function bakeSamples() {
  const raw = [];
  const n = TRACK_POINTS.length;
  const per = Math.max(4, Math.round(TRACK_SAMPLES / n));
  for (let i = 0; i < n; i += 1) {
    const p0 = TRACK_POINTS[(i - 1 + n) % n];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % n];
    const p3 = TRACK_POINTS[(i + 2) % n];
    for (let k = 0; k < per; k += 1) raw.push(catmullRom(p0, p1, p2, p3, k / per));
  }
  // Resample to equal spacing so "one sample" always means the same distance.
  const cum = [0];
  for (let i = 1; i <= raw.length; i += 1) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[cum.length - 1];
  const samples = [];
  let seg = 0;
  for (let i = 0; i < TRACK_SAMPLES; i += 1) {
    const target = (i / TRACK_SAMPLES) * total;
    while (seg < raw.length - 1 && cum[seg + 1] < target) seg += 1;
    const a = raw[seg % raw.length];
    const b = raw[(seg + 1) % raw.length];
    const span = cum[seg + 1] - cum[seg] || 1;
    const f = Math.min(1, Math.max(0, (target - cum[seg]) / span));
    samples.push({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, angle: 0, dist: target });
  }
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  return { samples, total };
}

export function createTrack() {
  const { samples, total } = bakeSamples();
  const count = samples.length;
  const sampleGap = total / count;

  /** The start/finish line sits on the bottom straight, sample 0, heading right. */
  const start = samples[0];

  /** Checkpoints at a quarter, a half and three quarters of a lap. */
  const checkpoints = [0.25, 0.5, 0.75].map((f) => Math.floor(f * count));

  /**
   * The nearest sample to (x, y), searching a window around `hint` (the car's
   * last nearest sample): cars move a few pixels a step, so the window is plenty.
   * Returns { index, dist, nx, ny } where (nx, ny) is the closest point on the
   * centreline and dist is signed: positive to the left of travel.
   */
  function nearest(x, y, hint) {
    const window = 48;
    let bestIndex = hint;
    let bestD2 = Infinity;
    for (let k = -window; k <= window; k += 1) {
      const i = (hint + k + count) % count;
      const s = samples[i];
      const dx = s.x - x;
      const dy = s.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIndex = i;
      }
    }
    const s = samples[bestIndex];
    const nx = s.x;
    const ny = s.y;
    const dx = x - nx;
    const dy = y - ny;
    const left = Math.cos(s.angle + Math.PI / 2);
    const up = Math.sin(s.angle + Math.PI / 2);
    const signed = dx * left + dy * up;
    return { index: bestIndex, dist: Math.sqrt(bestD2), signed, x: nx, y: ny };
  }

  /** Signed curvature (radians per pixel) a little ahead of sample `index`. */
  function curvatureAt(index, ahead) {
    const a = samples[index].angle;
    const b = samples[(index + ahead) % count].angle;
    return angleDiff(b, a) / (ahead * sampleGap);
  }

  /** The fastest speed (px/s) a car should carry through the bend at `index`. */
  function cornerSpeed(index, maxSpeed) {
    let worst = 0;
    for (let ahead = 8; ahead <= 120; ahead += 8) {
      worst = Math.max(worst, Math.abs(curvatureAt(index, ahead)));
    }
    if (worst < 0.0004) return maxSpeed;
    // v = sqrt(a_lat / curvature), lateral grip about 620 px/s^2.
    return Math.min(maxSpeed, Math.sqrt(620 / worst));
  }

  function pointAt(index) {
    return samples[((index % count) + count) % count];
  }

  return {
    samples,
    count,
    total,
    start,
    checkpoints,
    halfWidth: TRACK_HALF_WIDTH,
    wallHalfWidth: WALL_HALF_WIDTH,
    nearest,
    curvatureAt,
    cornerSpeed,
    pointAt,
    angleAt(index) {
      return samples[((index % count) + count) % count].angle;
    },
  };
}
