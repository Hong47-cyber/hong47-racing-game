// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. Sunset palette, canvas shapes and text only — no
// images, no network. Text that holds a number is rebuilt only when the number
// changes, so a frame allocates nothing.
import { FIELD, FONT, GAME_SUBTITLE, GAME_TITLE, KMH_PER_PXS, LAPS, PALETTE, PLAYER_CAR, TRACK_HALF_WIDTH, TRACK_NAME } from './config.js';
import { createRandom } from './random.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** The sea starts here (right edge); sand between the track and the sea. */
const SEA_X = 1168;
const SAND_X = 1140;

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const MINIMAP = { x: 24, y: 120, w: 190, h: 130 };

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

function formatTime(ms) {
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const hundredths = Math.floor((total % 1000) / 10);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function createRenderer(canvas, track) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const lapLabel = cachedLabel('LAP ');
  const posLabel = cachedLabel('POS ');
  const speedLabel = cachedLabel('');
  const timeLabel = cachedLabel('TIME ');
  const bestLabel = cachedLabel('BEST ');
  const finalLabel = cachedLabel('');

  // Scenery placed once, from a fixed seed, so every visit looks the same.
  const rng = createRandom(20261202);
  const palms = [];
  const tireStacks = [];
  for (let i = 0; i < 26; i += 1) {
    const x = 20 + rng() * 1240;
    const y = 20 + rng() * 680;
    const near = track.nearest(x, y, 0);
    if (near.dist > 95 && x < SAND_X - 30) palms.push({ x, y, s: 0.8 + rng() * 0.5, lean: (rng() - 0.5) * 0.4 });
  }
  // Tyre stacks guard the two hairpins and the S-curve: just outside the wall.
  const stackSpots = [0.16, 0.19, 0.22, 0.62, 0.66, 0.86];
  for (const f of stackSpots) {
    const idx = Math.floor(f * track.count);
    const p = track.pointAt(idx);
    const a = track.angleAt(idx);
    const nx = Math.cos(a + Math.PI / 2);
    const ny = Math.sin(a + Math.PI / 2);
    const side = f < 0.5 ? 1 : -1;
    tireStacks.push({ x: p.x + nx * side * 72, y: p.y + ny * side * 72 });
  }

  // The minimap: the centreline scaled into its box.
  const mini = track.samples.map((s) => ({
    x: MINIMAP.x + 8 + ((s.x - 120) / 1020) * (MINIMAP.w - 16),
    y: MINIMAP.y + 8 + ((s.y - 120) / 540) * (MINIMAP.h - 16),
  }));

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = size + (weight ?? '');
    if (!fonts.has(key)) fonts.set(key, `${weight ?? ''} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function tracePath(points) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) context.lineTo(points[i].x, points[i].y);
    context.closePath();
  }

  function offsetPath(side) {
    const pts = [];
    const n = track.samples.length;
    for (let i = 0; i < n; i += 1) {
      const s = track.samples[i];
      const a = s.angle + Math.PI / 2;
      pts.push({ x: s.x + Math.cos(a) * side, y: s.y + Math.sin(a) * side });
    }
    return pts;
  }

  function drawGround() {
    // Grass everywhere, then the sunset sky gradient is faked by a warm tint at the top.
    context.fillStyle = PALETTE.grass;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const tint = context.createLinearGradient(0, 0, 0, 220);
    tint.addColorStop(0, 'rgba(255, 150, 80, 0.20)');
    tint.addColorStop(1, 'rgba(255, 150, 80, 0)');
    context.fillStyle = tint;
    context.fillRect(0, 0, FIELD.width, 220);
    // Mown stripes across the infield, subtle.
    context.fillStyle = PALETTE.grassDark;
    for (let y = 0; y < FIELD.height; y += 64) {
      context.fillRect(0, y, FIELD.width, 32);
    }
    // Beach and sea down the right edge.
    context.fillStyle = PALETTE.sand;
    context.fillRect(SAND_X, 0, SEA_X - SAND_X, FIELD.height);
    context.fillStyle = PALETTE.sea;
    context.fillRect(SEA_X, 0, FIELD.width - SEA_X, FIELD.height);
    context.fillStyle = PALETTE.seaDeep;
    for (let y = 40; y < FIELD.height; y += 90) {
      context.fillRect(SEA_X + 8, y, FIELD.width - SEA_X - 16, 5);
    }
    context.fillStyle = 'rgba(255,255,255,0.5)';
    for (let y = 70; y < FIELD.height; y += 90) {
      context.fillRect(SEA_X + 20, y, 40, 2);
    }
  }

  function drawTrack() {
    const samples = track.samples;
    // Asphalt: one thick stroke along the centreline.
    tracePath(samples);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK_HALF_WIDTH * 2;
    context.stroke();
    // Darker edge band, then the red/white curbs on both edges.
    for (const side of [-1, 1]) {
      const edge = offsetPath(side * (TRACK_HALF_WIDTH - 2));
      tracePath(edge);
      context.strokeStyle = PALETTE.curbWhite;
      context.lineWidth = 7;
      context.setLineDash([16, 16]);
      context.stroke();
      context.strokeStyle = PALETTE.curbRed;
      context.lineWidth = 7;
      context.setLineDash([16, 16]);
      context.lineDashOffset = 16;
      context.stroke();
      context.setLineDash([]);
      context.lineDashOffset = 0;
    }
    // Centre dashed line.
    tracePath(samples);
    context.strokeStyle = PALETTE.centerLine;
    context.lineWidth = 3;
    context.setLineDash([22, 26]);
    context.stroke();
    context.setLineDash([]);
  }

  function drawFinishLine() {
    const s = track.start;
    const a = s.angle;
    const nx = Math.cos(a + Math.PI / 2);
    const ny = Math.sin(a + Math.PI / 2);
    const cols = 8;
    const rows = 2;
    const w = (TRACK_HALF_WIDTH * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const along = (r - 0.5) * 7;
        const across = -TRACK_HALF_WIDTH + c * w;
        const cx = s.x + Math.cos(a) * along + nx * across;
        const cy = s.y + Math.sin(a) * along + ny * across;
        context.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f8f9fa';
        context.save();
        context.translate(cx + w / 2, cy + 3.5);
        context.rotate(a);
        context.fillRect(-w / 2, -3.5, w, 7);
        context.restore();
      }
    }
    // FINISH painted on the asphalt just past the line.
    context.save();
    context.translate(s.x + Math.cos(a) * 34, s.y + Math.sin(a) * 34);
    context.rotate(a);
    context.font = `bold 22px ${FONT}`;
    context.fillStyle = PALETTE.gold;
    context.textAlign = 'center';
    context.fillText('FINISH', 0, 8);
    context.restore();
    // Corner names on the infield grass, toward the middle of the circuit.
    const names = [
      { f: 0.42, label: 'Tikungan Senja' },
      { f: 0.83, label: 'S-Curve Ombak' },
    ];
    for (const n of names) {
      const p = track.pointAt(Math.floor(n.f * track.count));
      const dx = FIELD.width / 2 - p.x;
      const dy = FIELD.height / 2 - p.y;
      const len = Math.hypot(dx, dy) || 1;
      context.font = `italic bold 15px ${FONT}`;
      context.fillStyle = 'rgba(248,249,250,0.75)';
      context.textAlign = 'center';
      context.fillText(n.label, p.x + (dx / len) * 85, p.y + (dy / len) * 85);
    }
  }

  function drawScenery() {
    // Grandstand along the top straight, clear of the asphalt.
    context.fillStyle = PALETTE.stand;
    context.fillRect(560, 52, 280, 34);
    context.fillStyle = PALETTE.standRoof;
    context.fillRect(560, 46, 280, 8);
    context.fillStyle = 'rgba(248,249,250,0.55)';
    for (let x = 570; x < 830; x += 14) {
      context.fillRect(x, 60, 7, 7);
      context.fillRect(x + 4, 71, 7, 7);
    }
    context.font = `bold 13px ${FONT}`;
    context.fillStyle = PALETTE.gold;
    context.textAlign = 'center';
    context.fillText('TRIBUN SENJA', 700, 42);
    // Tyre stacks.
    for (const t of tireStacks) {
      context.fillStyle = '#1d1d22';
      context.beginPath();
      context.arc(t.x, t.y, 11, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#3a3a42';
      context.beginPath();
      context.arc(t.x, t.y, 6, 0, Math.PI * 2);
      context.fill();
    }
    // Palms.
    for (const p of palms) {
      context.strokeStyle = PALETTE.palmTrunk;
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(p.x, p.y);
      context.lineTo(p.x + p.lean * 14, p.y - 18 * p.s);
      context.stroke();
      context.fillStyle = PALETTE.palm;
      const tx = p.x + p.lean * 14;
      const ty = p.y - 18 * p.s;
      for (let k = 0; k < 5; k += 1) {
        const a = (k / 5) * Math.PI * 2 + p.lean;
        context.beginPath();
        context.ellipse(tx + Math.cos(a) * 9 * p.s, ty + Math.sin(a) * 6 * p.s, 12 * p.s, 4 * p.s, a, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawMarks(state) {
    context.strokeStyle = 'rgba(20,20,28,0.55)';
    context.lineWidth = 5;
    context.lineCap = 'round';
    for (const m of state.marks) {
      if (!m.active) continue;
      context.globalAlpha = Math.min(1, m.life);
      context.beginPath();
      context.moveTo(m.x1, m.y1);
      context.lineTo(m.x2, m.y2);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  function drawPuffs(state) {
    for (const p of state.puffs) {
      if (!p.active) continue;
      const a = Math.max(0, p.life / p.maxLife) * 0.45;
      context.fillStyle = p.dust ? PALETTE.dust : PALETTE.smoke;
      context.globalAlpha = a;
      context.beginPath();
      context.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawCar(car) {
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(car.x + 3, car.y + 4, 17, 10, car.angle, 0, Math.PI * 2);
    context.fill();
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    // Wheels.
    context.fillStyle = '#141419';
    context.fillRect(-12, -13, 9, 5);
    context.fillRect(4, -13, 9, 5);
    context.fillRect(-12, 8, 9, 5);
    context.fillRect(4, 8, 9, 5);
    // Body.
    context.fillStyle = car.color;
    context.beginPath();
    const w = 30;
    const h = 22;
    const r = 6;
    context.moveTo(-w / 2 + r, -h / 2);
    context.lineTo(w / 2 - r, -h / 2);
    context.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    context.lineTo(w / 2, h / 2 - r);
    context.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    context.lineTo(-w / 2 + r, h / 2);
    context.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    context.lineTo(-w / 2, -h / 2 + r);
    context.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    context.fill();
    if (car.isPlayer) {
      context.fillStyle = PALETTE.gold;
      context.fillRect(-w / 2 + 2, -3, w - 4, 6);
    }
    // Windshield and roof.
    context.fillStyle = '#1b2a4a';
    context.fillRect(2, -8, 8, 16);
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.fillRect(-6, -8, 6, 16);
    // Number on the roof: the car's grid number.
    context.fillStyle = car.isPlayer ? '#111111' : 'rgba(0,0,0,0.55)';
    context.font = `bold 10px ${FONT}`;
    context.textAlign = 'center';
    context.fillText(String(car.number), -9, 3.5);
    context.restore();
    // Player marker: a gold triangle above the car, so the eye finds it at once.
    if (car.isPlayer) {
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.moveTo(car.x, car.y - 26);
      context.lineTo(car.x - 7, car.y - 36);
      context.lineTo(car.x + 7, car.y - 36);
      context.closePath();
      context.fill();
      context.strokeStyle = 'rgba(0,0,0,0.5)';
      context.lineWidth = 1;
      context.stroke();
    }
  }

  function drawSpeedLines(state) {
    const player = state.player;
    if (!player || player.speed < 200) return;
    const strength = Math.min(1, (player.speed - 200) / 120);
    context.strokeStyle = `rgba(255,255,255,${0.25 * strength})`;
    context.lineWidth = 2;
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2 + player.angle;
      const x1 = 640 + Math.cos(a) * 560;
      const y1 = 360 + Math.sin(a) * 330;
      const x2 = 640 + Math.cos(a) * 620;
      const y2 = 360 + Math.sin(a) * 380;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
    }
  }

  function drawHud(state, screen, bestMs) {
    const player = state.player;
    const lap = Math.min(LAPS, player.lap + 1);
    context.textBaseline = 'top';
    // Top-left: lap and position, big.
    context.fillStyle = 'rgba(10,8,20,0.55)';
    context.fillRect(16, 12, 250, 96);
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 2;
    context.strokeRect(16, 12, 250, 96);
    text(lapLabel(`${lap}/${LAPS}`), 30, 22, 34, PALETTE.text, 'left', 'bold');
    const pos = state.positions.indexOf(player) + 1;
    text(posLabel(`${pos}/${state.cars.length}`), 30, 62, 28, pos === 1 ? PALETTE.gold : PALETTE.text, 'left', 'bold');
    // Top-right: the speedometer, the biggest number on screen.
    context.fillStyle = 'rgba(10,8,20,0.55)';
    context.fillRect(1014, 12, 250, 96);
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 2;
    context.strokeRect(1014, 12, 250, 96);
    text(speedLabel(String(player.kmh)), 1130, 14, 46, PALETTE.text, 'center', 'bold');
    text('km/h', 1130, 66, 20, PALETTE.muted, 'center', 'bold');
    // RPM bar under the speed.
    const rpm = Math.min(1, player.speed / PLAYER_CAR.maxSpeed);
    context.fillStyle = '#2a2438';
    context.fillRect(1028, 94, 204, 6);
    context.fillStyle = rpm > 0.85 ? PALETTE.red : PALETTE.gold;
    context.fillRect(1028, 94, 204 * rpm, 6);
    // Bottom-left: minimap.
    context.fillStyle = 'rgba(10,8,20,0.55)';
    context.fillRect(MINIMAP.x - 6, MINIMAP.y - 6, MINIMAP.w + 12, MINIMAP.h + 26);
    context.strokeStyle = 'rgba(248,249,250,0.4)';
    context.lineWidth = 1;
    context.strokeRect(MINIMAP.x - 6, MINIMAP.y - 6, MINIMAP.w + 12, MINIMAP.h + 26);
    context.strokeStyle = PALETTE.centerLine;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(mini[0].x, mini[0].y);
    for (let i = 1; i < mini.length; i += 1) context.lineTo(mini[i].x, mini[i].y);
    context.closePath();
    context.stroke();
    for (const car of state.cars) {
      const m = mini[car.nearestIndex];
      context.fillStyle = car.isPlayer ? '#ffffff' : car.color;
      context.beginPath();
      context.arc(m.x, m.y, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
      context.fill();
      if (car.isPlayer) {
        context.strokeStyle = PALETTE.gold;
        context.lineWidth = 2;
        context.stroke();
      }
    }
    text(TRACK_NAME, MINIMAP.x + MINIMAP.w / 2, MINIMAP.y + MINIMAP.h + 4, 13, PALETTE.muted, 'center', 'bold');
    // Bottom-right: race time and best lap.
    context.fillStyle = 'rgba(10,8,20,0.55)';
    context.fillRect(1014, 624, 250, 80);
    context.strokeStyle = 'rgba(248,249,250,0.4)';
    context.lineWidth = 1;
    context.strokeRect(1014, 624, 250, 80);
    text(timeLabel(formatTime(state.raceTime * 1000)), 1028, 636, 24, PALETTE.text, 'left', 'bold');
    const best = state.bestLapMs > 0 ? formatTime(state.bestLapMs) : (bestMs > 0 ? formatTime(bestMs) : '--:--.--');
    text(bestLabel(best), 1028, 668, 24, PALETTE.gold, 'left', 'bold');
    context.textBaseline = 'alphabetic';
  }

  function drawCountdown(state) {
    if (state.phase !== PHASE_COUNTDOWN) return;
    const cx = FIELD.width / 2;
    const cy = 300;
    for (let i = 0; i < 3; i += 1) {
      const lit = i < state.lights;
      context.fillStyle = lit ? '#ff2e2e' : 'rgba(40,30,50,0.85)';
      context.beginPath();
      context.arc(cx - 90 + i * 90, cy, 34, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = lit ? '#ff8080' : 'rgba(248,249,250,0.35)';
      context.lineWidth = 3;
      context.stroke();
    }
    if (state.lights === 3) {
      text('GO!', cx, cy - 110, 44, PALETTE.green, 'center', 'bold');
    }
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(23,18,35,0.92)';
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 3;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, PALETTE.text, 'center', 'bold');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 36, 24, PALETTE.gold, 'center', 'bold');
  }

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, bestMs) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 14 : 0;
    const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 14 : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shakeX * view.scale, view.y + shakeY * view.scale);
    drawGround();
    drawTrack();
    drawFinishLine();
    drawScenery();
    drawMarks(state);
    // Back cars first so the leader paints over the pack.
    const sorted = [...state.cars].sort((a, b) => a.y - b.y);
    for (const car of sorted) drawCar(car);
    drawPuffs(state);
    drawSpeedLines(state);
    if (screen === SCREEN_TITLE) {
      const bestLine = bestMs > 0 ? `Best total time: ${formatTime(bestMs)}` : 'No race yet — set the first time!';
      drawPanel(GAME_TITLE, [GAME_SUBTITLE, 'Race 3 laps around the sunset coast.', 'Up/W gas   Down/S brake   Left/Right steer   Space drift', 'P pause   M mute', bestLine], 'Press Space or click to start');
      return;
    }
    drawHud(state, screen, bestMs);
    drawCountdown(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The race will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const player = state.player;
      const pos = state.positions.indexOf(player) + 1;
      const best = state.bestLapMs > 0 ? formatTime(state.bestLapMs) : '--:--.--';
      drawPanel(
        pos === 1 ? 'YOU WIN!' : `Finished P${pos}`,
        [`Total time: ${formatTime(state.raceTime * 1000)}`, `Best lap: ${best}`, `Laps: ${LAPS}/${LAPS}  •  Field: ${state.cars.length} racers`, ''],
        'Press Enter to race again',
      );
    } else if (state.phase === PHASE_FINISHED) {
      // The results panel appears the moment the player crosses the line.
      const player = state.player;
      const pos = state.positions.indexOf(player) + 1;
      const best = state.bestLapMs > 0 ? formatTime(state.bestLapMs) : '--:--.--';
      drawPanel(
        pos === 1 ? 'YOU WIN!' : `Finished P${pos}`,
        [`Total time: ${formatTime(state.raceTime * 1000)}`, `Best lap: ${best}`, `Laps: ${LAPS}/${LAPS}  •  Field: ${state.cars.length} racers`, ''],
        'Press Enter to race again',
      );
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, formatTime };
}
