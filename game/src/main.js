// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, countdown
// and play, paused and results.
//
// ?seed=N fixes the random seed. ?shot=start|play|drift|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, LAPS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createTrack } from './track.js';
import { createWorld, EVENT_CHECKPOINT, EVENT_DRIFT, EVENT_FINISH, EVENT_HIT, EVENT_LAP, EVENT_OFFTRACK, PHASE_FINISHED } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = createTrack();
const world = createWorld(track, createRandom(seed));
const renderer = createRenderer(canvas, track);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

// A debug handle for the screenshot and probe tools (never part of the game).
window.__senja = {
  get screen() {
    return currentScreen;
  },
  get state() {
    return world.state;
  },
  get player() {
    const p = world.state.player;
    // The angle toward a point a little ahead on the centreline: a steering
    // hint for the probe tool, not part of the game.
    const ahead = track.pointAt(p.nearestIndex + 60);
    return {
      lap: p.lap,
      lapShown: Math.min(LAPS, p.lap + 1),
      pos: world.positionOf(p),
      kmh: p.kmh,
      speed: p.speed,
      x: Math.round(p.x),
      y: Math.round(p.y),
      offTrack: p.offTrack,
      finished: p.finished,
      progress: Math.round(p.progress),
      angle: p.angle,
      targetAngle: Math.atan2(ahead.y - p.y, ahead.x - p.x),
    };
  },
};

let currentScreen = SCREEN_TITLE;

function runShot(name) {
  const scene = stageShot(name, world);
  currentScreen = scene.screen;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastLights = 0;
  let wasRacing = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each lap.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    lastLights = 0;
    wasRacing = false;
    screen = SCREEN_PLAY;
    currentScreen = SCREEN_PLAY;
    announce('Race starting. Three laps, six racers.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    currentScreen = SCREEN_OVER;
    const totalMs = Math.round(world.state.raceTime * 1000);
    if (best === 0 || totalMs < best) {
      best = totalMs;
      saveBest(best);
    }
    audio.finish();
    announce(`Finished. Position ${world.positionOf(world.state.player)} of ${world.state.cars.length}. Total time ${renderer.formatTime(totalMs)}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      audio.unlock();
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      currentScreen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      currentScreen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    const events = world.step(STEP, input.drive());
    const state = world.state;
    if (state.phase === 'countdown' && state.lights !== lastLights) {
      lastLights = state.lights;
      if (state.lights > 0) audio.count();
    }
    if (state.go && !wasRacing) {
      wasRacing = true;
      audio.go();
    }
    if (events & EVENT_CHECKPOINT) audio.checkpoint();
    if (events & EVENT_LAP) {
      audio.lap();
      announce(`Lap ${Math.min(LAPS, state.player.lap + 1)} of ${LAPS}. Position ${world.positionOf(state.player)}.`);
    }
    if (events & EVENT_FINISH) endGame();
    else if (events & EVENT_HIT) announce(`Contact. Position ${world.positionOf(state.player)}.`);
    const player = state.player;
    audio.engine(player.speed / 320, player.drifting, screen === SCREEN_PLAY && state.phase !== 'countdown');
    void EVENT_DRIFT;
    void EVENT_OFFTRACK;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the race run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      currentScreen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Senja GP. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
