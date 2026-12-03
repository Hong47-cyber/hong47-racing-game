// Car physics: one model for the player and the rivals. A car has a heading and a
// velocity vector; steering turns the heading, the engine pushes along it, and
// grip bleeds off sideways slide — light grip while handbraking is what makes a
// drift. Rivals steer by pure pursuit of a point ahead on the racing line and
// brake for the corner speed the track reports.
import { AI_SKILLS, KMH_PER_PXS, PLAYER_CAR, RUBBER_BAND } from './config.js';

const TWO_PI = Math.PI * 2;

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TWO_PI;
  while (d < -Math.PI) d += TWO_PI;
  return d;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** A fresh car on the grid: angle faces along the track, speed zero. */
export function createCar(x, y, angle, color, name, isPlayer, skill) {
  return {
    x, y, angle, vx: 0, vy: 0,
    color, name, isPlayer,
    skill: skill ?? null,
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: false,
    drifting: false,
    offTrack: false,
    speed: 0,
    kmh: 0,
    nearestIndex: 0,
    progress: 0,
    lap: 0,
    lapStartProgress: 0,
    checkpointsHit: 0,
    lapTimes: [],
    lapStartTime: 0,
    finished: false,
    finishTime: 0,
    shake: 0,
  };
}

/**
 * One physics step. `drive` is { steer (-1..1), throttle (0..1), brake (0..1),
 * handbrake (bool) }. `onTrack` tells whether the car is on asphalt; off it the
 * car drags hard. Returns nothing; the car is mutated.
 */
export function stepCar(car, drive, dt, onTrack) {
  const spec = PLAYER_CAR;
  const fwdX = Math.cos(car.angle);
  const fwdY = Math.sin(car.angle);
  const forwardSpeed = car.vx * fwdX + car.vy * fwdY;
  const speedAbs = Math.hypot(car.vx, car.vy);

  // Steering bites harder at low speed and lightens as the car goes faster.
  const steerAuthority = clamp(1.15 - speedAbs / 520, 0.35, 1.15);
  const steerRate = spec.steerRate * steerAuthority * (drive.handbrake ? 1.5 : 1);
  car.angle += drive.steer * steerRate * dt * (forwardSpeed >= 0 ? 1 : -1) * clamp(Math.abs(forwardSpeed) / 60 + 0.25, 0, 1);

  // Engine and brakes push along the heading.
  let accel = 0;
  if (drive.throttle > 0) accel += spec.accel * drive.throttle;
  if (drive.brake > 0) {
    accel -= forwardSpeed > 5 ? spec.brake * drive.brake : -spec.reverseAccel * drive.brake;
  }
  const newFwdX = Math.cos(car.angle);
  const newFwdY = Math.sin(car.angle);
  car.vx += newFwdX * accel * dt;
  car.vy += newFwdY * accel * dt;

  // Grip: kill sideways velocity. Handbrake (or grass) keeps the slide alive.
  const grip = drive.handbrake ? spec.driftGrip : onTrack ? spec.grip : spec.grip * 0.45;
  const fSpeed = car.vx * newFwdX + car.vy * newFwdY;
  const latX = car.vx - newFwdX * fSpeed;
  const latY = car.vy - newFwdY * fSpeed;
  const keep = Math.exp(-grip * dt);
  car.vx = newFwdX * fSpeed + latX * keep;
  car.vy = newFwdY * fSpeed + latY * keep;

  // Drag: air always, grass and sand much more.
  const drag = onTrack ? 0.12 : spec.offTrackDrag;
  const damp = Math.exp(-drag * dt);
  car.vx *= damp;
  car.vy *= damp;

  // Top speed, and a hard cap on reversing.
  const fwd2 = car.vx * newFwdX + car.vy * newFwdY;
  const top = car.skill ? spec.maxSpeed * car.skill.maxFactor : spec.maxSpeed;
  if (fwd2 > top) {
    const excess = fwd2 - top;
    car.vx -= newFwdX * excess;
    car.vy -= newFwdY * excess;
  } else if (fwd2 < -spec.maxReverse) {
    const excess = fwd2 + spec.maxReverse;
    car.vx -= newFwdX * excess;
    car.vy -= newFwdY * excess;
  }

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.kmh = Math.round(car.speed * KMH_PER_PXS);
  const slide = Math.hypot(car.vx - newFwdX * fwd2, car.vy - newFwdY * fwd2);
  car.drifting = drive.handbrake && car.speed > 90 && slide > 40;
  if (car.shake > 0) car.shake = Math.max(0, car.shake - dt * 3);
}

/**
 * What a rival does this step: chase a point ahead on the centreline, brake for
 * the corner, and rubber-band a little toward the player's progress so the field
 * stays close all race.
 */
export function aiDrive(car, track, playerProgress, dt) {
  const skill = car.skill;
  const ahead = clamp(car.speed * 0.45, 60, skill.lookahead);
  const targetIndex = car.nearestIndex + Math.round(ahead / (track.total / track.count));
  const target = track.pointAt(targetIndex);
  const wantAngle = Math.atan2(target.y - car.y, target.x - car.x);
  const turn = angleDiff(wantAngle, car.angle);
  const steer = clamp(turn * 2.4, -1, 1);

  // Slow for the bend ahead; brake earlier on a tight one.
  const corner = track.cornerSpeed(car.nearestIndex, PLAYER_CAR.maxSpeed * skill.maxFactor);
  const wantSpeed = corner * skill.brakeEarly + 12;
  let throttle = 0;
  let brake = 0;
  if (car.speed < wantSpeed) throttle = 1;
  else if (car.speed > wantSpeed + 25) brake = 1;

  // Rubber-band: catch up when far behind the player, ease off when far ahead.
  let boost = 0;
  const gap = playerProgress - car.progress;
  if (gap > track.total * RUBBER_BAND.behind) boost = RUBBER_BAND.boost;
  else if (gap < -track.total * RUBBER_BAND.ahead) boost = -RUBBER_BAND.slow;
  if (boost !== 0) {
    // Nudge the throttle target rather than teleporting speed.
    if (boost > 0 && brake === 0) throttle = 1;
    if (boost < 0 && throttle === 1 && car.speed > wantSpeed * 0.92) throttle = 0.55;
  }
  return { steer, throttle, brake, handbrake: false };
}

/** The autopilot that drives the player's car in screenshot scenes. */
export function autopilotDrive(car, track) {
  const skill = car.skill ?? { maxFactor: 0.98, lookahead: 145, brakeEarly: 1.0 };
  return aiDrive({ ...car, skill }, track, car.progress, 0);
}

export { AI_SKILLS };
