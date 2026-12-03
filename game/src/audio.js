// Synthesised sound only (WebAudio, no audio files): the engine hum follows
// speed, tyres squeal while drifting, and short beeps mark checkpoints, laps
// and the finish fanfare. Everything is guarded: no AudioContext, no sound,
// and the game plays on silently.
export function createAudio() {
  let context = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let noiseGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return true;
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return false;
      context = new AC();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(context.destination);
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineOsc2 = context.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 90;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineGain);
      engineOsc2.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineOsc2.start();
      // Looping noise for the tyre squeal, through a band-pass.
      const len = context.sampleRate;
      const buffer = context.createBuffer(1, len, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      filter.Q.value = 1.2;
      noiseGain = context.createGain();
      noiseGain.gain.value = 0;
      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(master);
      noise.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, dur, when, type, vol) {
    if (!context || !master) return;
    const osc = context.createOscillator();
    osc.type = type ?? 'sine';
    osc.frequency.value = freq;
    const gain = context.createGain();
    const t = context.currentTime + (when ?? 0);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol ?? 0.25, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  return {
    /** Call from a user gesture (or a key press): creates/resumes the context. */
    unlock() {
      if (ensure() && context.state === 'suspended') {
        context.resume().catch(() => {});
      }
    },
    /** Engine pitch from speed (0..1 of top speed), squeal while drifting. */
    engine(speedNorm, drifting, racing) {
      if (!context || !engineOsc) return;
      const t = context.currentTime;
      const rpm = 55 + speedNorm * 165;
      engineOsc.frequency.setTargetAtTime(rpm, t, 0.05);
      engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 4, t, 0.05);
      engineGain.gain.setTargetAtTime(racing ? 0.05 + speedNorm * 0.06 : 0, t, 0.08);
      noiseGain.gain.setTargetAtTime(drifting ? 0.12 : 0, t, 0.05);
    },
    checkpoint() {
      beep(880, 0.12, 0, 'sine', 0.22);
    },
    lap() {
      beep(660, 0.1, 0, 'sine', 0.22);
      beep(990, 0.16, 0.1, 'sine', 0.22);
    },
    go() {
      beep(523, 0.12, 0, 'square', 0.18);
      beep(784, 0.3, 0.12, 'square', 0.18);
    },
    count() {
      beep(440, 0.09, 0, 'square', 0.15);
    },
    finish() {
      const notes = [523, 659, 784, 1047];
      notes.forEach((n, i) => beep(n, 0.22, i * 0.14, 'triangle', 0.25));
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
