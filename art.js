// Procedural 2D canvas textures and dynamic per-photo slide window layout.
import * as THREE from "three";

export const SLIDE_SIZE = .62;
export const HAND_FONT = '"LXGW WenKai TC", Caveat, "Klee One", "PingFang TC", cursive, serif';

export function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const canvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
};

function texture(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Compute inner cutout window (w, h, vertical offset oy) inside the 0.62 x 0.62 slide mount for any photo aspect ratio.
export function windowFor(aspect = 1.5) {
  const a = Math.max(.5, Math.min(2.2, aspect || 1.5));
  if (a >= 1) {
    const w = Math.min(.44, .32 * a);
    const h = w / a;
    return { w, h, oy: .028 };
  }
  const h = Math.min(.40, .32 / a);
  const w = h * a;
  return { w, h, oy: .038 };
}

export function slideFace(place, seed, win = windowFor(1.5)) {
  const [c, g] = canvas(384, 384);
  g.fillStyle = "#ece7da";
  g.fillRect(0, 0, 384, 384);
  const r = rng(seed * 7);
  for (let i = 0; i < 1200; i++) {
    g.fillStyle = `rgba(90,70,40,${r() * .06})`;
    g.fillRect(r() * 384, r() * 384, 2, 2);
  }
  if (place) {
    const vBottom = (win.oy - win.h / 2) / SLIDE_SIZE + .5;
    const pyBottom = (1 - vBottom) * 384;
    const bandH = Math.max(46, 372 - pyBottom);
    const textY = pyBottom + bandH * .54;
    g.fillStyle = "#1f2a55";
    g.textAlign = "center";
    g.textBaseline = "middle";
    let size = Math.min(50, Math.floor(bandH * .56));
    do {
      g.font = `700 ${size}px ${HAND_FONT}`;
      size -= 2;
    } while (size > 20 && g.measureText(place).width > 332);
    g.save();
    g.translate(192, textY);
    g.rotate((r() - .5) * .055);
    g.fillText(place, 0, 0);
    g.restore();
  }
  return texture(c);
}

export function nameplate() {
  const [c, g] = canvas(1024, 160);
  g.fillStyle = "#26282a";
  g.textBaseline = "middle";
  g.font = '800 92px Rockwell, "Roboto Slab", Georgia, serif';
  g.fillText("Kodak", 10, 80);
  const w = g.measureText("Kodak").width;
  g.font = '400 92px "Helvetica Neue", Helvetica, Arial, sans-serif';
  g.fillText("Carousel S", w + 40, 80);
  return texture(c);
}

export function mottle(seed, dots, repeat) {
  const [c, g] = canvas(512, 512), r = rng(seed);
  g.fillStyle = "#999";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < dots; i++) {
    const s = 1 + r() ** 3 * 26, v = r() > .5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${.03 + r() * .05})`;
    const x = r() * 512, y = r() * 512;
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        g.beginPath();
        g.arc(x + ox, y + oy, s, 0, 7);
        g.fill();
      }
    }
  }
  const t = texture(c, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}

export function icon(name) {
  const [c, g] = canvas(128, 128);
  g.strokeStyle = "#fff";
  g.lineWidth = 15;
  g.lineCap = g.lineJoin = "round";
  g.beginPath();
  if (name === "power") {
    g.arc(64, 70, 38, -.95, Math.PI + .95);
    g.moveTo(64, 20);
    g.lineTo(64, 62);
  } else {
    const d = name === "back" ? 1 : -1;
    g.lineWidth = 12;
    g.fillStyle = "#fff";
    g.moveTo(64 + d * 21, 26);
    g.lineTo(64 - d * 33, 64);
    g.lineTo(64 + d * 21, 102);
    g.closePath();
    g.fill();
  }
  g.stroke();
  return texture(c);
}
