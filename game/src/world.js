// The race itself, with no drawing and no browser in it: the cars on the grid,
// the countdown, laps and checkpoints, live positions, collisions, tyre marks
// and smoke. step() advances one fixed step and returns what happened as bit
// flags, so the caller can react (sound, announcements) without the world
// knowing about screens or sound. Nothing here allocates after createWorld returns.
import { AI_SKILLS, CAR_COUNT, COUNTDOWN, LAPS, MARK_POOL, PLAYER_CAR, PLAYER_COLOR, PUFF_POOL } from './config.js';
import { aiDrive, autopilotDrive, createCar, stepCar } from './car.js';

export const EVENT_CHECKPOINT = 1;
export const EVENT_LAP = 2;
export const EVENT_FINISH = 4;
export const EVENT_HIT = 8;
export const EVENT_DRIFT = 16;
export const EVENT_OFFTRACK = 32;

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

const TWO_PI = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createWorld(track, random) {
  const cars = [];
  const marks = [];
  for (let i = 0; i < MARK_POOL; i += 1) marks.push({ active: false, x1: 0, y1: 0, x2: 0, y2: 0, life: 0 });
  const puffs = [];
  for (let i = 0; i < PUFF_POOL; i += 1) puffs.push({ active: false, x: 0, y: 0, r: 0, life: 0, maxLife: 1, dust: false });
  const state = {
    cars,
    marks,
    puffs,
    phase: PHASE_COUNTDOWN,
    countdown: COUNTDOWN.light * 3,
    lights: 0,
    go: false,
    raceTime: 0,
    player: null,
    positions: [],
    finishedCount: 0,
    shake: 0,
    bestLapMs: 0,
    attract: false,
  };

  /** Grid slots: two columns behind the start line, player at the back.
   *  Slots sit on the centreline itself (by sample index) so every car starts
   *  on the asphalt, whatever the approach curve does. */
  function gridSlot(i) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const backSamples = 30 + row * 30;
    const idx = (track.count - backSamples) % track.count;
    const p = track.pointAt(idx);
    const a = track.angleAt(idx);
    const side = (col === 0 ? -22 : 22);
    const nx = Math.cos(a + Math.PI / 2);
    const ny = Math.sin(a + Math.PI / 2);
    return { x: p.x + nx * side, y: p.y + ny * side, angle: a };
  }

  function reset() {
    cars.length = 0;
    for (let i = 0; i < CAR_COUNT; i += 1) {
      const slot = gridSlot(i);
      const isPlayer = i === CAR_COUNT - 1;
      const skill = isPlayer ? null : AI_SKILLS[i];
      const car = createCar(slot.x, slot.y, slot.angle, isPlayer ? PLAYER_COLOR : AI_SKILLS[i].color, isPlayer ? 'KAMU' : AI_SKILLS[i].name, isPlayer, skill);
      car.number = i + 1;
      const near = track.nearest(car.x, car.y, 0);
      car.nearestIndex = near.index;
      // Progress starts just behind the line so crossing it the first time is lap 1, not lap 2.
      car.progress = near.index - track.count;
      car.lapStartProgress = car.progress;
      car.lapStartTime = 0;
      cars.push(car);
    }
    state.player = cars[CAR_COUNT - 1];
    for (const m of marks) m.active = false;
    for (const p of puffs) p.active = false;
    state.phase = PHASE_COUNTDOWN;
    state.countdown = COUNTDOWN.light * 3;
    state.lights = 0;
    state.go = false;
    state.raceTime = 0;
    state.positions = cars.map((c) => c);
    state.finishedCount = 0;
    state.shake = 0;
    state.bestLapMs = 0;
    state.attract = false;
    state.autopilotPlayer = false;
  }

  function freeMark() {
    for (let i = 0; i < marks.length; i += 1) if (!marks[i].active) return marks[i];
    return null;
  }

  function freePuff() {
    for (let i = 0; i < puffs.length; i += 1) if (!puffs[i].active) return puffs[i];
    return null;
  }

  function addMark(x1, y1, x2, y2) {
    const m = freeMark();
    if (m === null) return;
    m.active = true;
    m.x1 = x1;
    m.y1 = y1;
    m.x2 = x2;
    m.y2 = y2;
    m.life = 1;
  }

  function addPuff(x, y, r, dust) {
    const p = freePuff();
    if (p === null) return;
    p.active = true;
    p.x = x;
    p.y = y;
    p.r = r;
    p.dust = dust;
    p.maxLife = dust ? 0.7 : 0.9;
    p.life = p.maxLife;
  }

  /** Where the next checkpoint sits for this car, as unwrapped progress. */
  function nextCheckpointAt(car) {
    const lapBase = car.lapStartProgress;
    const at = track.checkpoints[car.checkpointsHit];
    if (at === undefined) return Infinity;
    let target = lapBase + at;
    // Checkpoints are measured from the lap's start sample, not from sample 0.
    const lapStartIndex = ((Math.round(lapBase) % track.count) + track.count) % track.count;
    target = lapBase + ((at - lapStartIndex + track.count) % track.count);
    return target;
  }

  function updateLap(car, events) {
    // Crossed a checkpoint in order?
    const cp = nextCheckpointAt(car);
    if (car.progress >= cp) {
      car.checkpointsHit += 1;
      if (car.isPlayer) events.value |= EVENT_CHECKPOINT;
    }
    // Crossed the line for a full lap?
    if (car.progress - car.lapStartProgress >= track.count) {
      if (car.checkpointsHit >= 3) {
        const lapMs = Math.round((state.raceTime - car.lapStartTime) * 1000);
        car.lapTimes.push(lapMs);
        if (car.isPlayer) {
          if (state.bestLapMs === 0 || lapMs < state.bestLapMs) state.bestLapMs = lapMs;
          events.value |= EVENT_LAP;
        }
        car.lap += 1;
        car.lapStartTime = state.raceTime;
        if (car.lap >= LAPS && !car.finished) {
          car.finished = true;
          car.finishTime = state.raceTime;
          state.finishedCount += 1;
          if (car.isPlayer) events.value |= EVENT_FINISH;
        }
      }
      car.lapStartProgress = car.progress;
      car.checkpointsHit = 0;
    }
  }

  function collideCars(events) {
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER_CAR.radius * 2;
        if (d === 0 || d >= min) continue;
        const push = (min - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        const avgVx = (a.vx + b.vx) / 2;
        const avgVy = (a.vy + b.vy) / 2;
        a.vx = avgVx + (a.vx - avgVx) * 0.4;
        a.vy = avgVy + (a.vy - avgVy) * 0.4;
        b.vx = avgVx + (b.vx - avgVx) * 0.4;
        b.vy = avgVy + (b.vy - avgVy) * 0.4;
        if (a.isPlayer || b.isPlayer) {
          events.value |= EVENT_HIT;
          state.shake = 0.5;
        }
      }
    }
  }

  function updateCarProgress(car, dt) {
    const near = track.nearest(car.x, car.y, car.nearestIndex);
    let delta = near.index - car.nearestIndex;
    if (delta > track.count / 2) delta -= track.count;
    else if (delta < -track.count / 2) delta += track.count;
    car.nearestIndex = near.index;
    car.progress += delta;
    car.offTrack = near.dist > track.halfWidth;
    // Wall: push back onto the road and kill only the outward part of the
    // velocity, so the car slides along the wall instead of grinding to a
    // halt — a player who steers back on escapes at once.
    if (near.dist > track.wallHalfWidth) {
      const over = near.dist - track.wallHalfWidth;
      const nx = Math.cos(track.angleAt(near.index) + Math.PI / 2);
      const ny = Math.sin(track.angleAt(near.index) + Math.PI / 2);
      const sign = near.signed >= 0 ? 1 : -1;
      car.x -= nx * sign * over;
      car.y -= ny * sign * over;
      const outward = car.vx * nx * sign + car.vy * ny * sign;
      if (outward > 0) {
        car.vx -= nx * sign * outward;
        car.vy -= ny * sign * outward;
      }
      car.vx *= 0.9;
      car.vy *= 0.9;
      car.shake = 0.6;
      if (car.isPlayer) state.shake = 0.6;
    }
    return near;
  }

  /**
   * One fixed step. `drive` is the player's input; rivals and the autopilot
   * steer themselves. During the countdown the cars hold still; in attract mode
   * (title screen) every car drives itself and nothing is scored.
   */
  function step(dt, drive) {
    const events = { value: 0 };
    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown -= dt;
      const lit = clamp(3 - Math.floor(state.countdown / COUNTDOWN.light), 0, 3);
      state.lights = lit;
      if (state.countdown <= 0) {
        state.phase = PHASE_RACING;
        state.go = true;
        state.raceTime = 0;
        for (const car of cars) {
          car.lapStartTime = 0;
          car.lapStartProgress = car.progress;
        }
      }
    }
    if (state.phase === PHASE_RACING || state.attract) {
      if (state.phase === PHASE_RACING && !state.attract) state.raceTime += dt;
      const playerProgress = state.player.progress;
      for (const car of cars) {
        const prevX = car.x;
        const prevY = car.y;
        let d;
        if (car.isPlayer && !state.attract && !state.autopilotPlayer) {
          d = state.phase === PHASE_RACING ? drive : { steer: 0, throttle: 0, brake: 0, handbrake: false };
        } else {
          d = autopilotDrive(car, track);
        }
        stepCar(car, d, dt, !car.offTrack);
        const near = updateCarProgress(car, dt);
        if (!state.attract) updateLap(car, events);
        // Tyre marks and smoke while drifting; dust when off the road.
        if (car.drifting) {
          const bx = car.x - Math.cos(car.angle) * 10;
          const by = car.y - Math.sin(car.angle) * 10;
          addMark(prevX - Math.cos(car.angle) * 10, prevY - Math.sin(car.angle) * 10, bx, by);
          if (random() < 0.5) addPuff(bx, by, 5 + random() * 5, false);
          if (car.isPlayer) events.value |= EVENT_DRIFT;
        } else if (car.offTrack && car.speed > 60 && random() < 0.4) {
          addPuff(car.x, car.y, 6 + random() * 6, true);
          if (car.isPlayer) events.value |= EVENT_OFFTRACK;
        }
        void near;
      }
      collideCars(events);
      state.positions = [...cars].sort((a, b) => b.progress - a.progress);
      if (state.player.finished && state.phase === PHASE_RACING) state.phase = PHASE_FINISHED;
    }
    for (const m of marks) if (m.active) {
      m.life -= dt * 0.05;
      if (m.life <= 0) m.active = false;
    }
    for (const p of puffs) if (p.active) {
      p.life -= dt;
      p.r += dt * 14;
      if (p.life <= 0) p.active = false;
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2);
    return events.value;
  }

  /** Position of `car` in the field, 1-based. */
  function positionOf(car) {
    return state.positions.indexOf(car) + 1;
  }

  reset();
  return { state, reset, step, positionOf };
}
