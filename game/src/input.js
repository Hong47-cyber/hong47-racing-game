// Keyboard and pointer input. Held keys give throttle, brake and steering; the
// handbrake is held too. One-shot presses (start or restart, pause, mute) are
// queued as bit flags and taken once by the loop, so a press between two frames
// is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const GAS = new Set(['ArrowUp', 'KeyW']);
const BRAKE = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const HANDBRAKE = new Set(['Space']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  let gas = false;
  let brake = false;
  let left = false;
  let right = false;
  let handbrake = false;
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (GAS.has(event.code)) gas = true;
    else if (BRAKE.has(event.code)) brake = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (HANDBRAKE.has(event.code)) {
      handbrake = true;
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (GAS.has(event.code)) gas = false;
    else if (BRAKE.has(event.code)) brake = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (HANDBRAKE.has(event.code)) handbrake = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    gas = false;
    brake = false;
    left = false;
    right = false;
    handbrake = false;
  });
  target.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  return {
    /** What the player wants this step: steer -1..1, throttle/brake 0..1, handbrake. */
    drive() {
      return {
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        throttle: gas ? 1 : 0,
        brake: brake ? 1 : 0,
        handbrake,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
