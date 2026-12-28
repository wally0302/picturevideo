// Nikon FM2 with a 50mm f/1.8, and Ricoh GR Digital III. Modelled in millimetres: x right, y up, lens towards +z.
import * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { add, box, cyl, fluted, lathe, mat, paint, puck } from "./room.js";
import { rng } from "./art.js";

const MM = .0092; // same scale as the 35mm cartridges
const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const hide = paint(512, 512, (g, W, H) => { // pebbled leatherette
  const r = rng(77); g.fillStyle = "#333"; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) { const x = r() * W, y = r() * H, q = 5 + r() * 7, v = 130 + r() * 110; g.fillStyle = `rgb(${v},${v},${v})`; for (const a of [-W, 0, W]) for (const b of [-H, 0, H]) { g.beginPath(); g.ellipse(x + a, y + b, q, q * .7, r() * 3, 0, 7); g.fill(); } }
}, false);
hide.wrapS = hide.wrapT = THREE.RepeatWrapping; hide.repeat.set(.03, .03); // extrusions carry UVs in millimetres
const hideBox = hide.clone(); hideBox.repeat.set(1.6, 2);
const chrome = mat("#b9b7b1", .36, .8), steel = mat("#d3d1cb", .22, .95), black = mat("#141416", .42), satin = mat("#1d1d20", .6), leather = mat("#1b1b1d", .62, 0, { bumpMap: hide, bumpScale: 1.6 });
chrome.userData.shine = .07; // satin chrome is even all over
const coated = (color, t) => new THREE.MeshPhysicalMaterial({ color, roughness: .02, metalness: .3, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [t, t], envMapIntensity: 5 });

// Takes the points off an outline: each corner becomes a short curve reaching r along both sides
const soften = (pts, r) => pts.flatMap((p, i) => { const at = q => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.min(.45, r / d); return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; }, a = at(pts.at(i - 1)), c = at(pts[(i + 1) % pts.length]);
  return [0, .25, .5, .75, 1].map(t => [0, 1].map(j => (1 - t) ** 2 * a[j] + 2 * t * (1 - t) * p[j] + t * t * c[j])); });
const shape = pts => new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
// Extrude a plan (x, z) upwards from y0 to y1
function rise(pts, y0, y1, b = 0) { const g = new THREE.ExtrudeGeometry(shape(pts), { depth: y1 - y0 - b * 2, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 3 }); g.rotateX(-Math.PI / 2); g.translate(0, y0 + b, 0); return toCreasedNormals(g, .5); }
// Extrude a front outline (x, y) from z0 to z1
function push(pts, z0, z1, b = 0) { const g = new THREE.ExtrudeGeometry(shape(pts), { depth: z1 - z0 - b * 2, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 3 }); g.translate(0, 0, z0 + b); return toCreasedNormals(g, .5); }
function knurl(r, h, n, depth = .5, hole = 0) { const s = n < 100 ? fluted(r, n, depth) : new THREE.Shape(); if (n >= 100) for (let i = 0; i <= n * 2; i++) { const a = i / n * Math.PI, q = i % 2 ? r : r - depth; s[i ? "lineTo" : "moveTo"](Math.cos(a) * q, Math.sin(a) * q); } if (hole) s.holes.push(new THREE.Path().absarc(0, 0, hole, 0, Math.PI * 2)); const b = n < 100 ? .3 : 0, g = new THREE.ExtrudeGeometry(s, { depth: h - b * 2, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 1 }); g.translate(0, 0, b); g.rotateX(-Math.PI / 2); return g; }
function words(parent, text, font, w, h, x, y, z, color, more = {}) {
  const map = paint(512, Math.round(512 * h / w), (g, W, H) => { g.fillStyle = color; g.font = font(H); g.textAlign = "center"; g.textBaseline = "middle"; const k = W * .96 / g.measureText(text).width; g.translate(W / 2, H / 2); g.scale(k, 1); if (more.outline) { g.lineWidth = H * .07; g.strokeStyle = color; g.strokeText(text, 0, 0); } else g.fillText(text, 0, 0); });
  return add(parent, new THREE.PlaneGeometry(w, h), mat("#ffffff", .5, 0, { map, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }), x, y, z, false);
}
// Lettering that runs around the front of a lens
function ringText(parent, text, rOut, y, start, sweep, size) {
  const map = paint(512, 512, (g, W) => { g.fillStyle = "#e9e7e0"; g.font = `600 ${size}px ${SANS}`; g.textAlign = "center"; g.textBaseline = "middle"; g.translate(W / 2, W / 2);
    const all = g.measureText(text).width; // spaced by each letter's own width
    [...text].forEach((c, i) => { g.save(); g.rotate(start + sweep * (g.measureText(text.slice(0, i)).width + g.measureText(c).width / 2) / all); g.translate(0, sweep > 0 ? -W * .435 : W * .435); g.fillText(c, 0, 0); g.restore(); }); });
  const m = add(parent, new THREE.CircleGeometry(rOut, 64), mat("#ffffff", .5, 0, { map, transparent: true, depthWrite: false }), 0, y, 0, false); m.rotation.x = -Math.PI / 2; return m;
}
const axis = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.x = Math.PI / 2; parent.add(g); return g; }; // local +y points out of the lens

export function fm2() {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g); g.scale.setScalar(MM);
  const plan = (d = 0) => { const X = 71 - d, Z = 16.5 - d, c = 9; return soften([[-X + c, -Z], [X - c, -Z], [X, -Z + c], [X, Z - c], [X - c, Z], [-X + c, Z], [-X, Z - c], [-X, -Z + c]], 2.6); };
  add(g, rise(plan(), 0, 5.5, .7), chrome); add(g, rise(plan(.5), 5.5, 54.8), leather); add(g, rise(plan(.2), 54.8, 56.6), black); add(g, rise(plan(), 56.6, 69, .9), chrome);
  // Lens housing and prism
  add(g, push(soften([[-12, 3], [32, 3], [39.5, 19], [37, 69], [-16, 69], [-18.5, 19]], 2), 8, 22, 1.2), chrome);
  let prism = push(soften([[-14.5, 68.5], [-12.5, 79], [-.8, 90], [21.8, 90], [33.5, 79], [35.5, 68.5]], 1.6), -15, 23, 1); const p = prism.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) p.setZ(i, 23 - (p.getY(i) - 68.5) * .3);
  prism = toCreasedNormals(prism, .5); add(g, prism, chrome);
  add(g, box(52, 1.6, 2, .5), chrome, 10.5, 71, 22.8);
  for (const k of [-1, 1]) { const pad = add(g, box(14.5, .7, 25, .2), leather, 10.5 + k * 17.4, 84.7, -2.5); pad.rotation.z = -k * .755; }
  add(g, box(17, 2.2, 15, .4), steel, 10.5, 91, -6); add(g, box(11, 1, 15.4, .2), black, 10.5, 92, -6);
  words(g, "Nikon", H => `700 ${H * .82}px ${SANS}`, 28, 8.5, 10.5, 79.4, 20.15, "#101012").rotation.x = -Math.atan(.3);
  words(g, "FM2", H => `700 ${H * .8}px Rockwell, "Rockwell Std", Georgia, serif`, 16.5, 6.6, -45, 62.2, 16.65, "#1a1a1c", { outline: true });
  // Top plate: advance lever, release, shutter dial; rewind crank on the other side
  add(g, knurl(11.8, 7.5, 40), satin, -26, 72.4, -2); add(g, puck(11.2, 11.8, 4, .5), black, -26, 70.8, -2);
  const dial = paint(512, 512, (q, W) => { q.fillStyle = "#121214"; q.fillRect(0, 0, W, W); q.translate(W / 2, W / 2); q.textAlign = "center"; q.textBaseline = "middle"; q.font = `700 46px ${SANS}`;
    ["B", "1", "2", "4", "8", "15", "30", "60", "125", "250", "500", "1000", "2000", "4000", "X200"].forEach((t, i) => { q.save(); q.rotate(-i / 15 * Math.PI * 2); q.translate(0, -W * .4); q.fillStyle = t === "125" || t === "X200" ? "#e0452f" : "#f0ede4"; q.fillText(t, 0, 0, 74); q.restore(); }); });
  add(g, new THREE.CircleGeometry(11.2, 48), mat("#ffffff", .5, 0, { map: dial }), -26, 80.05, -2, false).rotation.x = -Math.PI / 2; add(g, puck(2.6, 2.6, .8, .25, 28), steel, -26, 80.2, -2);
  add(g, puck(6.4, 6.6, 7, .7), black, -44, 72, 5); add(g, puck(3.8, 3.8, 1.8, .5, 36), steel, -44, 76.2, 5);
  add(g, puck(6.6, 7, 4.6, .6), black, -56.5, 71, -2); add(g, puck(5.6, 5.8, 1, .3), steel, -56.5, 73.7, -2); add(g, box(26, 3, 6, 1.2), black, -45, 71.5, -11).rotation.y = -.18;
  add(g, puck(11, 12.5, 2, .5), black, 53, 70, -1); add(g, knurl(10, 6, 44), satin, 53, 71, -1); add(g, puck(8.4, 8.4, .8, .25), steel, 53, 77.4, -1); add(g, box(15, 1.4, 4, .5), steel, 53, 78.3, -1).rotation.y = .5;
  // Front: flash terminal cap, self-timer, lens release, strap lugs
  const cap = axis(g, 53, 61, 16.4); add(cap, knurl(4.6, 1.8, 30, .35), satin); add(cap, puck(3.5, 3.6, .5, .2, 36), black, 0, 1.95, 0);
  add(g, box(6, 19, 2.4, 1.2), black, -30, 25, 17.2); add(g, box(2.2, 7.5, .8, .3), mat("#e6dcc0", .5), -30.6, 29.5, 18.5); add(axis(g, -28.6, 17.5, 17), puck(5.2, 5.4, 3, .6), black);
  const rel = axis(g, 47.5, 32.5, 16.4); add(rel, puck(5, 5.4, 3, .6), black, 0, 1, 0); add(rel, new THREE.TorusGeometry(3.4, .6, 10, 32), steel, 0, 2.7, 0).rotation.x = Math.PI / 2;
  for (const k of [-1, 1]) add(g, new THREE.TorusGeometry(3, .9, 10, 28), steel, k * 71.5, 57, 6).rotation.y = k * .6;
  // Nikkor 50mm f/1.8
  const l = axis(g, 10.5, 33, 22); add(l, cyl(31.8, 32.2, 2.4, 96), steel, 0, 1.2, 0);
  add(l, lathe([[28, 2.4], [30.4, 2.4], [31.2, 3.4], [31.2, 12.4], [30, 13.2], [28.4, 13.4], [28.4, 18], [30, 18.6]], 96), black);
  add(l, knurl(31.9, 3.6, 36, .9, 27), black, 0, 3.4, 0);
  const stops = paint(2048, 64, (q, W, H) => { q.fillStyle = "#141416"; q.fillRect(0, 0, W, H); q.font = `700 44px ${SANS}`; q.textAlign = "center"; q.textBaseline = "middle"; ["22", "16", "11", "8", "5.6", "4", "2.8", "1.8"].forEach((t, i) => { q.fillStyle = ["#f0862e", "#5fa8d8", "#e8d24a", "#e589b4", "#79c36a", "#f0ede4", "#f0ede4", "#f0ede4"][i]; for (const o of [0, W / 2]) q.fillText(t, o + 80 + i * 122, H / 2); }); });
  add(l, cyl(31.3, 31.3, 4, 96, true), mat("#ffffff", .45, 0, { map: stops }), 0, 10, 0, false); add(l, cyl(28.6, 28.6, 1, 96), steel, 0, 14.6, 0);
  add(l, knurl(31.6, 11, 56, .8), satin, 0, 18.4, 0);
  add(l, lathe([[31, 29.4], [30.2, 30], [30.2, 34.5], [29.4, 35.2], [27.6, 35.2], [27, 34.4], [26.4, 31], [18.6, 29.2], [18, 28]], 96), black);
  ringText(l, "NIKKOR  50mm  1:1.8  ", 26.5, 31.3, -1.4, 4.6, 40);
  const eye = add(l, new THREE.SphereGeometry(32, 48, 20, 0, Math.PI * 2, 0, .6), coated("#0d1430", 300), 0, -1.2, 0, false); eye.castShadow = false; eye.material.userData.round = true;
  return root;
}

// Rounded rectangle, as an outline or as a hole
function rrect(w, h, r, x = 0, y = 0, P = THREE.Shape) { const p = new P(), a = w / 2 - r, b = h / 2 - r, q = Math.PI / 2; p.absarc(x + a, y + b, r, 0, q); p.absarc(x - a, y + b, r, q, q * 2); p.absarc(x - a, y - b, r, q * 2, q * 3); p.absarc(x + a, y - b, r, q * 3, q * 4); p.closePath(); return p; }
// Extrude any outline, keeping curves smooth and edges crisp. solid: up from y0 to y1 (outline is x, -z); plate: forward from z0 to z1.
const extrude = (s, d, b) => toCreasedNormals(new THREE.ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 5, curveSegments: 20 }).translate(0, 0, b), .5);
const solid = (s, y0, y1, b = 0) => extrude(s, y1 - y0, b).rotateX(-Math.PI / 2).translate(0, y0, 0);
const plate = (s, z0, z1, b = 0) => extrude(s, z1 - z0, b).translate(0, 0, z0);

export function grd3() {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g); g.scale.setScalar(MM);
  // Magnesium with a fine speckled paint; grip in leather-grained rubber
  const speck = paint(512, 512, (q, W, H) => { const r = rng(31); q.fillStyle = "#777"; q.fillRect(0, 0, W, H); for (let i = 0; i < 9000; i++) { const v = 60 + r() * 195; q.fillStyle = `rgb(${v},${v},${v})`; q.beginPath(); q.arc(r() * W, r() * H, 1 + r() * 2.2, 0, 7); q.fill(); } }, false);
  speck.wrapS = speck.wrapT = THREE.RepeatWrapping; speck.repeat.set(.07, .07);
  const grain = hide.clone(); grain.repeat.set(.058, .058);
  const shell = mat("#44464a", .44, .3, { bumpMap: speck, bumpScale: .45 }), rubber = mat("#303032", .6, 0, { bumpMap: grain, bumpScale: 1.5 });
  const gap = mat("#050506", .9), gloss = mat("#19191b", .2, .3), ring = mat("#333337", .38, .35), white = "#dcdbd6";
  // Seen from above: flat back, front face at z = 9, the grip swelling out to z = 14 on the left
  const body = new THREE.Shape(); body.moveTo(-50.3, 11); body.lineTo(50.3, 11); body.quadraticCurveTo(54.3, 11, 54.3, 7); body.lineTo(54.3, -5.5); body.quadraticCurveTo(54.3, -9, 50.8, -9); body.lineTo(-14, -9);
  body.bezierCurveTo(-19, -9, -21, -14, -27, -14); body.lineTo(-43, -14); body.bezierCurveTo(-51, -14, -54.3, -10, -54.3, -3); body.lineTo(-54.3, 7); body.quadraticCurveTo(-54.3, 11, -50.3, 11);
  add(g, solid(body, 0, 59.8, 1.9), shell);
  const sleeve = d => { const s = new THREE.Shape(); s.moveTo(-15.8 - d, 0); s.lineTo(-15.8 - d, -9.15 - d); s.bezierCurveTo(-19.6, -9.8 - d, -21.4, -14 - d, -27, -14 - d); s.lineTo(-43, -14 - d); s.bezierCurveTo(-51.2, -14 - d, -54.3 - d, -10, -54.3 - d, -3); s.lineTo(-54.3 - d, 7); s.quadraticCurveTo(-54.3 - d, 11 + d, -50.3, 11 + d); s.lineTo(-44, 11 + d); s.lineTo(-44, 0); s.closePath(); return s; };
  add(g, solid(sleeve(.06), 2.5, 46.6), gap); add(g, solid(sleeve(.42), 3, 46.1, .3), rubber);
  add(g, box(.4, 55, .5, .1), gap, -15.9, 29.5, 8.95);
  // Top cover seam, which rises over the lens collar; pop-up flash lid at the right
  const LX = 15, LY = 27.5, line = (w, h, d, x, y, z) => add(g, new THREE.BoxGeometry(w, h, d), gap, x, y, z, false);
  line(12, .32, .3, -9.9, 47, 9); line(17.6, .32, .3, 42.6, 47, 9); line(.3, .32, 13, 54.3, 47, .4);
  const over = add(g, new THREE.TorusGeometry(27.45, .17, 6, 48, 1.59), gap, LX, LY, 9.02, false); over.rotation.z = .776;
  line(22.6, .4, .3, 39.9, 53, 9); line(.3, .4, 13, 54.3, 53, .4); line(.4, 5.2, .3, 28.6, 55.4, 9); line(.4, .3, 18, 28.6, 59.8, -1.9);
  // Microphone slot, autofocus window
  const mic = add(g, box(2, .8, .5, .2), gap, -18.4, 50.2, 9.75); mic.rotation.y = -.5;
  const af = axis(g, -9.6, 51.4, 9); add(af, new THREE.TorusGeometry(2.35, .4, 10, 40), gloss, 0, .15, 0).rotation.x = Math.PI / 2; add(af, new THREE.SphereGeometry(2.7, 32, 14, 0, Math.PI * 2, 0, 1), mat("#8d9599", .08, .75, { envMapIntensity: 3 }), 0, -1.1, 0);
  words(g, "GR", H => `700 ${H * .95}px ${SANS}`, 10, 6.9, 41, 8.1, 9.08, white); words(g, "DIGITAL", H => `700 ${H * .92}px ${SANS}`, 10, 2.6, 41, 3.7, 9.08, white);
  add(axis(g, 43.6, LY, 9), cyl(.5, .5, .2, 16), mat(white, .5));

  // Raised collar, removable knurled ring, and the barrel drawn back inside it, as when switched off
  const l = axis(g, LX, LY, 9);
  add(l, lathe([[27.3, 0], [26.7, .9], [25.4, 1.6], [24.9, 2.2], [24.2, 2.2]], 128), shell);
  add(l, lathe([[24, 1.4], [24, 3.2]], 128), ring); add(l, knurl(24.3, 2.3, 170, .42, 22), mat("#85858b", .34, .6), 0, 3.1, 0);
  add(l, lathe([[24, 5.4], [23.5, 5.9], [21.2, 6], [20.7, 5.5], [20.6, 3.6]], 128), ring); add(l, lathe([[20.6, 3.4], [20.2, 4.7], [19.7, 5], [18.9, 4.9], [18.7, 2.6]], 128), gloss);
  add(l, lathe([[18.7, 2.4], [18.4, 3.9], [17.8, 4.4], [16.4, 4.4], [16, 3.8], [15.9, 2.8]], 128), mat("#2c2c2f", .36, .25)); add(l, lathe([[15.6, 2.6], [15.6, 4.7], [15.2, 5]], 128), mat("#37373b", .4, .25));
  // Face of the lens: a square window stepping down to the closed shutter blades
  const f = new THREE.Group(); f.position.set(LX, LY, 9 - 20.6); g.add(f);
  const face = new THREE.Shape(); face.absarc(0, 0, 15.3, 0, Math.PI * 2); face.holes.push(rrect(19.4, 16.6, 5.4, 0, .6, THREE.Path)); add(f, plate(face, 24.4, 25.6), mat("#303033", .46, .2));
  [[19.6, 16.8, 5.5, 25.95], [18.5, 15.6, 4.8, 25.3], [17.4, 14.4, 4, 24.7], [16.3, 13.2, 3.2, 24.1]].forEach(([w, h, r, z], i) => { const s = rrect(w, h, r, 0, .6); s.holes.push(i < 3 ? rrect(w - 1.1, h - 1.2, r - .6, 0, .6, THREE.Path) : rrect(14.4, 11.2, 1.4, 0, .6, THREE.Path)); add(f, plate(s, z - 1.4, z), i % 2 ? mat("#1c1c1e", .5, .2) : mat("#48484c", .4, .3)); });
  add(f, plate(rrect(15, 11.8, 1.4, 0, .6), 22.4, 22.9), gap);
  const blade = mat("#3a3a3e", .4, .3);
  for (const [pts, z] of [[[[-7.3, 6.4], [7.3, 6.4], [7.3, 4.9], [-7.3, 2.3]], 23.1], [[[-7.3, 2], [7.3, 4.6], [7.3, .9], [-7.3, -2.6]], 23.4], [[[-7.3, -2.9], [7.3, .6], [7.3, -5.2], [-7.3, -5.2]], 23.1]]) add(f, plate(shape(pts), z - .4, z, .08), blade);
  ringText(l, "GR LENS  f=6.0mm 1:1.9", 15.2, 5.12, .98, -1.96, 38);

  // Top plate: accessory shoe, power, shutter release, mode dial with its lock
  const metal = mat("#3d3d41", .32, .5), T = 59.8;
  add(g, box(20.6, 1.4, 18, .3), metal, LX, T + .5, -2); for (const k of [-1, 1]) { add(g, box(1.5, 1.9, 18, .3), metal, LX + k * 9.5, T + 1.6, -2); add(g, box(3.6, .7, 18, .25), metal, LX + k * 8.5, T + 2.4, -2); }
  add(g, box(12.4, .5, 11, .15), gloss, LX, T + 1.4, -1); add(g, cyl(1.1, 1.1, .3, 20), steel, LX, T + 1.75, -1);
  add(g, cyl(3.4, 3.7, .7, 40), gloss, -19, T + .2, -5.5); add(g, cyl(2.5, 2.6, .8, 32), metal, -19, T + .5, -5.5); add(g, cyl(1, 1, .3, 20), mat("#2f9a62", .4, 0, { emissive: "#1f7a48", emissiveIntensity: .35 }), -19, T + 1, -5.5);
  const power = words(g, "POWER", H => `700 ${H * .9}px ${SANS}`, 9, 2, -9.6, T + .06, -5.5, white); power.rotation.set(-Math.PI / 2, 0, Math.PI);
  add(g, solid(rrect(15.6, 8.4, 4.1, -29.6, -3), T - .3, T + .35, .2), gap); add(g, solid(rrect(14, 6.8, 3.3, -29.6, -3), T, T + 2.1, .7), metal);
  const modes = paint(512, 512, (q, W) => { q.fillStyle = "#19191b"; q.fillRect(0, 0, W, W); q.translate(W / 2, W / 2); q.textAlign = "center"; q.textBaseline = "middle"; q.font = `700 56px ${SANS}`;
    ["", "P", "A", "S", "M", "SCENE", "MY1", "MY2", "MY3"].forEach((t, i) => { q.save(); q.rotate(i / 9 * Math.PI * 2); q.translate(0, -W * .385); if (t) { q.fillStyle = "#eceae4"; q.fillText(t, 0, 0, 92); } else { q.fillStyle = "#3fae6c"; q.fillRect(-36, -22, 72, 48); q.fillRect(-14, -32, 28, 12); q.fillStyle = "#19191b"; q.beginPath(); q.arc(0, 3, 14, 0, 7); q.fill(); } q.restore(); }); });
  add(g, knurl(7.8, 3.6, 60, .4), ring, -44.2, T - .4, -3); const top = add(g, new THREE.CircleGeometry(7.4, 48), mat("#ffffff", .5, 0, { map: modes }), -44.2, T + 3.24, -3, false); top.rotation.set(-Math.PI / 2, 0, 2.4);
  add(g, cyl(2.1, 2.3, 2.6, 28), gloss, -42.6, T + .8, 7);
  for (const k of [-1, 1]) add(g, box(1.4, 5.4, 2.6, .6), metal, k * 54.6, 51.5, -4);
  return root;
}