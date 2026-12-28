// Pure Web Audio API synthesis for mechanical projector, drawer, print, and fan sounds.
let ctx, master, fan, on = true;
try { on = localStorage.getItem("wedding-projector-sound") !== "off"; } catch {}

const session = () => {
  try {
    if (navigator.audioSession) navigator.audioSession.type = on ? "playback" : "ambient";
  } catch {}
};
session();

let asked = 0;
function start() {
  if (!ctx) {
    ctx = new (window.AudioContext ?? window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = on ? 1 : 0;
    master.connect(ctx.destination);
  }
  if (ctx.state === "running") asked = 0;
  else if (!(navigator.audioSession && document.hidden)) {
    asked ||= performance.now();
    ctx.resume().catch(() => {});
  }
}

const late = () => asked && performance.now() - asked > 300;
for (const type of ["pointerup", "touchend", "click", "keydown"]) {
  addEventListener(type, () => { if (ctx?.state !== "running") start(); }, { capture: true, passive: true });
}
if (navigator.audioSession) {
  document.addEventListener("visibilitychange", () => {
    if (ctx) document.hidden ? ctx.suspend().catch(() => {}) : start();
  });
}

function noise(seconds) {
  const b = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource();
  s.buffer = b;
  return s;
}

function burst(when, freq, q, level, decay) {
  if (late()) return;
  const s = noise(decay), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + when;
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(.0001, t + decay);
  s.connect(f).connect(g).connect(master);
  s.start(t);
}

function thump(when, freq, level, decay) {
  if (late()) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + when;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * .5, t + decay);
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(.0001, t + decay);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + decay);
}

export const sound = {
  get on() { return on; },
  toggle() {
    on = !on;
    try { localStorage.setItem("wedding-projector-sound", on ? "on" : "off"); } catch {}
    session();
    if (master) master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, .05);
  },
  pick() { start(); burst(0, 3200, 1, .12, .05); },
  print() {
    start();
    for (let i = 0; i < 6; i++) {
      burst(i * .075, 1500 + (i % 2) * 500, 3, .09, .05);
      thump(i * .075, 95, .06, .05);
    }
    burst(.42, 1300, .5, .13, .5);
  },
  peel() { start(); burst(0, 2400, .8, .1, .2); burst(.07, 3600, 1.2, .07, .12); },
  stick() { start(); burst(0, 700, 1, .16, .06); thump(.01, 130, .16, .06); },
  drop() { start(); burst(0, 1500, 1.2, .15, .04); },
  box() { start(); burst(0, 900, .7, .16, .16); burst(.05, 1700, .9, .09, .14); thump(.15, 150, .14, .07); },
  turn(sec, slots) {
    start();
    if (late()) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(70, t);
    o.frequency.linearRampToValueAtTime(105, t + sec * .5);
    o.frequency.linearRampToValueAtTime(65, t + sec);
    f.type = "lowpass";
    f.frequency.value = 520;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.09, t + .04);
    g.gain.setValueAtTime(.09, t + Math.max(.05, sec - .05));
    g.gain.linearRampToValueAtTime(0, t + sec);
    o.connect(f).connect(g).connect(master);
    o.start(t);
    o.stop(t + sec);
    const n = Math.min(slots, 14);
    for (let i = 1; i <= n; i++) burst(sec * i / n, 2400 + (i % 3) * 180, 4, .16, .025);
  },
  clunk() {
    start();
    burst(0, 1500, 1.2, .42, .05);
    burst(.012, 3400, 5, .2, .04);
    burst(.105, 720, 1.6, .5, .1);
    burst(.11, 2100, 8, .22, .09);
    thump(.1, 118, .55, .22);
    burst(.16, 1900, 3, .08, .04);
  },
  lamp() { start(); burst(0, 2600, 3, .4, .03); },
  eject() { start(); burst(0, 1200, 2, .4, .08); thump(.02, 120, .4, .12); },
  fan(running) {
    start();
    const t = ctx.currentTime;
    if (running && !fan) {
      const s = noise(3), f = ctx.createBiquadFilter(), o = ctx.createOscillator(), og = ctx.createGain(), g = ctx.createGain();
      s.loop = true;
      f.type = "lowpass";
      f.frequency.value = 420;
      o.type = "triangle";
      o.frequency.value = 118;
      og.gain.value = .12;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(.15, t + 1.4);
      s.connect(f).connect(g);
      o.connect(og).connect(g);
      g.connect(master);
      s.start();
      o.start();
      fan = { s, o, g };
    } else if (!running && fan) {
      const { s, o, g } = fan;
      fan = null;
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0, t, .35);
      o.frequency.linearRampToValueAtTime(60, t + 1.4);
      s.stop(t + 1.6);
      o.stop(t + 1.6);
    }
  },
};
