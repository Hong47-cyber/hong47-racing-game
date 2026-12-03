// Every tuning number, colour and name in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size. SENJA GP is a top-down sunset-coast circuit:
// 3 laps, 6 cars, hairpins that reward braking early.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in a race, cars on the grid (the player plus five rivals). */
export const LAPS = 3;
export const CAR_COUNT = 6;

/** How many pixels of road a car covers per km/h shown on the speedometer. */
export const KMH_PER_PXS = 0.66;

/** The circuit's centreline, as control points for a closed Catmull-Rom spline.
 *  Start/finish is on the bottom straight, heading right; the lap runs clockwise.
 *  Named corners: Tikungan Senja (right hairpin), S-Curve Ombak (left S-curve). */
export const TRACK_POINTS = [
  [170, 600], [600, 600], [1000, 600], [1080, 540], [1100, 400],
  [1030, 260], [920, 170], [700, 150], [460, 160], [330, 210],
  [390, 300], [300, 380], [180, 440], [150, 520],
];

/** Half the asphalt's width, in pixels; the wall sits a little further out. */
export const TRACK_HALF_WIDTH = 46;
export const WALL_HALF_WIDTH = 58;

/** How many samples the spline is baked into (about one every 2.4 px). */
export const TRACK_SAMPLES = 1200;

/** The player's car: acceleration, braking, top speed and steering feel. */
export const PLAYER_CAR = {
  accel: 300,
  brake: 520,
  reverseAccel: 180,
  maxSpeed: 320,
  maxReverse: 90,
  steerRate: 2.6,
  grip: 7.5,
  driftGrip: 2.2,
  offTrackDrag: 1.9,
  radius: 13,
};

/** One rival's skill: top-speed factor, how far ahead it looks, how early it brakes. */
export const AI_SKILLS = [
  { maxFactor: 0.99, lookahead: 150, brakeEarly: 1.0, color: '#e5484d', name: 'MERAH' },
  { maxFactor: 0.97, lookahead: 140, brakeEarly: 0.95, color: '#3a86ff', name: 'BIRU' },
  { maxFactor: 0.95, lookahead: 130, brakeEarly: 0.9, color: '#ffbe0b', name: 'KUNING' },
  { maxFactor: 0.93, lookahead: 120, brakeEarly: 0.85, color: '#9b5de5', name: 'UNGU' },
  { maxFactor: 0.91, lookahead: 115, brakeEarly: 0.8, color: '#f1faee', name: 'PUTIH' },
];

/** The player's car colour (white with a gold stripe, easy to spot). */
export const PLAYER_COLOR = '#f8f9fa';
export const PLAYER_STRIPE = '#ffb703';

/** Rubber-banding: a rival this far behind the player (in track progress) speeds up a touch. */
export const RUBBER_BAND = { behind: 0.04, ahead: 0.03, boost: 0.04, slow: 0.03 };

/** Countdown lights: seconds each red light stays on before GO. */
export const COUNTDOWN = { light: 0.8, go: 1.0 };

/** Pools: no allocation after boot. */
export const MARK_POOL = 700;
export const PUFF_POOL = 90;

/** Where the best total time is kept between visits (this browser only). */
export const BEST_KEY = 'senja-gp.best-ms';

export const PALETTE = {
  backdrop: '#1b1030',
  grass: '#4a7c3a',
  grassDark: '#3f6d33',
  sand: '#e8c98a',
  sea: '#2a6f97',
  seaDeep: '#1d4e6e',
  asphalt: '#3d3d46',
  asphaltEdge: '#2e2e35',
  curbRed: '#d62828',
  curbWhite: '#f1faee',
  centerLine: '#e9ecef',
  panel: '#171223',
  panelEdge: '#ffb703',
  text: '#f8f9fa',
  muted: '#c9c2d6',
  gold: '#ffb703',
  red: '#e5484d',
  green: '#52b788',
  smoke: '#cfd4da',
  dust: '#d9b380',
  tire: '#22222a',
  palm: '#2d6a2e',
  palmTrunk: '#7a5230',
  stand: '#5a4a7a',
  standRoof: '#e85d75',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const TRACK_NAME = 'Sunset Circuit';
export const GAME_TITLE = 'SENJA GP';
export const GAME_SUBTITLE = 'Sunset Circuit — 3 Laps, 6 Racers';
