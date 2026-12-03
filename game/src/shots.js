// The screenshot scenes behind ?shot=start|play|drift|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered by
// the same autopilot that drives the rivals, so the frame is what a short game
// really looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { EVENT_FINISH, PHASE_FINISHED, PHASE_RACING } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_MAX_SECONDS = 90;
const END_LIMIT_SECONDS = 600;
const IDLE = { steer: 0, throttle: 0, brake: 0, handbrake: false };

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Skip the countdown and let the autopilot drive the player's car. */
function startRace(world) {
  world.reset();
  world.state.phase = PHASE_RACING;
  world.state.go = true;
  world.state.autopilotPlayer = true;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best time to show. start: five seconds of attract mode on the title screen.
 * play: a real race until the player is on lap 2 at speed. drift: a real race
 * until the player is quick into a bend, then a handbrake slide through it.
 * end: a full race, autopilot all the way to the results panel.
 */
export function stageShot(name, world) {
  const state = world.state;
  if (name === 'play') {
    startRace(world);
    let steps = 0;
    const maxSteps = PLAY_MAX_SECONDS / STEP;
    while (steps < maxSteps) {
      world.step(STEP, IDLE);
      steps += 1;
      const player = state.player;
      if (player.lap >= 1 && player.speed > 150) break;
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'drift') {
    startRace(world);
    let steps = 0;
    const maxSteps = PLAY_MAX_SECONDS / STEP;
    let turnDir = 1;
    // Drive until the player is quick AND really turning: the heading must have
    // swung a good way over the last half second, so a gentle straight never
    // counts as a corner — and only once the car is well past the start, so
    // the approach curve to the line cannot trigger it.
    let angleHistory = [];
    while (steps < maxSteps) {
      world.step(STEP, IDLE);
      steps += 1;
      angleHistory.push(state.player.angle);
      if (angleHistory.length > 30) angleHistory.shift();
      if (angleHistory.length < 30) continue;
      const swing = angleDiff(state.player.angle, angleHistory[0]);
      if (state.player.progress > 250 && state.player.speed > 240 && Math.abs(swing) > 0.18) {
        turnDir = swing > 0 ? 1 : -1;
        break;
      }
    }
    // A short slide: handbrake held, full lock in the turn's direction. Then
    // let the autopilot drive on for a moment, so the frame shows the car
    // back on the road with fresh tyre marks and smoke behind it.
    state.autopilotPlayer = false;
    for (let i = 0; i < 18; i += 1) {
      world.step(STEP, { steer: turnDir, throttle: 0.5, brake: 0, handbrake: true });
    }
    state.autopilotPlayer = true;
    for (let i = 0; i < 12; i += 1) world.step(STEP, IDLE);
    // If the slide still ran wide, drive on until the car is back on the
    // asphalt (the marks stay painted meanwhile), then take the frame.
    let recover = 0;
    while (state.player.offTrack && recover < 120) {
      world.step(STEP, IDLE);
      recover += 1;
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    startRace(world);
    const maxSteps = END_LIMIT_SECONDS / STEP;
    for (let index = 0; index < maxSteps; index += 1) {
      const events = world.step(STEP, IDLE);
      if (events & EVENT_FINISH) break;
      if (state.phase === PHASE_FINISHED) break;
    }
    return { screen: SCREEN_OVER, best: state.player.finishTime > 0 ? Math.round(state.player.finishTime * 1000) : 0 };
  }
  // start (and anything else): attract mode behind the title panel.
  world.reset();
  state.attract = true;
  state.phase = PHASE_RACING;
  for (let index = 0; index < START_SECONDS / STEP; index += 1) {
    world.step(STEP, IDLE);
  }
  return { screen: SCREEN_TITLE, best: 0 };
}
