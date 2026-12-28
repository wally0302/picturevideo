import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import * as art from "./art.js";
import { makeLight } from "./light.js";
import { photos as album } from "./photos.js";
import { BOX, cuttingMat, furnish, fluted, oak, photoPrint, slideBox, turned } from "./room.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { fm2, grd3 } from "./cameras.js";
import { sound } from "./sound.js";
import { join, scenePass, surroundings, worn } from "./finish.js";

// Keep chronological story order across chapters
const photos = [...album];

const $ = id => document.getElementById(id), body = document.body;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Only the photos in view hold up the first picture: the box that starts open, the three on the wall and any prints kept there. The rest follow once it shows.
const START = "求婚時刻", KEPT = "wedding-projector-wall";
const first3 = ["24", "38", "39"], kept = (() => { try { return JSON.parse(localStorage.getItem(KEPT)).prints.map(p => p.file); } catch { return []; } })();
const cache = new Map(), loader = new THREE.TextureLoader();
// Two retries, so one dropped request doesn't take the page down; a final failure isn't cached
async function fetchTexture(url, tries = 3) {
  try { const t = await loader.loadAsync(url); await t.image.decode?.().catch(() => {}); return t; } // decoded in the background, so it doesn't hold up a frame
  catch (e) { if (tries === 1) { cache.delete(url); throw e; } await new Promise(r => setTimeout(r, 400)); return fetchTexture(url, tries - 1); }
}
function load(url) {
  if (!cache.has(url)) cache.set(url, fetchTexture(url).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }));
  return cache.get(url);
}
const thumbs = photos.map(() => { const t = new THREE.Texture(); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }); // filled in as the photos arrive
const arrive = async i => { const t = await load(`photos/thumb/${photos[i].file}.jpg`); if (!thumbs[i].image) { thumbs[i].image = t.image; thumbs[i].needsUpdate = true; } };
const inView = photos.flatMap((p, i) => i === 0 || p.box === START || first3.includes(p.file) || kept.includes(p.file) ? [i] : []), missing = i => e => console.warn("Couldn't load", photos[i].file, e), viewReady = Promise.all(inView.map(i => arrive(i).catch(missing(i)))); // a photo that won't load leaves its slide dark, nothing worse
await Promise.race([window.handwriting, new Promise(r => setTimeout(r, 2500))]).catch(() => {});

// The percentage under the loading ring: here the code has arrived, and the room is about to be built
const progress = window.progress ?? (() => {}); await progress(.42, 3.4);
const renderer = new THREE.WebGLRenderer({ canvas: $("gl"), powerPreference: "high-performance" });
renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false;
// Soft shadows rely on the graphics card comparing depths. Where that is broken (the iPhone simulator, for one) everything would count as shaded and the lights
// would vanish, so try it on a single pixel first, and use plain shadows if it fails.
if (!compares(renderer.getContext())) renderer.shadowMap.type = THREE.BasicShadowMap;
renderer.resetState();
function compares(gl) {
  const make = (type, code) => { const o = gl.createShader(type); gl.shaderSource(o, "#version 300 es\nprecision highp float; " + code); gl.compileShader(o); return o; };
  const p = gl.createProgram(), v = make(gl.VERTEX_SHADER, "void main(){ gl_Position = vec4(0., 0., 0., 1.); gl_PointSize = 4.; }"), f = make(gl.FRAGMENT_SHADER, "uniform highp sampler2DShadow t; out vec4 c; void main(){ c = vec4(texture(t, vec3(.5, .5, .5))); }");
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p); gl.useProgram(p);
  const depth = gl.createTexture(), out = gl.createTexture(), target = gl.createFramebuffer(), px = new Uint8Array(4), set = (k, x) => gl.texParameteri(gl.TEXTURE_2D, k, x);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, out); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
  gl.bindTexture(gl.TEXTURE_2D, depth); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1, 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, new Uint32Array([0xffffffff])); // as far away as can be, so nothing is in its shade
  set(gl.TEXTURE_MIN_FILTER, gl.LINEAR); set(gl.TEXTURE_MAG_FILTER, gl.LINEAR); set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); set(gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); set(gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.viewport(0, 0, 1, 1); gl.drawArrays(gl.POINTS, 0, 1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.deleteFramebuffer(target); gl.deleteTexture(depth); gl.deleteTexture(out); gl.deleteProgram(p); gl.deleteShader(v); gl.deleteShader(f); return px[0] > 200;
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color("#0b0a09");
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
const camera = new THREE.PerspectiveCamera(34, 1, .1, 60);

const mat = (color, roughness = .6, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
function add(parent, geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
}
const cyl = (r1, r2, h, n = 64, open = false) => new THREE.CylinderGeometry(r1, r2, h, n, 1, open);

// ---------- Room ----------
const WALL = -4.6;
const wall = add(scene, new THREE.PlaneGeometry(30, 14), mat("#d0c2ac", .95, 0, { bumpMap: art.mottle(21, 1400, 7), bumpScale: .6 }), 0, 5, WALL);
wall.castShadow = false;
const deskNoise = art.mottle(8, 1800, 5), grain = oak();
const desk = add(scene, new RoundedBoxGeometry(40, .3, 24, 4, .06), mat("#ded2bb", .6, 0, { map: grain, roughnessMap: deskNoise }), 0, -.15, 7.2);

const EVENING = new THREE.Color("#ffd9b0"), DIM = new THREE.Color("#ffc793"); // warmer while projecting, so the dim wall stays cream, not olive
const key = new THREE.SpotLight("#ffd9b0", 46, 22, .6, 1, 2);
key.position.set(4.2, 7.2, 5.2); key.target.position.set(-.3, 0, 1.3);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 11; key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.camera.near = 3.5; // start measuring close to the things on the desk: from right at the lamp, the bias grows so large that shadows come loose from what casts them
scene.add(key, key.target);
const rim = new THREE.DirectionalLight("#8fa6d0", .5); rim.position.set(-6, 4, -2); scene.add(rim);

// Golden hour. The soft light in the room, all of it off screen and all of it out while a slide is showing:
// a faint glow beyond the right edge, and a paler bounce from the ceiling.
const side = new THREE.PointLight("#ffb070", 0, 16, 1.5); side.position.set(6.7, 1.9, WALL + 1.5); scene.add(side); // one light, not several: every material has to be prepared for each light there is
const wash = new THREE.SpotLight("#ffd9b8", 0, 16, .95, 1, 1.4); wash.position.set(-3.6, 6.4, .4); wash.target.position.set(-1.6, 1.9, WALL); scene.add(wash, wash.target);
// The low sun, through a window with blinds behind the viewer. The projector closes them, and they open again when it is switched off.
// The light goes through a small picture of the window: soft bands, each narrowing to a line as the slats turn. (Not drawn on a canvas, as Safari can't blur there.)
const PANE = 512, SLATS = 14, CLOSING = 1.2, BEAT = .35, cast = new Uint8Array(PANE * PANE * 4).fill(255), blinds = new THREE.DataTexture(cast, PANE, PANE);
blinds.magFilter = blinds.minFilter = THREE.LinearFilter;
const soft = (x, a, b, e) => THREE.MathUtils.smoothstep(x, a - e, a + e) * (1 - THREE.MathUtils.smoothstep(x, b - e, b + e));
const across = Float32Array.from({ length: PANE }, (_, i) => { const x = (i + .5) / PANE; return Math.pow(soft(x, .166, .488, .008) + soft(x, .506, .828, .008), 2.2); }); // two panes side by side
let slats = 1, topSlat = 0, climb = 0, through = 1, dawn = null, off = 9, gloom = 0; // 1 open, 0 shut; and the first one that lets light through
function turnSlats() {
  const open = slats * slats * (3 - 2 * slats), pitch = .0566, h = pitch * .66 * open, bright = Math.min(1, .25 + open * 1.1) * Math.min(1, open * 12);
  for (let j = 0; j < PANE; j++) {
    const y = 1 - (j + .5) / PANE - .107 + climb; let v = 0; // from the top of the window
    for (let k = Math.max(topSlat, Math.floor(y / pitch) - 1); k <= Math.min(SLATS - 1, Math.floor(y / pitch) + 1); k++) { const top = k * pitch + (pitch - h) / 2 - (1 - open) * pitch * .22; v += soft(y, top, top + h, .008); }
    v = Math.pow(Math.min(1, v) * bright, 2.2) * 255; for (let i = 0; i < PANE; i++) { const p = (j * PANE + i) * 4; cast[p] = cast[p + 1] = cast[p + 2] = across[i] * v; }
  }
  blinds.needsUpdate = true;
}
turnSlats();
const SUN = 800, sun = new THREE.SpotLight("#ffaa5c", SUN, 40, .36, .15, 2); sun.position.set(9.5, 5.6, 9.5); sun.target.position.set(-.6, .9, -3); sun.map = blinds;
// Once, when the room first opens, it rises: the light starts deep orange and high on the wall, and sinks into place as it turns gold.
// Only the picture of the window slides down (climb). Moving the sun itself would redraw every shadow on every frame, which made it stutter.
const RISING = 3.4, EMBER = new THREE.Color("#ee6a1f"), GOLD = new THREE.Color("#ffaa5c"); let risen = calm ? 1 : 0, rise = risen, waking = .6; // waking: seconds of the dim room before it starts
sun.castShadow = true; sun.shadow.mapSize.setScalar(Math.min(innerWidth, innerHeight) < 560 ? 1024 : 2048); sun.shadow.radius = 7; sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; sun.shadow.camera.near = 5; scene.add(sun, sun.target);

// ---------- Kodak Carousel S, 1963 (its lens points along local -z) ----------
const PJY = .12, pj = new THREE.Group(); pj.position.set(-2.3, PJY, .75); pj.rotation.set(.1, -.5, 0, "YXZ"); scene.add(pj);
const dark = mat("#212124", .5), metal = mat("#c9c6c0", .25, .9), orange = mat("#e0662a", .45);
const light1 = mat("#c3c7c4", .5), grey = mat("#5d6365", .55);
// A square slab with rounded corners and a fine bevel, standing on y
function slab(size, h, r = .07, b = .018) {
  const a = size / 2 - b, s = new THREE.Shape();
  s.moveTo(-a + r, -a); s.lineTo(a - r, -a); s.quadraticCurveTo(a, -a, a, -a + r); s.lineTo(a, a - r); s.quadraticCurveTo(a, a, a - r, a); s.lineTo(-a + r, a); s.quadraticCurveTo(-a, a, -a, a - r); s.lineTo(-a, -a + r); s.quadraticCurveTo(-a, -a, -a + r, -a);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - b * 2, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 10 }); g.rotateX(-Math.PI / 2); g.translate(0, b, 0); return toCreasedNormals(g, .6);
}
const R = 1.05, GATE = .6, TOP = .82;
add(pj, slab(R * 2, .348, .07, .022), grey, 0, .06, 0);
add(pj, slab(R * 2 - .06, .06, .05, .004), dark, 0, .39, 0); // the shadow line where the two halves meet
add(pj, slab(R * 2, .392, .07, .026), light1, 0, .428, 0);
for (const x of [-.8, .8]) { add(pj, cyl(.08, .09, .12, 24), dark, x, .03, .8); add(pj, cyl(.05, .05, .34, 24), dark, x, -.02, -.8); }

// Right side: lamp-house panel with the switches and pilot light on it, and the focus knob. The knob is mirrored on the left.
add(pj, new RoundedBoxGeometry(.03, .36, 1.02, 3, .012), grey, R + .005, .35, .42);
// Back: louvres for the lamp's heat, and a little of its glow
const VENT = -.26, vent = mat("#0c0b0b", .8, 0, { emissive: "#ff8a3a", emissiveIntensity: 0 }); add(pj, new THREE.BoxGeometry(.72, .25, .02), vent, VENT, .24, R - .002);
const gateLight = new THREE.PointLight("#ffc27a", 0, 1.1, 1.8); gateLight.position.set(GATE, TOP + .3, .16); pj.add(gateLight);
for (let i = 0; i < 7; i++) add(pj, new THREE.BoxGeometry(.74, .016, .03), grey, VENT, .12 + i * .04, R + .006);
for (const k of [-1, 1]) add(pj, new THREE.BoxGeometry(.016, .256, .03), grey, VENT + k * .362, .24, R + .006);
const knobGeo = toCreasedNormals(new THREE.ExtrudeGeometry(fluted(.142, 36, .009), { depth: .1, bevelSize: .008, bevelThickness: .008, bevelSegments: 3 }), .5); knobGeo.rotateY(Math.PI / 2);
add(pj, knobGeo, dark, R + .01, .42, -.7); add(pj, knobGeo, dark, -R - .12, .42, -.7);

const switches = new THREE.Group(); switches.position.set(R + .02, .35, .42); switches.rotation.y = Math.PI / 2; pj.add(switches);
add(switches, new RoundedBoxGeometry(.88, .22, .03, 3, .012), dark, 0, 0, .008); // .07 of grey on every side, and .045 of black round the buttons
const btn = (x, m) => add(switches, new RoundedBoxGeometry(.2, .13, .05, 3, .02), m, x, 0, .024);
const back = btn(-.295, metal), forward = btn(-.05, metal);
const pilot = mat("#4a2412", .4, 0, { emissive: "#ff7a2a", emissiveIntensity: 0 }); const onOff = btn(.325, pilot), keys = [back, forward, onOff]; onOff.scale.x = .7; // silver: back and forward; red: on and off, and it stays in while the lamp is on
const [backMark, forwardMark, powerMark] = keys.map((k, i) => {
  const size = i < 2 ? .075 : .078, map = art.icon(["back", "forward", "power"][i]);
  const m = add(k, new THREE.PlaneGeometry(size, size), mat(i < 2 ? "#17171a" : "#f3dcc4", .6, 0, { map, ...(i < 2 && { emissive: "#ffb066", emissiveMap: map, emissiveIntensity: 0 }), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }), 0, 0, .0256);
  m.scale.x = 1 / k.scale.x; m.castShadow = false; m.raycast = () => {}; return m;
});
const MARK_OFF = new THREE.Color("#f3dcc4"), MARK_ON = new THREE.Color("#3a1206"); // light on the dark red, dark on the glow
// Name on the back and front
const plate = mat("#ffffff", .6, 0, { map: art.nameplate(), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
const nameGeo = new THREE.PlaneGeometry(.96, .15);
add(pj, nameGeo, plate, .46, .64, R + .002).castShadow = false; // on the back, where this camera can see it
const front = add(pj, nameGeo, plate, -.46, .64, -R - .002); front.rotation.y = Math.PI; front.castShadow = false;

// Front: recessed lens and carrying handle
const barrel = new THREE.Group(); barrel.position.set(GATE, .43, -R); barrel.rotation.x = -Math.PI / 2; pj.add(barrel);
add(barrel, cyl(.3, .3, .02), dark); add(barrel, cyl(.21, .23, .16), dark, 0, .07, 0); add(barrel, new THREE.TorusGeometry(.2, .012, 10, 48), metal, 0, .15, 0).rotation.x = Math.PI / 2;
const glass = add(barrel, cyl(.165, .165, .012), mat("#111820", .08, .2, { emissive: "#ffe2b0", emissiveIntensity: 0 }), 0, .15, 0);
add(pj, new RoundedBoxGeometry(1, .13, .09, 3, .03), dark, -.38, .43, -R - .07);

// Recessed ring with index ticks, then the tray. The slot at 3 o'clock sits over the gate.
add(pj, cyl(.99, .99, .012, 96), dark, 0, TOP, 0);
const dummy = new THREE.Object3D(), ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(.03, .004, .007), mat("#e8e6df", .6), 80);
for (let i = 0; i < 80; i++) { const a = i / 40 * Math.PI; dummy.position.set(Math.cos(a) * .965, TOP + .008, Math.sin(a) * .965); dummy.rotation.set(0, -a, 0); dummy.updateMatrix(); ticks.setMatrixAt(i, dummy.matrix); }
pj.add(ticks);
const tray = new THREE.Group(); tray.position.y = TOP; pj.add(tray);
const trayMat = mat("#28282c", .42, 0, { side: THREE.DoubleSide });
add(tray, turned([[.24, .02], [.93, .02], [.93, .148], [.946, .152], [.946, .18], [.862, .18], [.84, .1], [.84, .04]], .008, 128, 3), trayMat); // the lip stands out over the ribs
add(tray, turned([[.2, .02], [.2, .348], [.285, .348], [.285, .02]], .014, 96), trayMat);
add(tray, cyl(.2, .2, .02), mat("#050506", .8), 0, .06, 0); add(tray, cyl(.06, .075, .2, 32), metal, 0, .13, 0);
const RIBS = 180, rib = new THREE.InstancedMesh(new THREE.BoxGeometry(.012, .11, .014), trayMat, RIBS);
for (let i = 0; i < RIBS; i++) { const a = i / RIBS * Math.PI * 2; dummy.position.set(Math.cos(a) * .932, .095, Math.sin(a) * .932); dummy.rotation.set(0, -a, 0); dummy.updateMatrix(); rib.setMatrixAt(i, dummy.matrix); }
tray.add(rib);
// Slot dividers: tall at the hub, sloping down at the rim, as on the real tray
const finShape = new THREE.Shape(); finShape.moveTo(.28, .03); finShape.lineTo(.28, .33); finShape.lineTo(.7, .33); finShape.lineTo(.87, .2); finShape.lineTo(.87, .03);
const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: .008, bevelEnabled: false }); finGeo.translate(0, 0, -.004);
const FINS = 80, fins = new THREE.InstancedMesh(finGeo, mat("#333338", .36), FINS);
for (let i = 0; i < FINS; i++) { dummy.position.set(0, 0, 0); dummy.rotation.set(0, (i + .5) / FINS * Math.PI * 2, 0); dummy.updateMatrix(); fins.setMatrixAt(i, dummy.matrix); }
fins.castShadow = fins.receiveShadow = true; tray.add(fins);

// Power cord: out of a socket near the back corner, clear of the louvres, down to the desk and off to the left
add(pj, cyl(.062, .07, .05, 28), dark, -.86, .2, R + .02).rotation.x = Math.PI / 2; add(pj, cyl(.045, .055, .1, 24), dark, -.86, .2, R + .08).rotation.x = Math.PI / 2;
const cordPath = tall => new THREE.CatmullRomCurve3([pj.localToWorld(V(-.86, .2, R + .08)), pj.localToWorld(V(-.87, .17, R + .28)), ...(tall ? [V(-3.1, .06, 1.95), V(-3.5, .035, 2.3), V(-4.6, .035, 2.3), V(-6.2, .035, 1.7)] : [V(-3.95, .06, 2.0), V(-4.3, .035, 2.45), V(-5.1, .035, 2.45), V(-6.7, .035, 1.7)])]);
pj.updateMatrixWorld(true); const cord = add(scene, new THREE.TubeGeometry(cordPath(false), 60, .035, 10), dark);


// ---------- Cutting mat, where the slides are laid out ----------
const table = new THREE.Group(); scene.add(table); // the slides' layout
const matWide = cuttingMat(8, 4.6), matTall = cuttingMat(7.2, 3.8); scene.add(matWide, matTall);
const nikon = fm2(), ricoh = grd3(); scene.add(nikon, ricoh); nikon.userData.skip = ricoh.userData.skip = true;

// ---------- Slides ----------
let homeScale = 1;
const S = .62;
const averages = [], average = i => averages[i] ??= (() => {
  const c = document.createElement("canvas"); c.width = c.height = 1; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(thumbs[i].image, 0, 0, 1, 1);
  const [x, y, z] = g.getImageData(0, 0, 1, 1).data, m = Math.max(x, y, z, 1); return new THREE.Color().setRGB(x / m, y / m * .95, z / m * .86, THREE.SRGBColorSpace);
})();
const room3d = furnish(scene, {
  thumbs: Object.fromEntries(photos.map((p, i) => [p.file, thumbs[i]])),
  aspects: Object.fromEntries(photos.map(p => [p.file, p.aspect ?? 1.5])),
  wallZ: WALL,
  first3,
});
const mountCache = new Map();
function mountParts(aspect = 1.5) {
  const win = art.windowFor(aspect);
  const key = `${win.w.toFixed(3)}x${win.h.toFixed(3)}x${win.oy.toFixed(3)}`;
  if (mountCache.has(key)) return mountCache.get(key);
  const h = S / 2, r = .035, s = new THREE.Shape();
  s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h); s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h);
  const w = win.w / 2, k = win.h / 2, cy = win.oy, hole = new THREE.Path();
  hole.moveTo(-w, cy - k); hole.lineTo(-w, cy + k); hole.lineTo(w, cy + k); hole.lineTo(w, cy - k); hole.closePath();
  s.holes.push(hole);
  const mountGeo = new THREE.ExtrudeGeometry(s, { depth: .018, bevelSize: .004, bevelThickness: .004, bevelSegments: 2, curveSegments: 8 });
  mountGeo.translate(0, 0, -.009);
  const uv = mountGeo.attributes.uv, p = mountGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / S + .5, p.getY(i) / S + .5);
  const filmGeo = new THREE.PlaneGeometry(win.w, win.h);
  filmGeo.translate(0, cy, 0);
  const entry = { mountGeo, filmGeo, win };
  mountCache.set(key, entry);
  return entry;
}
const edge = mat("#d9d2c2", .8), grabGeo = new THREE.BoxGeometry(.7, .7, .12), ghost = new THREE.MeshBasicMaterial({ visible: false });
// Where each slide was put down on the mat: x, z, turn. The front row starts to the right of the button bar and stops before the words in the corner.
const SPOT = [[-1.22, -.8, .13], [-.4, -.7, -.22], [.48, -.88, .07], [1.36, -.64, -.3], [-1.36, .02, -.17], [-.52, .13, .24], [.32, -.03, -.08], [1.12, .05, .3], [-.02, .82, -.12], [.66, .72, .14]];
// More slides than spots: the rest lie under the first ones in small loose stacks, each a little askew
const ORDER = [5, 6, 8, 9, 1, 2, 7, 4, 0, 3]; // a small set gathers in the middle of the mat
const spotFor = n => { const [x, z, turn] = SPOT[ORDER[n % SPOT.length]], off = d => n < SPOT.length ? 0 : (Math.random() - .5) * d; return [x + off(.14), z + off(.06) - (n < SPOT.length ? 0 : .06), turn + off(.36)]; };
// ---------- Slide boxes, one per place ----------
// Stacked from the bottom up, in three piles on a wide screen and two on a phone
const BOXES = {
  "幕後場佈": "plain",
  "等待進場": "fuji",
  "玫瑰大道": "fuji",
  "求婚時刻": "kodak",
  "親友祝福": "kodak",
  "甜蜜留影": "kodak",
};
const STACKS = {
  wide: {
    k: 1,
    at: [[1.6, -1.68], [2.28, -1.76], [2.96, -1.68]],
    piles: [["幕後場佈", "求婚時刻"], ["親友祝福", "等待進場"], ["玫瑰大道", "甜蜜留影"]],
  },
  tall: {
    k: 1.24,
    at: [[.6, .25], [1.45, .18]],
    piles: [["幕後場佈", "等待進場", "求婚時刻"], ["親友祝福", "玫瑰大道", "甜蜜留影"]],
  },
};
const boxes = Object.entries(BOXES).map(([name, print], i) => {
  const g = slideBox(name, print, i + 40), grab = new THREE.Mesh(new THREE.BoxGeometry(BOX.w, BOX.h, BOX.d + .02), new THREE.MeshBasicMaterial({ visible: false }));
  grab.position.y = BOX.h / 2; grab.userData.box = i; g.userData.drawer.add(grab); scene.add(g); return { name, g, grab, drawer: g.userData.drawer, out: 0 };
});
let openBox = null, peek = null;
const slides = photos.map((photo, i) => {
  const g = new THREE.Group(); scene.add(g);
  const { mountGeo, filmGeo, win } = mountParts(photo.aspect ?? 1.5);
  add(g, mountGeo, [mat("#ffffff", .8, 0, { map: art.slideFace(photo.place ?? "", i + 1, win) }), edge]);
  const film = mat("#8f7a76", .42, 0, { map: thumbs[i], emissive: "#ffe9df", emissiveMap: thumbs[i], emissiveIntensity: .05, side: THREE.DoubleSide });
  add(g, filmGeo, film); g.add(new THREE.Mesh(grabGeo, ghost)); g.userData.i = i;
  // place: desk | tray | free (being animated) | drag.  sunk: 0 standing in the tray, 1 dropped into the gate
  // slot: its angle in the tray; angle eases towards it when a gap closes
  return { i, g, film, photo, place: "box", box: boxes.find(b => b.name === photo.box), rank: 0, sunk: 0, angle: 0, slot: 0, turn: 0, top: 0, moved: false, home: { p: V(0, 0, 0), q: new THREE.Quaternion() }, spot: spotFor(0) };
});
for (const b of boxes) slides.filter(s => s.box === b).forEach((s, n) => { s.rank = n; s.spot = spotFor(n); s.g.visible = false; });
// ---------- Things that can be moved around the desk ----------
// Footprints are rotated rectangles seen from above: x, z, turn, half width, half depth
const props = [...room3d.kit, nikon, ricoh].map((g, i) => {
  const spot = { x: g.position.x, z: g.position.z, ry: g.rotation.y }, k = g.scale.x; g.scale.setScalar(1);
  g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g, true), c = b.getCenter(V(0, 0, 0)), d = b.getSize(V(0, 0, 0));
  const grab = new THREE.Mesh(new THREE.BoxGeometry(d.x, d.y, d.z), ghost); grab.position.copy(c); grab.userData.prop = i; g.add(grab);
  return { g, grab, spot, ry: spot.ry, tip: i ? -.3 : .28, lean: 0, roll: 0, c, d, k, place: "desk", moved: false, y: 0 };
});
const rect = (x, z, a, hx, hz, top = 0) => ({ x, z, a, hx, hz, top });
const propRect = (o, x = o.g.position.x, z = o.g.position.z) => {
  const a = o.ry, cx = o.c.x * o.k, cz = o.c.z * o.k;
  return rect(x + cx * Math.cos(a) + cz * Math.sin(a), z - cx * Math.sin(a) + cz * Math.cos(a), a, o.d.x / 2 * o.k, o.d.z / 2 * o.k, o.y + o.d.y * o.k);
};
const slideRect = (s, x = s.home.p.x, z = s.home.p.z) => rect(x, z, s.turn, S / 2 * homeScale, S / 2 * homeScale, s.top);
// How far a must move to clear b, or null if they don't touch (separating axes)
function overlap(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z; let best = null;
  for (const t of [a.a, a.a + Math.PI / 2, b.a, b.a + Math.PI / 2]) {
    const ux = Math.cos(t), uz = -Math.sin(t), reach = o => o.hx * Math.abs(Math.cos(o.a) * ux - Math.sin(o.a) * uz) + o.hz * Math.abs(Math.sin(o.a) * ux + Math.cos(o.a) * uz);
    const d = dx * ux + dz * uz, depth = reach(a) + reach(b) - Math.abs(d); if (depth <= 0) return null;
    if (!best || depth < best.depth) best = { depth, x: ux * (d < 0 ? -1 : 1), z: uz * (d < 0 ? -1 : 1) };
  }
  return best;
}
const solid = [rect(-2.3, .75, -.5, 1.13, 1.2, 1.35)]; // the projector; resize() adds the stacks of boxes
// The cameras are left out on phones, where they would stand in front of the picture
const here = () => props.filter(o => !portrait || (o.g !== nikon && o.g !== ricoh));
const obstacles = me => [...solid, ...here().filter(o => o !== me && o.place === "desk").map(o => propRect(o))];
const MAT = .026, layer = s => -Math.floor(s.rank / SPOT.length) + (ORDER[s.rank % SPOT.length] === 7 ? .5 : 0), pile = []; // slides on the desk, lowest first
let matRect, portrait = null, phone = false; // phone: upright and narrow, with the words on top and the buttons over the desk
const ground = r => overlap(r, matRect) ? MAT : 0;
// Work out what every slide and prop is resting on; the loop lets them sink or rise to it
function settle() {
  const step = .03 * homeScale, laid = sheets.filter(w => w.where === "desk" && w !== peeled).map(w => ({ ...rect(w.spot.x, w.spot.z, w.rest, w.g.userData.hw ?? HALF, w.g.userData.hh ?? HALF), top: w.spot.y + .008 })); // slides and props can lie on fresh prints
  for (const s of pile) {
    const r = slideRect(s), base = laid.reduce((y, o) => overlap(r, o) ? Math.max(y, o.top) : y, ground(r));
    s.home.p.y = base + step / 2; r.top = s.top = base + step; laid.push(r);
  }
  for (const o of props) if (o.place !== "drag") { const r = propRect(o, o.to?.x, o.to?.z); o.y = laid.reduce((y, q) => overlap(r, q) ? Math.max(y, q.top) : y, ground(r)); }
}
const unpile = s => { const k = pile.indexOf(s); if (k >= 0) { pile.splice(k, 1); settle(); } };
// Keep a point on the desk and on the screen
const probe = new THREE.Raycaster(), nd = V(0, 0, 0), BACK = WALL + .4;
// Lowest point something can be put, leaving the button bar and the words clear
const floor = x => { const at = (x + 1) / 2 * innerWidth; return phone ? -.74 : portrait ? -.64 : (at < 330 || Math.abs(at - Math.max(innerWidth / 2, 420)) < 170) ? -1 + 260 / innerHeight : -.88; };
// The view leans after the pointer with a little delay. Pointer positions are always read as if it had already caught up, so one place on the screen
// means one place on the desk, however the view is moving: something picked up and put down without going anywhere lands where it was.
const LEAN = calm ? { x: 0, y: 0 } : { x: .28, y: .12 }, settled = new THREE.PerspectiveCamera();
function lean(x, y) {
  settled.projectionMatrix.copy(camera.projectionMatrix); settled.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  settled.position.copy(desktopEye); settled.position.x += x * LEAN.x; settled.position.y += y * LEAN.y; settled.lookAt(desktopLook); settled.updateMatrixWorld(); return settled;
}
function deskPoint(x, y, out, from = lean(x, y)) {
  probe.setFromCamera(nd.set(THREE.MathUtils.clamp(x, -.92, .92), Math.max(y, floor(x)), 0), from);
  const { origin: o, direction: d } = probe.ray, t = d.y < 0 ? (MAT - o.y) / d.y : Infinity, tb = (BACK - o.z) / d.z;
  return out.copy(o).addScaledVector(d, Math.min(t, tb)).setY(MAT);
}
function keep(p) {
  const from = lean(ptr.x, ptr.y); nd.set(p.x, MAT, p.z).project(from);
  if (Math.abs(nd.x) > .92 || nd.y < floor(nd.x)) deskPoint(nd.x, nd.y, p, from); p.z = Math.max(p.z, BACK); return p;
}
// Nudge p until the footprint is clear of everything solid. False if there's no room.
function makeRoom(p, foot, me) {
  const around = obstacles(me);
  for (let n = 0; n < 70; n++) {
    let hit = null; const r = foot(p.x, p.z);
    for (const o of around) { const h = overlap(r, o); if (h && (!hit || h.depth > hit.depth)) hit = h; }
    if (!hit) return true;
    // Never push something behind what it was dropped on, where it would be hidden: bring it to the front instead
    if (hit.z < -.3) p.z += .06; else { p.x += hit.x * (hit.depth + .015); p.z += hit.z * (hit.depth + .015); }
    keep(p);
  }
  return false;
}

pj.updateMatrixWorld(true);
const pjQ = pj.getWorldQuaternion(new THREE.Quaternion()), above = pj.localToWorld(V(GATE, TOP + 1, 0)), Y = V(0, 1, 0);
const STAND = TOP + .36, SUNK = TOP + .1;
function trayPose(s, p, q, sunk = s.sunk) {
  const a = tray.rotation.y + s.angle;
  p.set(Math.cos(a) * GATE, STAND + (SUNK - STAND) * sunk, -Math.sin(a) * GATE);
  pj.localToWorld(p);
  q.copy(pjQ).multiply(new THREE.Quaternion().setFromAxisAngle(Y, a));
}
const MAX_HALF_X = 1.86, MAX_HALF_Y = 1.32;
function projHalf(aspect = 1.5, out = new THREE.Vector2()) {
  const a = Math.max(.45, Math.min(2.4, aspect || 1.5));
  const hy = Math.min(MAX_HALF_Y, MAX_HALF_X / a);
  return out.set(hy * a, hy);
}
const half = projHalf(photos[0]?.aspect ?? 1.5), L = V(0, 0, 0), C = V(0, 1.8, WALL + .012), A = V(0, 0, 0); 
 
 function lineUp(tall) { const [x, z, turn] = phone ? [-1.84, .75, -.3457] : tall ? [-1.65, .75, -.315] : [-2.3, .75, -.5]; pj.position.set(x, PJY, z); pj.rotation.y = turn; pj.updateMatrixWorld(true); pj.getWorldQuaternion(pjQ); pj.localToWorld(above.set(GATE, TOP + 1, 0)); pj.localToWorld(L.set(GATE, .43, -1.21)); C.x = L.x - Math.tan(turn) * (L.z - WALL); A.copy(L).lerp(C, -.075); solid[0] = rect(x, z, turn, 1.13, 1.2, 1.35); return (A.z - L.z) / (A.z - C.z); } const light = makeLight(thumbs[0], A, C, half, lineUp(false)); light.u.motion.value = calm ? 0 : 1; scene.add(light.picture, light.beam, light.dust); const WARM = new THREE.Color("#ffc08a"), bounce = new THREE.PointLight("#e0a080", 0, 12, 1.6); bounce.position.set(C.x, 1.9, WALL + 2.2); scene.add(bounce); 
 const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false })); 
 const rich = !location.search.includes("plain"), view = scenePass(scene, camera, rich); composer.addPass(view); const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .16, .5, 1); composer.addPass(bloom); composer.addPass(new OutputPass()); 
 const dither = new ShaderPass({ uniforms: { tDiffuse: { value: null }, seed: { value: 0 }, asp: { value: 1 }, rim: { value: 1 } }, vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: `uniform sampler2D tDiffuse; uniform float seed, asp, rim; varying vec2 u; float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } void main(){ vec2 p = pow(abs(u * 2. - 1.) * vec2(1., .91), vec2(6.)); float soft = smoothstep(mix(.93, .82, rim), 1.09, pow(p.x + p.y, 1. / 6.)) * mix(.3, 1., rim); vec4 c = texture2D(tDiffuse, u); if (soft > .002) { float r = soft * .011, turn = h(gl_FragCoord.xy) * 6.283; vec3 sum = c.rgb; 
 for (int i = 1; i < 32; i++) { float k = float(i), a = k * 2.39996 + turn; sum += texture2D(tDiffuse, clamp(u + vec2(cos(a) / asp, sin(a)) * r * sqrt(k / 31.), 0., 1.)).rgb; } c.rgb = sum / 32.; } vec2 e = (u - vec2(.55, .43)) * vec2(1., .92); c.rgb *= 1. - .24 * smoothstep(.22, .8, length(e)); 
 gl_FragColor = c + (h(gl_FragCoord.xy + seed) + h(gl_FragCoord.yx + seed + 17.) - 1.) * .014; }` }); composer.addPass(dither); 
 const shiny = []; if (rich) { const env = surroundings(pmrem), lensEnv = surroundings(pmrem, true), seen = new Set([wall.material]); desk.material.bumpMap = grain; desk.material.bumpScale = .9; wall.userData.noShade = true; for (const s of slides) seen.add(s.film); scene.traverse(o => { const m = o.material; if (!m?.isMeshStandardMaterial || seen.has(m)) return; seen.add(m); let p = o; while (p && p !== nikon && p !== ricoh) p = p.parent; if (m !== desk.material && (p || m.metalness > .2 || m.roughness < .56)) { m.envMap = m.userData.round ? lensEnv : env; shiny.push([m, m.envMapIntensity * (m.metalness > .5 || m.isMeshPhysicalMaterial ? 1.35 : 2.1)]); m.needsUpdate = true; } if (m.transparent || o === desk || o.parent === matWide || o.parent === matTall) return; 
 worn(m, { shine: m.userData.shine ?? (m.metalness > .5 ? .3 : .32), tone: m.map ? .035 : .1, dust: m.metalness > .5 ? .02 : .04, unit: p ? .0092 : 1 }); }); } const desktopEye = V(0, 0, 0), desktopLook = V(0, 0, 0), closeEye = V(0, 0, 0), closeLook = V(0, 0, 0), eye = V(0, 0, 0), look = V(0, 0, 0); 
 function layOut(s) { if (!s.moved) s.home.p.set(s.spot[0] * (portrait ? .92 : 1), 0, s.spot[1]).applyMatrix4(table.matrixWorld); s.turn = table.rotation.y + s.spot[2]; s.home.q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, s.turn)); } const small = Math.min(innerWidth, innerHeight) < 560; 
 let quality = Math.min(devicePixelRatio, small ? 3 : 2, Math.max(1, Math.round(Math.sqrt(5.2e6 / (innerWidth * innerHeight)) * 4) / 4)), 
 recheck = false, sized = ""; 
 const sharp = quality; if (!calm) quality = Math.max(1, Math.round(quality * .7 * 4) / 4); 
 
 const iphone = /iPhone/.test(navigator.userAgent); let below = 0; function updateCloseView() {
  const w = innerWidth, h = innerHeight, asp = w / h, tan = Math.tan(camera.fov * Math.PI / 360);
  closeEye.set(C.x, C.y - .12, C.z + Math.max(half.y / tan, half.x / (tan * asp)) * 1.3);
  if (portrait) closeEye.y = .1 + (closeEye.z - WALL) * .22;
  closeLook.set(C.x, C.y - .12, C.z);
  if (portrait && w >= 560) closeLook.y += (closeEye.z - WALL) * tan * .78 - half.y;
  if (phone) {
    if (half.x > half.y) closeEye.y += .9;
    else closeEye.y = C.y;
    settled.copy(camera);
    settled.position.copy(closeEye);
    const at = (x, y, z) => (1 - nd.set(x, y, z).project(settled).y) / 2 * h;
    const tops = STACKS.tall, high = tops.piles[0].length * BOX.h * tops.k;
    const boxesAhead = closeEye.z > tops.at[0][1] + .8;
    let lo = C.y - 3, hi = C.y + 2;
    for (let n = 0; n < 22; n++) {
      closeLook.y = (lo + hi) / 2;
      settled.lookAt(closeLook);
      settled.updateMatrixWorld();
      const topGap = at(C.x, C.y + half.y, WALL) - 68;
      const botLimit = Math.min(h - 96, boxesAhead ? at(tops.at[0][0], high, tops.at[0][1] - BOX.d / 2 * tops.k) : h - 96);
      const botGap = botLimit - at(C.x, C.y - half.y, WALL);
      topGap > botGap ? hi = closeLook.y : lo = closeLook.y;
    }
  }
}
function resize() { const w = innerWidth, h = innerHeight, asp = w / h, tan = Math.tan(camera.fov * Math.PI / 360); below = iphone && w < 560 && asp < 1.1 ? 110 : 0; body.classList.toggle("under", !!below); body.style.setProperty("--view", `${h}px`); if (!below) body.style.backgroundColor = ""; renderer.setPixelRatio(quality); renderer.setSize(w, h + below, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h + below); camera.aspect = asp; camera.updateProjectionMatrix(); dither.uniforms.asp.value = w / (h + below); dither.uniforms.rim.value = w < 560 && asp < 1.1 ? 0 : 1; 
 const slim = asp < 1.1 && w < 560, turned = portrait !== asp < 1.1; if (turned || phone !== slim) { portrait = asp < 1.1; phone = slim; topSlat = phone ? 3 : 0; turnSlats(); /* lower on a phone, clear of the words and the clock */ C.y = phone ? 2.3 : 1.8; light.aim(lineUp(portrait)); bounce.position.x = C.x; cord.geometry.dispose(); cord.geometry = new THREE.TubeGeometry(cordPath(portrait), 60, .035, 10); if (turned) for (const o of [...slides, ...props, ...sheets]) o.moved = false; } 
 if (sized !== (sized = `${w}x${h}`)) recheck = true; const dist = Math.max(8.2, portrait ? Math.min(3.3 / asp, Math.max(2.6 / asp, 4.5)) / tan : 4.3 / (tan * asp)); 
 desktopLook.set(portrait ? -.4 : 0, phone ? .76 : portrait ? .45 : .92, 0); 
 desktopEye.set(portrait ? 0 : .07, .3, 1).normalize().multiplyScalar(dist).add(desktopLook); updateCloseView(); homeScale = portrait ? 1.14 : .94; 
 table.scale.set(homeScale, 1, homeScale); table.position.set(portrait ? -.3 : 1.16, 0, portrait ? 3.75 : 1.5); table.rotation.y = portrait ? 0 : -.04; matTall.visible = portrait; matWide.visible = !portrait; matTall.position.set(1.3, 0, 3.75); matWide.position.set(3.43, 0, .72); matWide.rotation.y = -.03; (portrait ? [[-3.05, 1.6], [-2.48, 2.78], [-2.1, 1.14]] : [[-5.45, 1.9], [-4.2, 2.42], [-3.55, 1.29]]).forEach(([x, y], i) => { const w = first[i]; if (!w.moved && w.where === "wall") { w.g.position.set(x, y + (phone ? .42 : 0), WALL + .02); w.g.rotation.set(0, 0, w.rest = w.g.userData.rest); w.to = null; w.order = 0; } }); matRect = portrait ? rect(1.3, 3.75, 0, 3.6, 1.9) : rect(3.43, .72, -.03, 4, 2.3); const stacks = STACKS[portrait ? "tall" : "wide"], r1 = art.rng(12), foot = BOX.w / 2 * stacks.k; solid.length = 1; stacks.at.forEach(([x, z], c) => { stacks.piles[c].forEach((name, n) => { 
 const b = boxes.find(b => b.name === name); b.g.scale.setScalar(stacks.k); b.g.position.set(x + (r1() - .5) * .07, (portrait ? 0 : MAT) + n * (BOX.h + .002) * stacks.k, z + (r1() - .5) * .05); b.g.rotation.y = (r1() - .5) * .2; b.g.updateMatrixWorld(true); }); solid.push(rect(x, z, 0, foot + .06, foot + .06, stacks.piles[c].length * BOX.h * stacks.k)); }); 
 props[2].spot = portrait ? { x: -.06, z: .74, ry: -.1 } : { x: .74, z: -1.75, ry: -.1 }; props[3].spot = portrait ? { x: .93, z: 1.7, ry: .55 } : { x: .92, z: -.7, ry: .55 }; props[0].spot = portrait ? { x: 1.47, z: 1.98, ry: 0.8 } : { x: -0.58, z: -0.30, ry: 0.8 }; props[4].spot = portrait ? { x: .04, z: -.6, ry: .25 } : { x: .06, z: -.08, ry: .25 }; props[1].spot = portrait ? { x: -.2, z: -1.75, ry: .5 } : { x: .1, z: -1.95, ry: .5 }; props[5].spot = portrait ? { x: .36, z: 1.74, ry: -.75 } : { x: -1.02, z: 1.7, ry: -.75 }; props[6].spot = portrait ? { x: 3.5, z: .16, ry: .8 } : { x: 3.24, z: 1.3, ry: .8 }; 
 if (phone) [[1, -.48, -2.05], [4, -.09, -1.4], [2, -.25, .4], [5, .25, 1.72], [3, .9, 1.66], [0, 1.5, 1.98]].forEach(([i, x, z]) => Object.assign(props[i].spot, { x, z })); const [n, r] = props.slice(-2); n.spot = { x: 4.02, z: -1.95, ry: -.34 }; r.spot = { x: 3.5, z: -.08, ry: .08 }; n.g.visible = r.g.visible = !portrait; for (const o of props) if (!o.moved && o.place === "desk") { o.g.position.set(o.spot.x, 0, o.spot.z); o.ry = o.spot.ry; o.g.rotation.set(0, o.ry, 0); o.g.scale.setScalar(o.k); } table.updateMatrixWorld(true); for (const s of slides) { layOut(s); } settle(); for (const o of props) if (o.place === "desk") o.g.position.y = o.y; for (const s of slides) { if (s.place === "desk") { s.g.position.copy(s.home.p); s.g.quaternion.copy(s.home.q); s.g.scale.setScalar(homeScale); } } } 
 let cur = null, busy = false, queued = null, going = null, held = null; let stayOff = false; 
 let zoomed = false, lampAt = Infinity, openAt = -9, shut = false, now = 0, kick = 0; const tweens = new Set(); 
 const loaded = [], GAP = Math.PI / 20, SLOTS = 40; 
 let full = 0; function sayFull() { clearTimeout(full); full = setTimeout(() => { full = 0; sync(); }, 2600); sync(); } const noRoom = i => { if (loaded.includes(i) || loaded.length < SLOTS) return false; sayFull(); return true; }; let hole = 0; 
 function insert(s) { const last = slides[loaded.at(-1)]; s.angle = s.slot = last ? last.slot + GAP : 0; loaded.push(s.i); } 
 function remove(s) { const k = loaded.indexOf(s.i); if (k < 0) return; loaded.splice(k, 1); hole = k; if (!loaded.length) return; const fixed = Math.max(0, loaded.indexOf(cur)), base = slides[loaded[fixed]].slot; loaded.forEach((i, n) => { slides[i].slot = base + (n - fixed) * GAP; }); } const canStep = () => held === null && loaded.length > ((going ?? cur) === null ? 0 : 1); function tween(sec, fn, ease = t => t * t * (3 - 2 * t)) { return new Promise(done => tweens.add({ t: 0, sec: calm ? sec * .5 : sec, fn, ease, done })); } const isOn = () => lampAt < Infinity, scenery = $("gl").getAttribute("aria-label"); let tip = false; const hovers = matchMedia("(hover:hover)"); 
 let note = "", noteTimer = 0; 
 function say(text, sec = 3) { clearTimeout(noteTimer); note = text; noteTimer = setTimeout(() => { note = ""; sync(); }, sec * 1000); sync(); } 
 function words(el, text) { if ((el.want ?? el.textContent) === text) return; el.want = text; el.classList.add("out"); if (el.fading) return; el.fading = true; (function look() { 
 if (getComputedStyle(el).opacity > .02) return requestAnimationFrame(look); el.fading = false; el.textContent = el.want; if (el.id === "label" && !el.want) body.classList.remove("said"); 
 void el.offsetWidth; el.classList.remove("out"); })(); } 
 function named(btn, text) { if (btn.dataset.tip === text) return; if (!btn.matches(":hover")) { btn.dataset.tip = text; return; } btn.classList.add("hush"); setTimeout(() => { btn.dataset.tip = text; btn.classList.remove("hush"); }, 170); } function sync() { const p = cur !== null && photos[cur], lit = !!p && isOn(); if (lit) words($("title"), p.place ?? ""); const message = full ? "轉盤已放滿 40 張" : held !== null || peeled?.where === "desk" ? "" : tip ? "把照片拖到牆上貼起來" : note ? note : p || going !== null || bulk ? "" : pile.length || loaded.length ? "點一下或拖曳幻燈片放進幻燈機" : ""; if (message) body.classList.add("said"); words($("label"), message); $("gl").setAttribute("aria-label", lit ? `牆上正放映：${p.alt}` : scenery); $("look").classList.toggle("in", zoomed); { const name = zoomed ? "回到桌面" : "近看畫面"; $("look").ariaLabel = name; named($("look"), name); } $("power").setAttribute("aria-pressed", lit); named($("power"), lit ? "關閉燈泡" : "開啟燈泡"); body.classList.toggle("lit", lit); $("more").inert = !p; $("look").disabled = !lit; $("print").hidden = !lit; $("prev").disabled = $("next").disabled = !canStep(); $("insert").disabled = !pile.length; $("eject").disabled = !loaded.length; } async function move(s, p, q, sec, lift = 0, scale = 1) { const p0 = s.g.position.clone(), q0 = s.g.quaternion.clone(), k0 = s.g.scale.x; s.place = "free"; await tween(sec, t => { s.g.position.lerpVectors(p0, p, t); s.g.position.y += Math.sin(t * Math.PI) * lift; s.g.quaternion.slerpQuaternions(q0, q, t); s.g.scale.setScalar(k0 + (scale - k0) * t); }); } 
 const face = new THREE.Vector3(); async function fall(s, p, q) { const p0 = s.g.position.clone(), q0 = s.g.quaternion.clone(), k0 = s.g.scale.x, high = Math.max(0, p0.y - p.y), air = .09 + Math.sqrt(high) * .2, slap = .085; let down = false; s.place = "free"; await tween(air + slap, t => { const sec = t * (air + slap), u = Math.min(1, sec / air), v = Math.max(0, (sec - air) / slap), k = 1 - (1 - u) * (1 - u); s.g.quaternion.slerpQuaternions(q0, q, .72 * u + .28 * v * v); s.g.scale.setScalar(k0 + (homeScale - k0) * u); const flat = Math.min(1, Math.abs(face.set(0, 0, 1).applyQuaternion(s.g.quaternion).y)), edge = Math.sqrt(1 - flat * flat) * S * .5 * homeScale; 
 s.g.position.set(p0.x + (p.x - p0.x) * k, Math.max(p0.y - high * u * u, p.y + edge), p0.z + (p.z - p0.z) * k); if (!down && u === 1) { down = true; sound.drop(); } }, t => t); } function turnTo(angle) { const from = tray.rotation.y; let d = (angle - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; if (Math.abs(d) < .001) return Promise.resolve(); const sec = .16 + Math.abs(d) * .28; sound.turn(calm ? sec / 2 : sec, Math.round(Math.abs(d) / (Math.PI / 40))); return tween(sec, t => { tray.rotation.y = from + d * t; }); } const sink = (s, to) => { const from = s.sunk; return tween(.16, t => { s.sunk = from + (to - from) * t; }, t => t * t); }; async function project(i) {
  const { file, bw, aspect } = photos[i], u = light.u;
  const applyAspect = a => {
    projHalf(a, half);
    light.setHalf(half.x, half.y);
    updateCloseView();
  };
  applyAspect(aspect ?? 1.5);
  const put = t => {
    u.art.value = t;
    if (t.image?.width && t.image?.height) {
      u.lodK.value = Math.log2(Math.max(t.image.width, t.image.height) / 1536);
      const realAsp = t.image.width / t.image.height;
      if (Math.abs(realAsp - (photos[i].aspect ?? realAsp)) > .02) {
        photos[i].aspect = realAsp;
        applyAspect(realAsp);
      }
    }
  };
  u.color.value = bw ? 0 : 1;
  if (thumbs[i].image) { put(thumbs[i]); bounce.color.copy(average(i)).lerp(WARM, .5); }
  const nextIdx = loaded[(loaded.indexOf(i) + 1) % loaded.length];
  if (nextIdx !== undefined) load(`photos/${photos[nextIdx].file}.jpg`).catch(() => {});
  try {
    const t = await load(`photos/${file}.jpg`);
    if (cur === i) { renderer.initTexture(t); put(t); }
  } catch (e) { console.warn("Showing the small version of", file, e); }
} 
 let swipeTold = false, swipeTimer = 0; function gestures() { if (swipeTold || !fixedWall.matches || hovers.matches) return; clearTimeout(swipeTimer); swipeTimer = setTimeout(() => { if (swipeTold || !isOn() || loaded.length < 2) return; swipeTold = true; placeHint(); $("swipe").textContent = "左右滑動切換幻燈片"; $("swipe").classList.add("on"); swipeTimer = setTimeout(hush, 6000); }, 1700); 
 } 
 function placeHint() { const rest = screen.height - innerHeight; $("swipe").style.top = below ? `${screen.height / 2 - rest * .39}px` : ""; } function hush() { $("swipe").classList.remove("on"); } 
 { const el = $("swipe"); let from = null; el.addEventListener("pointerdown", e => { from = e.clientX; el.setPointerCapture(e.pointerId); }); el.addEventListener("pointerup", e => { if (from === null) return; const d = e.clientX - from; from = null; hush(); if (Math.abs(d) > 30) step(d < 0 ? 1 : -1); }); el.addEventListener("pointercancel", () => from = null); } 
 async function show(i) { if (busy) { queued = i; return; } if (cur === i) return; busy = true; going = i; stayOff = false; const s = slides[i], old = cur; if (!loaded.includes(i)) insert(s); unpile(s); sync(); load(`photos/${photos[i].file}.jpg`).catch(() => {}); const here = arrive(i).catch(() => {}); if (old !== null) { shut = true; $("title").classList.add("away"); sound.lamp(); await tween(.1, () => {}); await sink(slides[old], 0); } const turn = turnTo(-s.slot); if (s.place !== "tray") { const far = s.g.position.distanceTo(above); await Promise.all([turn, move(s, above, pjQ, .18 + Math.min(far * .12, .55), Math.min(far * .12, .5))]); const p = V(0, 0, 0), q = new THREE.Quaternion(); trayPose(s, p, q, 0); await move(s, p, q, .14); s.place = "tray"; s.sunk = 0; } else await turn; await here; await sink(s, 1); sound.clunk(); kick = 1; cur = i; project(i); if (isOn()) openAt = now + .06; else if (!stayOff) lampOn(); sync(); $("title").classList.remove("away"); gestures(); shut = false; done(); } function done() { busy = false; going = null; if (waiting) return runWaiting(); if (queued !== null) { const q = queued; queued = null; show(q); } } function lampOn() { sound.fan(true); lampAt = now + .45; setTimeout(() => isOn() && sound.lamp(), 430); gestures(); } function lampOff() { hush(); cur = null; lampAt = Infinity; zoomed = false; sound.fan(false); sync(); } 
 function power() { if (cur === null) return; if (isOn()) { hush(); stayOff = true; queued = null; lampAt = Infinity; zoomed = false; sound.lamp(); sound.fan(false); setTimeout(() => !isOn() && cur !== null && !busy && sound.eject(), 260); } else { stayOff = false; if (!busy) { sound.clunk(); kick = 1; } lampOn(); } sync(); } 
 const pause = s => new Promise(r => setTimeout(r, calm ? 0 : s * 1000)); 
 function mouth(s) { const b = s.box.g; return { p: b.localToWorld(V(0, BOX.h * .55, BOX.d * .5)), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, b.rotation.y)), k: Math.min(homeScale, .94 * b.scale.x) }; } async function toBox(s) { unpile(s); s.moved = false; s.box.busy = (s.box.busy ?? 0) + 1; const m = mouth(s); await move(s, m.p, m.q, .42, .3, m.k); await tween(.09, () => {}); s.g.visible = false; s.place = "box"; s.box.busy--; sync(); } async function fromBox(s) { const m = mouth(s); s.g.position.copy(m.p); s.g.quaternion.copy(m.q); s.g.scale.setScalar(m.k); s.g.visible = true; await move(s, s.home.p, s.home.q, .5, .35, homeScale); s.place = "desk"; s.g.position.copy(s.home.p); s.g.quaternion.copy(s.home.q); s.g.scale.setScalar(homeScale); } 
 let sorting = false, nextBox = null; async function pick(b) { if (sorting || bulk) { nextBox = b; return; } sorting = true; sound.box(); const opening = openBox === b ? null : b; openBox = opening; const inTray = s => loaded.includes(s.i) || queued === s.i || going === s.i; const away = slides.filter(s => s.place === "desk" && s.box !== opening && !inTray(s)).sort((x, y) => pile.indexOf(y) - pile.indexOf(x)), jobs = []; away.forEach((s, n) => { s.place = "free"; jobs.push(pause(n * .03).then(() => toBox(s))); }); if (opening) { if (away.length) { await pause(.3); sound.box(); } await pause(.16); 
 const out = slides.filter(s => s.box === opening && s.place === "box").sort((x, y) => layer(x) - layer(y)); for (const s of out) { s.place = "free"; layOut(s); pile.push(s); } settle(); out.forEach((s, n) => jobs.push(pause(n * .055).then(() => { if (n % 2 === 0) sound.pick(); return fromBox(s); }))); } sync(); await Promise.all(jobs); sorting = false; sync(); runWaiting(); } 
 
 let bulk = false, waiting = null; function runWaiting() { if (busy || sorting || bulk) return; if (waiting) { const f = waiting; waiting = null; queued = null; f(); } else if (nextBox) { const b = nextBox; nextBox = null; pick(b); } } 
 async function insertAll() { if (busy || sorting || bulk) { waiting = insertAll; return; } const lying = pile.filter(s => s.place === "desk").sort((a, b) => a.rank - b.rank), go = lying.slice(0, SLOTS - loaded.length); if (go.length < lying.length) sayFull(); if (!go.length) return; busy = bulk = true; for (const s of go) { insert(s); s.place = "free"; } for (const s of go) unpile(s); sync(); await Promise.all(go.map(async (s, n) => { await pause(n * .07); if (n % 2 === 0) sound.pick(); const p = V(0, 0, 0), q = new THREE.Quaternion(); trayPose(s, p, q, 0); await move(s, p.clone().add(V(0, .6, 0)), q, .5, .45); await move(s, p, q, .13); s.place = "tray"; s.sunk = 0; sound.drop(); kick = .25; })); busy = bulk = false; const next = queued ?? (cur === null ? go[0].i : null); queued = null; sync(); gestures(); if (waiting || nextBox) runWaiting(); if (!busy && next !== null && loaded.includes(next)) show(next); } 
 async function ejectAll() { if (busy || sorting || bulk) { waiting = ejectAll; return; } if (!loaded.length) return; busy = bulk = true; const out = loaded.map(i => slides[i]).sort((x, y) => layer(x) - layer(y)); loaded.length = hole = 0; for (const s of out) s.place = "free"; if (cur !== null) isOn() ? lampOff() : (cur = null); sync(); sound.eject(); kick = .6; await Promise.all(out.map(async (s, n) => { await pause(n * .05); if (n % 2) sound.pick(); await move(s, s.g.position.clone().add(V(0, .75, 0)), s.g.quaternion.clone(), .2); s.sunk = 0; await goHome(s); })); busy = bulk = false; queued = null; sync(); runWaiting(); } 
 async function goHome(s, p) { if (!p && s.box !== openBox) return toBox(s); 
 const old = s.home.p.clone(), was = s.moved; if (p) { s.home.p.copy(p); s.moved = true; } const t = s.home.p.clone(); if (makeRoom(t, (x, z) => slideRect(s, x, z))) { if (t.distanceTo(s.home.p) > .001) s.moved = true; s.home.p.copy(t); } else { s.home.p.copy(old); s.moved = was; } if (!pile.includes(s)) pile.push(s); settle(); sync(); await (p ? fall(s, s.home.p, s.home.q) : move(s, s.home.p, s.home.q, .5, .4, homeScale)); s.place = "desk"; s.g.position.copy(s.home.p); s.g.scale.setScalar(homeScale); } async function eject(i) { if (busy) return; busy = true; const s = slides[i]; const lit = cur === i; if (lit) cur = null; remove(s); lit ? lampOff() : sync(); sound.eject(); kick = .5; await sink(s, 0); await move(s, s.g.position.clone().add(V(0, .7, 0)), s.g.quaternion.clone(), .2); await goHome(s); done(); } function step(d) { if (!canStep()) return; swipeTold = true; hush(); const from = [queued, going, cur].find(i => loaded.includes(i)), n = loaded.length; const k = from === undefined ? hole - (d > 0 ? 1 : 0) : loaded.indexOf(from); show(loaded[(k + d + n) % n]); } function zoom(v) { if (cur === null || !isOn()) return; zoomed = v; sync(); } 
 const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), par = new THREE.Vector2(), flat = new THREE.Quaternion(), tmp = V(0, 0, 0); let down = null, dragP = V(0, 0, 0), dragQ = new THREE.Quaternion(), nearGate = 0; const cv = $("gl"), grabs = boxes.map(b => b.grab); 
 const HANDS = { default: "6 5, default", point: "11 3, pointer", click: "11 4, pointer", hover: "16 16, grab", grab: "16 16, grabbing" }, STEPS = 16, shades = {}; let shadeNow = 0; (async () => { const set = ["image-set", "-webkit-image-set"].find(f => CSS.supports("cursor", `${f}(url("a.png") 2x) 1 1, auto`)), fine = devicePixelRatio > 1 && set, warm = []; for (const [name, spot] of Object.entries(HANDS)) { const img = new Image(); img.src = `cursors/${name}${fine ? "@2x" : ""}.png`; await img.decode(); const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = img.width; c.height = img.height; shades[name] = []; for (let i = 0; i <= STEPS; i++) { g.globalCompositeOperation = "copy"; g.drawImage(img, 0, 0); g.globalCompositeOperation = "source-atop"; g.fillStyle = `rgba(12,5,0,${.34 * i / STEPS})`; g.fillRect(0, 0, c.width, c.height); const url = c.toDataURL(), ready = new Image(); ready.src = url; warm.push(ready); shades[name].push(fine ? `${set}(url("${url}") 2x) ${spot}` : `url("${url}") ${spot}`); } } await Promise.all(warm.map(i => i.decode())); shades.ready = warm; 
 })().catch(() => {}); 
 function dimHands(dark) { const i = Math.round(dark * STEPS); if (!shades.ready || i === shadeNow) return; shadeNow = i; for (const name in HANDS) document.documentElement.style.setProperty(`--${name}`, shades[name][i]); } function aim(e) { ptr.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(ptr, camera); } 
 
 const sheet = (g, where) => ({ g, where, up: 0, v: 0, on: false, to: null, rest: g.userData.rest, order: 0, moved: false, quiet: false, pace: 17 }), first = room3d.wallPrints.map(g => sheet(g, "wall")), sheets = [...first]; let peeled = null; const pinch = V(0, 0, 0), HALF = .4; const wallPoint = (x, y, out) => { probe.setFromCamera(nd.set(x, y, 0), lean(x, y)); const { origin: o, direction: d } = probe.ray; return out.copy(o).addScaledVector(d, (WALL + .02 - o.z) / d.z); }; const touching = (w, p, o) => o !== w && o.where === "wall" && Math.abs(o.g.position.x - p.x) < ((w.g.userData.hw ?? HALF) + (o.g.userData.hw ?? HALF)) * 1.03 && Math.abs(o.g.position.y - p.y) < ((w.g.userData.hh ?? HALF) + (o.g.userData.hh ?? HALF)) * 1.03;
function stickTo(p, w) {
  const hw = w?.g?.userData?.hw ?? HALF, hh = w?.g?.userData?.hh ?? HALF;
  const a = wallPoint(-.93, .9, V(0, 0, 0)), b = wallPoint(.95, .9, V(0, 0, 0)), clampX = x => THREE.MathUtils.clamp(x, a.x + hw, b.x - hw), top = Math.min(a.y, b.y) - hh * .9;
  p.x = clampX(p.x); p.y = THREE.MathUtils.clamp(p.y, .62, top);
  const wide = MAX_HALF_X + hw + .06, dx = p.x - C.x;
  if (Math.abs(dx) < wide && Math.abs(p.y - C.y) < MAX_HALF_Y + hh + .06) { const l = C.x - wide, r = C.x + wide, okL = clampX(l) === l, okR = clampX(r) === r; p.x = okL && (dx < 0 || !okR) ? l : okR ? r : clampX(l); } const things = [...grabs, ...here().map(o => o.grab)], from = lean(ptr.x, ptr.y).position.clone(), hidden = () => [[0, 0], [-.3, -.3], [.3, -.3]].some(([x, y]) => { const q = V(p.x + x, p.y + y, WALL + .02), far = q.distanceTo(from); probe.set(from, q.sub(from).normalize()); return probe.intersectObject(pj, true)[0]?.distance < far || probe.intersectObjects(things)[0]?.distance < far; }); while (p.y < top && hidden()) p.y = Math.min(top, p.y + .08); return p; } 
 
 const PAPER = 12; 
 function trayFor(n) { 
 const wide = !portrait && innerWidth >= 960, half = .13 * innerHeight, left = 300 + half, room = (innerWidth / 2 - 95 - half - left) / 3 / (.187 * innerHeight); 
 const [x, y] = portrait ? [-.62, -.6] : wide ? [left / innerWidth * 2 - 1, -.79] : [-.3, -.8], gap = portrait ? .42 : wide ? THREE.MathUtils.clamp(room, .12, .3) : .3; const p = deskPoint(x, y, V(0, 0, 0), lean(0, 0)), step = n % 4; if (portrait) { 
 probe.setFromCamera(nd.set(x, -1 + 184 / innerHeight, 0), lean(0, 0)); const { origin: o, direction: d } = probe.ray, end = o.z - d.z * o.y / d.y - HALF; p.z = Math.max(p.z, Math.min(3.75 + 1.9 + HALF + .2, end)); } p.x += step * gap + Math.floor(n / 4) * .07; p.z += (step % 2) * .06 - Math.floor(n / 4) * .05; p.y = MAT + .008 + n * .007; return p; 
 } function onPaper(i, a, how, where) { const g = photoPrint(scene, thumbs[i], a, how, photos[i].aspect ?? 1.5), w = sheet(g, where); w.printed = { file: photos[i].file, how }; g.traverse(o => { if (rich && o.material?.isMeshStandardMaterial && !o.material.transparent) worn(o.material, { shine: .32, tone: .035, dust: .04 }); }); g.userData.tape.visible = where === "wall"; sheets.push(w); return w; } function print() { if (cur === null || !isOn()) return; const made = sheets.filter(w => w.printed && w.where !== "gone"); if (made.length >= PAPER) return say(made.some(w => w.where === "wall") ? "相紙用完了，把牆上照片拿下來吧" : "相紙已用完"); const taken = sheets.filter(o => o.where === "desk").map(o => o.slot), w = onPaper(cur, (Math.random() - .5) * .3, made.length % 3, "desk"), g = w.g; let slot = 0; while (taken.includes(slot)) slot++; Object.assign(w, { slot, spot: trayFor(slot), pace: 4.2, rest: (Math.random() - .5) * .34 }); w.to = w.spot.clone(); g.position.copy(w.spot).add(V(-2.6, 0, 1.5)); g.rotation.set(-Math.PI / 2, 0, w.rest + .7); view.changed(); settle(); sound.print(); if (zoomed) say("已印出，照片放在桌面上"); else if (made.length < 2) say("把照片拖到牆上貼起來", 4); } 
 function keepWall() { const at = w => { const p = w.to ?? w.g.position; return { x: p.x, y: p.y, rest: w.rest, order: w.order }; }, up = sheets.filter(w => w.where === "wall"); try { localStorage.setItem(KEPT, JSON.stringify({ portrait, near: true, sized, first: first.map(w => w.where === "gone" ? "gone" : w.moved ? at(w) : null), prints: up.filter(w => w.printed).map(w => ({ ...w.printed, a: w.g.userData.rest, ...at(w) })) })); } catch { } 
 } 
 const fixedWall = matchMedia("(max-width:559px) and (max-aspect-ratio:11/10), (max-height:480px) and (hover:none)"); let hung = false; function hangWall() { if (hung || fixedWall.matches) return; hung = true; try { if (new URLSearchParams(location.search).has("fresh")) { localStorage.removeItem(KEPT); history.replaceState(null, "", location.pathname); return; } const was = JSON.parse(localStorage.getItem(KEPT)); if (!was) return; const good = q => q && [q.x, q.y, q.rest, q.order].every(Number.isFinite); const hang = (w, q) => { w.g.position.set(q.x, q.y, WALL + .02 + q.order * .014); w.g.rotation.set(0, 0, w.rest = q.rest); w.order = q.order; w.moved = true; }; was.first.forEach((q, i) => { const w = first[i]; if (!w) return; if (q === "gone") { w.where = "gone"; w.to = null; } else if (was.portrait === portrait && good(q)) hang(w, q); }); 
 for (const q of was.prints.slice(0, PAPER)) { const i = photos.findIndex(p => p.file === q.file); if (i >= 0 && good(q) && Number.isFinite(q.a) && [0, 1, 2].includes(q.how)) hang(onPaper(i, q.a, q.how, "wall"), q); } if (was.sized === sized && (!portrait || was.near)) recheck = false; 
 view.changed(); } catch (e) { console.warn("Could not bring back the wall", e); } } const upWall = () => THREE.MathUtils.smoothstep(wallPoint(ptr.x, ptr.y, spotP).y, .05, .7); 
 const overDesk = V(0, 0, 0); let told = false; 
 function takeDown(w) { 
 w.where = "gone"; w.low = w.landing = false; w.pace = 2.4; w.to = w.g.position.clone(); w.to.y = Math.max(w.to.y, .8); w.to.z = camera.position.z + 1; sound.pick(); keepWall(); settle(); sync(); } function clearGone() { for (const w of sheets.filter(w => w.where === "gone" && (!w.to || w.to.z - w.g.position.z < .4))) { sheets.splice(sheets.indexOf(w), 1); scene.remove(w.g); w.g.traverse(o => { o.geometry?.dispose(); if (o.material?.map) o.material.dispose(); }); view.changed(); } } function carrySheet(w) { 
 w.k = upWall(); const low = w.where === "wall" && w.k < .5; if (low !== !!w.low) { w.low = low; sync(); } const to = wallPoint(ptr.x, ptr.y, w.to ?? V(0, 0, 0)).add(pinch); to.z = WALL + .3; if (w.k === 1) return w.to = to; deskPoint(ptr.x, ptr.y, overDesk); overDesk.x += pinch.x; overDesk.z -= pinch.y; const r = rect(overDesk.x, overDesk.z, 0, (w.g.userData.hw ?? HALF) * .55, (w.g.userData.hh ?? HALF) * .55); overDesk.y = .26 + [...solid, ...here().filter(o => o.place === "desk").map(o => propRect(o))].reduce((y, q) => overlap(r, q) ? Math.max(y, q.top) : y, 0); return w.to = to.lerp(overDesk, 1 - w.k); } let afloat = null, dropped = null; 
 function float(s) { const up = s?.place === "desk" ? [s] : []; if (up.length) for (const t of pile.slice(pile.indexOf(s) + 1)) if (up.some(u => overlap(slideRect(u), slideRect(t)))) up.push(t); if (here().some(o => o.place === "desk" && up.some(u => o.y > u.home.p.y && overlap(propRect(o), slideRect(u))))) up.length = 0; if (up.length && afloat !== s) for (const t of up) t.since = now; afloat = up.length ? s : null; for (const t of slides) { t.up = up.includes(t) ? 1 : 0; t.tips = up.length === 1; } } 
 function resting(s) { const { origin: o, direction: d } = ray.ray, t = (s.home.p.y - o.y) / d.y; return t > 0 && overlap(rect(o.x + d.x * t, o.z + d.z * t, 0, .001, .001), slideRect(s)) ? t : 0; } function target() { if (zoomed) return { kind: "picture" }; let h = ray.intersectObjects(slides.filter(s => s.place !== "box").map(s => s.g), true)[0], x = ray.intersectObjects(grabs)[0], o = ray.intersectObjects(here().map(o => o.grab))[0], body = ray.intersectObject(pj, true)[0]; h &&= { distance: h.distance, s: slides[h.object.parent.userData.i] }; if (afloat?.place === "desk" && h?.s !== afloat) { const t = resting(afloat); if (t) h = { distance: t, s: afloat }; } const fresh = ray.intersectObjects(sheets.filter(w => w.where === "desk").map(w => w.g.userData.grab))[0]; if (fresh && fresh.distance < Math.min(...[h, x, o, body].map(q => q?.distance ?? Infinity))) return { kind: "print", w: sheets.find(w => w.g.userData.grab === fresh.object) }; if (x && x.distance < Math.min(h?.distance ?? Infinity, o?.distance ?? Infinity, body?.distance ?? Infinity)) return { kind: "box", b: boxes[x.object.userData.box] }; if (o && o.distance < Math.min(h?.distance ?? Infinity, body?.distance ?? Infinity)) return { kind: "prop", o: props[o.object.userData.prop] }; if (h) return { kind: "slide", s: h.s }; if (body?.object.parent === switches) { 
 const x = switches.worldToLocal(tmp.copy(body.point)).x; return { kind: "switch", key: x < -.17 ? back : x < .155 ? forward : onOff }; } if (body) return { kind: "projector" }; const pr = !fixedWall.matches && ray.intersectObjects(sheets.filter(w => w.where === "wall").map(w => w.g.userData.grab))[0]; if (pr) return { kind: "print", w: sheets.find(w => w.g.userData.grab === pr.object) }; if (cur !== null && isOn() && ray.intersectObject(light.picture).length) return { kind: "picture" }; return { kind: "" }; } 
 
 const hold = V(0, 0, 0), under = V(0, 0, 0), X = V(1, 0, 0), LIFT = .2; const spotUnder = () => keep(deskPoint(ptr.x, ptr.y, under).add(hold)); 
 function dragTo(s) { const flatten = v => tmp.copy(v).project(camera), g = flatten(above).clone(); const d = Math.hypot((ptr.x - g.x) * camera.aspect, ptr.y - g.y), full = 1.1, k = THREE.MathUtils.clamp(1 - d / full, 0, 1); nearGate = 1 - THREE.MathUtils.smoothstep(d, .12, .62); ray.ray.at(THREE.MathUtils.lerp(camera.position.distanceTo(deskPoint(ptr.x, ptr.y, tmp)) - .45, camera.position.distanceTo(above), Math.sqrt(k)), dragP); dragP.y = Math.max(dragP.y, .3); dragP.lerp(above, nearGate * .5); const r = slideRect(s, spotUnder().x, under.z), rest = pile.reduce((y, o) => overlap(r, slideRect(o)) ? Math.max(y, o.top) : y, ground(r)); dragP.lerp(tmp.set(under.x, rest + LIFT, under.z), THREE.MathUtils.smoothstep(d, .4, .75)); flat.setFromAxisAngle(X, .5).multiply(s.home.q); dragQ.slerpQuaternions(flat, pjQ, nearGate); } 
 const tiltE = new THREE.Euler(), yawQ = new THREE.Quaternion(); let carry = null; const grip = V(0, 0, 0), spotP = V(0, 0, 0); function carryTo(o) { o.to = keep(deskPoint(ptr.x, ptr.y, spotP).add(grip)); const r = propRect(o, o.to.x, o.to.z); o.y = .24 + [...obstacles(o), ...pile.map(s => slideRect(s))].reduce((y, q) => overlap(r, q) ? Math.max(y, q.top) : y, ground(r)); } 
 function landing(p, height, me) { probe.set(camera.position, tmp.set(p.x, height, p.z).sub(camera.position).normalize()); const far = tmp.set(p.x, height, p.z).distanceTo(camera.position); if (probe.intersectObject(pj, true)[0]?.distance < far || probe.intersectObjects(grabs)[0]?.distance < far) return null; const o = probe.intersectObjects(here().filter(o => o !== me).map(o => o.grab))[0]; if (!o || o.distance > far) return p; const r = propRect(props[o.object.userData.prop]); return p.set(r.x, p.y, r.z); } async function putDown(o, back) { const spot = !back && landing(o.to.clone(), o.d.y * o.k * .7, o), p = spot || o.from.clone(); if (spot && !makeRoom(p, (x, z) => propRect(o, x, z), o)) p.copy(o.from); o.to = p; o.place = "free"; settle(); p.y = o.y; await move(o, p, new THREE.Quaternion().setFromAxisAngle(Y, o.ry), .26, 0, o.k); o.lean = o.roll = 0; o.to = null; o.place = "desk"; settle(); } 
 function hand(over) { const on = hovers.matches && !down && over.kind === "print" && over.w.where === "desk"; if (on !== tip) { tip = on; sync(); } const at = down ?? over, press = !!down || held !== null || !!carry; const take = held !== null || carry || at.kind === "slide" || at.kind === "prop" || at.kind === "print", click = { box: true, projector: canStep(), switch: true }[at.kind]; if (!take && at.kind === "picture") { cv.dataset.hand = press === zoomed ? "grab" : "hover"; return; } 
 cv.dataset.hand = take ? press ? "grab" : "hover" : click ? press ? "click" : "point" : ""; } 
 const fingers = new Map(); let spread = null; const apart = () => { const [a, b] = [...fingers.values()]; return Math.max(30, Math.hypot(a.x - b.x, a.y - b.y)); }; cv.addEventListener("pointerdown", e => { if (e.pointerType === "touch") { fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size === 2 && held === null && !carry && !peeled) { down = null; spread = { d: apart(), from: close, to: close }; cv.setPointerCapture(e.pointerId); } } if (spread || down || e.button) return; aim(e); down = { ...target(), id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, moved: false }; cv.setPointerCapture(e.pointerId); hand(down); }); cv.addEventListener("pointermove", e => { if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (spread) { if (!spread.done && fingers.size > 1 && cur !== null && isOn()) spread.to = THREE.MathUtils.clamp(spread.from + Math.log2(apart() / spread.d) * 1.15, 0, 1); return; } aim(e); par.copy(ptr); if (down && e.pointerId === down.id) { if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down.moved = true; if (down.kind === "slide" && !busy && down.s.place !== "free") { const lit = down.s.i === cur; if (lit) cur = null; remove(down.s); if (lit) { lampOff(); sound.eject(); } else sound.pick(); if (down.s.place === "desk") hold.copy(down.s.home.p).sub(deskPoint(down.x / innerWidth * 2 - 1, 1 - down.y / innerHeight * 2, tmp)).setY(0); else hold.set(0, 0, 0); held = down.s.i; unpile(down.s); down.s.place = "drag"; down.s.sunk = 0; busy = true; sync(); } if (down.kind === "print") { peeled = down.w; peeled.from = peeled.to?.clone() ?? peeled.g.position.clone(); peeled.moved = true; peeled.on = false; peeled.pace = 17; const x = down.x / innerWidth * 2 - 1, y = 1 - down.y / innerHeight * 2; if (peeled.where === "wall") { sound.peel(); pinch.copy(peeled.g.position).sub(wallPoint(x, y, tmp)).setZ(0); } 
 else { sound.pick(); pinch.copy(peeled.spot).sub(deskPoint(x, y, tmp)); pinch.set(pinch.x, -pinch.z, 0); settle(); sync(); } } if (down.kind === "prop" && down.o.place === "desk") { carry = down.o; carry.from = carry.g.position.clone(); carry.place = "drag"; carry.moved = true; sound.pick(); settle(); grip.copy(carry.from).sub(deskPoint(down.x / innerWidth * 2 - 1, 1 - down.y / innerHeight * 2, tmp)).setY(0); } } if (held !== null) dragTo(slides[held]); if (carry) carryTo(carry); } const over = held === null && !carry && !peeled ? target() : { kind: "" }; peek = over.b ?? null; for (const w of sheets) { if (w !== over.w && w !== peeled && !w.to) w.quiet = false; w.on = w === over.w && !w.quiet && e.pointerType !== "touch" && !sheets.some(o => o.order > w.order && touching(w, w.g.position, o)); } if (dropped?.place === "desk" && over.s !== dropped) dropped = null; float(e.pointerType === "touch" || dropped ? null : over.s); hand(over); }); async function release(e) { if (!down || e.pointerId !== down.id) return; const { kind, s, b, key, moved, x: x0, y: y0, at } = down; down = null; aim(e); if (carry || held !== null) cv.dataset.hand = "hover"; else hand(target()); if (peeled) { 
 const w = peeled; peeled = null; w.quiet = true; if (w.where === "wall" && e.type === "pointerup" && upWall() < .5) { takeDown(w); hand(target()); return; } if (w.low) { w.low = false; sync(); } if (w.where === "desk") { if (e.type === "pointerup" && upWall() > .5) { w.where = "wall"; w.g.userData.tape.visible = true; settle(); sync(); if (!told) { told = true; say("拖回桌面就能把照片撕下來", 4); } } else { w.to = w.spot.clone(); w.landing = true; settle(); sync(); hand(target()); return; } 
 } if (e.type === "pointerup") { w.to = stickTo(wallPoint(ptr.x, ptr.y, V(0, 0, 0)).add(pinch), w); w.rest = (Math.random() - .5) * .09; } else w.to = w.from; w.order = 0; for (const o of sheets) if (touching(w, w.to, o)) w.order = Math.max(w.order, o.order + 1); w.to.z = WALL + .02 + w.order * .014; w.landing = true; keepWall(); hand(target()); return; } if (carry) { const o = carry; carry = null; aim(e); if (e.type === "pointerup") carryTo(o); return putDown(o, e.type !== "pointerup"); } if (held !== null) { if (e.type === "pointerup") aim(e); const h = dropped = slides[held], drop = e.type === "pointerup" && nearGate > .2 && !noRoom(held); held = null; sync(); if (drop) { busy = false; queued = null; h.place = "free"; show(h.i); } else { goHome(h, e.type === "pointerup" ? landing(spotUnder().clone(), .02) : null); done(); } return; } 
 const sx = e.clientX - x0, sy = e.clientY - y0; if (e.type === "pointerup" && e.pointerType === "touch" && !["slide", "prop", "print"].includes(kind) && Math.abs(sx) > 40 && Math.abs(sx) > Math.abs(sy) * 1.6 && e.timeStamp - at < 700) return step(sx < 0 ? 1 : -1); if (moved || e.type !== "pointerup") return; if (kind === "slide" && s.place !== "free") s.place === "tray" ? eject(s.i) : noRoom(s.i) || show(s.i); else if (kind === "box") pick(b); else if (kind === "switch") key === onOff ? cur === null ? sound.lamp() : power() : canStep() ? step(key === back ? -1 : 1) : sound.lamp(); else if (kind === "projector") step(1); else if (kind === "picture") { zoom(!zoomed); hand({ kind: "picture" }); } } cv.addEventListener("pointerleave", () => { if (tip) { tip = false; sync(); } float(null); peek = null; for (const w of sheets) w.on = false; }); 
 function lift(e) { fingers.delete(e.pointerId); if (!spread) return release(e); if (spread.done) { if (!fingers.size) spread = null; return; } const by = spread.to - spread.from; if (Math.abs(by) > .02) zoom(Math.abs(by) > .33 ? by > 0 : spread.from > .5); spread.done = true; if (!fingers.size) spread = null; } cv.addEventListener("pointerup", lift); cv.addEventListener("pointercancel", lift); $("next").onclick = () => step(1); $("prev").onclick = () => step(-1); $("look").onclick = () => zoom(!zoomed); $("power").onclick = power; $("insert").onclick = insertAll; $("eject").onclick = ejectAll; $("print").onclick = print; const KEYS = { ArrowUp: "insert", ArrowDown: "eject", ArrowLeft: "prev", ArrowRight: "next", " ": "power", f: "look", p: "print", m: "sound" }; const SHELF = ["幕後場佈", "等待進場", "玫瑰大道", "求婚時刻", "親友祝福", "甜蜜留影"]; 
 
 document.querySelector("footer").addEventListener("click", e => { if (e.detail) e.target.closest("button")?.blur(); }); addEventListener("keydown", e => { if (e.metaKey || e.ctrlKey || e.altKey) return; 
 const k = e.key.length > 1 ? e.key : e.key.toLowerCase(), id = KEYS[k], box = boxes.find(b => b.name === SHELF[k - 1]); if (k === "Escape") return zoom(false); if (k === " " && e.target.closest?.("button, a")) return; 
 if ((!id && !box) || !body.classList.contains("ready")) return; e.preventDefault(); if (id === "next") step(1); else if (id === "prev") step(-1); else if (e.repeat) return; else if (box) pick(box); else ({ sound: () => $("sound").onclick(), insert: insertAll, eject: ejectAll, look: () => zoom(!zoomed), print: () => fixedWall.matches || print(), power: () => cur === null ? sound.lamp() : power() })[id](); }); const snd = () => { $("sound").setAttribute("aria-pressed", sound.on); named($("sound"), sound.on ? "音效開啟" : "音效關閉"); }; $("sound").onclick = () => { sound.toggle(); snd(); }; snd(); 
 
 { openBox = boxes.find(b => b.name === START); openBox.out = 1; pile.push(...slides.filter(s => s.box === openBox).sort((x, y) => layer(x) - layer(y))); for (const s of pile) { s.place = "desk"; s.g.visible = true; } } resize(); hangWall(); addEventListener("resize", () => { resize(); hangWall(); }); sync(); eye.copy(desktopEye); look.copy(desktopLook); camera.position.copy(eye); camera.lookAt(look); 
 
 if (rich) { const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.needsUpdate = true; wall.material.roughnessMap = blank; scene.traverse(o => { const m = o.material; if (!m?.isMeshStandardMaterial) return; if (m.isMeshPhysicalMaterial) { if (m.side === THREE.DoubleSide) m.forceSinglePass = true; return; } m.map ??= blank; if (m.transparent || (m.side === THREE.DoubleSide && !m.vertexColors && !m.alphaTest)) m.emissiveMap ??= blank; if (!m.transparent && !m.bumpMap) worn(m, { shine: 0, tone: 0, dust: 0 }); }); } 
 join(pj, tray, switches); join(tray); for (const b of boxes) { join(b.g, b.drawer); join(b.drawer); } for (const o of props) join(o.g.userData.skip ? o.g.children[0] : o.g); 
 
 let arrived = 0; for (const i of inView) arrive(i).catch(() => {}).then(() => progress(.42 + .08 * ++arrived / inView.length, 1)); 
 await progress(.74, 4.5); 
 await Promise.all([viewReady, Promise.race([view.warm(renderer), new Promise(r => setTimeout(r, 3000))]).catch(() => {})]); await progress(.97, 8); 
 
 let topAt = 0, topRoom = NaN, topWas = ""; const topRow = new Uint8Array(4 * 16); function matchTop() { if (now < topAt) return; topAt = now + (Math.abs(room + rise - topRoom) > .002 ? rise < 1 ? .3 : .12 : 1.5); topRoom = room + rise; const gl = renderer.getContext(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(gl.drawingBufferWidth / 2 | 0, gl.drawingBufferHeight - 2, 16, 1, gl.RGBA, gl.UNSIGNED_BYTE, topRow); const c = [0, 1, 2].map(k => { let t = 0; for (let i = k; i < 64; i += 4) t += topRow[i]; return Math.round(t / 16); }), css = `rgb(${c})`; if (css !== topWas) body.style.backgroundColor = topWas = css; } const damp = THREE.MathUtils.damp; let frames = 0, spent = 0, slow = 0, eased = null, patience = 0, lamp = 0, glow = 1, close = 0, room = 1, posed = NaN, last = performance.now(); 
 let open = false, steady = 0, since = 0; function settleIn(gap) { const gl = renderer.getContext(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); 
 since ||= performance.now(); steady = gap < 60 ? steady + 1 : 0; if (steady > 2 || performance.now() - since > 1500) enter(); } function enter() { open = true; progress(1, .3); body.classList.add("ready"); body.classList.remove("failed"); if (below) { body.style.transition = "background-color 1s ease-in-out"; setTimeout(() => body.style.transition = "", 1100); } 
 setTimeout(() => { const rest = photos.keys(), next = async () => { for (const i of rest) await arrive(i).catch(missing(i)); }; for (let k = 0; k < 3; k++) next(); }, 1100); 
 } renderer.setAnimationLoop(ms => { 
 
 
 const gap = ms - last; if (now > 1.5 && risen === 1 && gap < 200) { spent += gap; frames++; } if (frames === 45) { const pace = spent / 45; frames = spent = 0; if (eased) { if (eased.wait) eased.wait = false; else { if (pace > eased.pace * .93) { quality = eased.quality; view.shade = eased.shade; resize(); patience = now + 30; } eased = null; slow = 0; } } else if ((slow = pace > 20 && now > patience ? slow + 1 : 0) === 2 && (view.shade || quality > (small ? 1.75 : 1))) { eased = { pace, quality, shade: view.shade, wait: true }; if (view.shade && quality <= (small ? 2.5 : 1.5)) view.shade = false; else quality = Math.max(small ? 1.75 : 1, quality - .25); resize(); } } const dt = Math.min(gap / 1000, .05); last = ms; now += dt; light.u.time.value = now % 1000; for (const w of [...tweens]) { w.t = Math.min(1, w.t + dt / w.sec); w.fn(w.ease(w.t)); if (w.t === 1) { tweens.delete(w); w.done(); } } for (const s of slides) { if (s.i === cur && !busy && (isOn() || lamp < .15)) s.sunk = damp(s.sunk, isOn() ? 1 : 0, 14, dt); if (s.place === "tray") s.angle = damp(s.angle, s.slot, 9, dt), trayPose(s, s.g.position, s.g.quaternion); if (s.place === "desk") { s.hover = damp(s.hover ?? 0, s.up ?? 0, 9, dt); if (s.hover < .001) s.hover = 0; const t = (now - (s.since ?? 0)) * 2.2, bob = calm ? 0 : s.hover; s.g.position.y = damp(s.g.position.y, s.home.p.y + s.hover * .08 + bob * Math.sin(t) * .014, 14, dt); s.tip = damp(s.tip ?? 0, s.up && s.tips ? 1 : 0, 9, dt); if (s.tip < .001) s.tip = 0; if (s.tip || s.tipped) s.g.quaternion.setFromEuler(tiltE.set(s.tip * (.1 + bob * Math.sin(t * .8) * .025), 0, s.tip * bob * Math.sin(t * .6) * .03)).multiply(s.home.q); s.tipped = s.tip > 0; } else s.hover = s.tip = 0, s.tipped = false; if (s.place === "drag") { ray.setFromCamera(ptr, camera); dragTo(s); 
 s.g.position.lerp(dragP, 1 - Math.exp(-18 * dt)); s.g.quaternion.slerp(dragQ, 1 - Math.exp(-14 * dt)); s.g.scale.setScalar(damp(s.g.scale.x, THREE.MathUtils.lerp(homeScale, 1, nearGate), 12, dt)); } s.film.emissiveIntensity = damp(s.film.emissiveIntensity, s.place === "desk" ? .015 + glow * .045 : .2, 8, dt); } 
 for (const b of boxes) { b.out = damp(b.out, b === openBox || b.busy ? 1 : b === peek ? .22 : 0, 11, dt); b.drawer.position.z = b.out * .17; } for (const o of props) { if (o.place === "drag" && o.to) { const f = 1 - Math.exp(-14 * dt), dx = o.to.x - o.g.position.x, dz = o.to.z - o.g.position.z; o.g.position.x += dx * f; o.g.position.z += dz * f; 
 const swing = d => calm ? 0 : THREE.MathUtils.clamp(d * .7, -.3, .3); o.lean = damp(o.lean, o.tip + swing(dz), 9, dt); o.roll = damp(o.roll, -swing(dx), 9, dt); o.g.quaternion.setFromEuler(tiltE.set(o.lean, 0, o.roll)).multiply(yawQ.setFromAxisAngle(Y, o.ry)); } if (o.place !== "free") o.g.position.y = damp(o.g.position.y, o.y, 14, dt); } 
 const a = now - lampAt, lit = a > 0, o = now - openAt; const stutter = calm || a > .55 ? 1 : a < .07 ? .7 : a < .16 ? .08 : a < .24 ? .55 : .35 + a; lamp = lit && !shut && o > 0 ? damp(lamp, stutter, 30, dt) : damp(lamp, 0, shut ? 40 : 9, dt); const f = THREE.MathUtils.clamp((a - .5) / 1.7, 0, 1); light.u.blur.value = !lit ? light.u.blur.value : calm ? 0 : Math.max(Math.abs(Math.pow(1 - f, 1.6) * Math.cos(f * 5.2)), .16 * Math.pow(THREE.MathUtils.clamp(1 - o / .5, 0, 1), 2) * (openAt > lampAt ? 1 : 0)); const hum = calm ? 1 : 1 + Math.sin(now * 47) * .008 + Math.sin(now * 13) * .008; light.u.on.value = lamp * hum; for (const m of [light.picture, light.beam, light.dust]) m.visible = lamp > .002; room = damp(room, lit ? .2 : 1, 3, dt); if (open && risen < 1 && (waking -= dt) <= 0) { risen = Math.min(1, risen + dt / RISING); if (risen === 1) { quality = sharp; resize(); } rise = risen * risen * (3 - 2 * risen); } const climbed = climb; climb = .11 * (1 - rise); if (climb !== climbed) sun.color.lerpColors(EMBER, GOLD, Math.min(1, rise * 1.15)); const idle = Math.max(0, (room - .2) / .8), turned = slats; 
 off = isOn() ? 0 : off + dt; 
 if (isOn() || off > BEAT) slats = THREE.MathUtils.clamp(slats + (isOn() ? -dt : dt) / (calm ? .01 : CLOSING), 0, 1); if (slats !== turned || climb !== climbed) turnSlats(); 
 const ajar = slats * slats * (3 - 2 * slats); through = isOn() ? Math.min(through, Math.max(ajar, idle)) : Math.max(ajar, through - dt * 4); gloom = damp(gloom, isOn() ? 0 : 1 - through, 9, dt); const low = 1 - .2 * gloom; 
 const day = Math.min(idle, through) * (.3 + .7 * rise); 
 if (open && dawn !== day < .45) body.classList.toggle("dawn", dawn = day < .45); 
 key.intensity = 34 * low + (phone ? 50 : 12) * day; key.color.lerpColors(DIM, EVENING, day); scene.environmentIntensity = .042 * low + .088 * day; for (const [m, k] of shiny) m.envMapIntensity = k * (.042 * low + .128 * day); rim.intensity = .4 * low + .1 * day; wash.intensity = 11 * day; side.intensity = 2.3 * day; sun.intensity = slats ? SUN * Math.pow(rise, 1.35) : 0; dimHands(1 - idle); bounce.intensity = lamp * 1.7; vent.emissiveIntensity = lamp * .38; gateLight.intensity = lamp * .32; glass.material.emissiveIntensity = lamp * 5; pilot.emissiveIntensity = isOn() ? 1.6 : 0; powerMark.material.color.copy(isOn() ? MARK_ON : MARK_OFF); backMark.material.emissiveIntensity = forwardMark.material.emissiveIntensity = (1 - idle) * .8; 
 glow = damp(glow, lit ? .22 : 1, 3, dt); for (const k of keys) k.position.z = damp(k.position.z, .024 - (down?.key === k ? .02 : k === onOff && isOn() ? .013 : 0), 26, dt); kick = damp(kick, 0, 9, dt); pj.position.y = PJY - kick * .012; close = spread && !spread.done ? damp(close, spread.to, 16, dt) : damp(close, zoomed ? 1 : 0, calm ? 40 : 3.2, dt); light.u.haze.value = 1 - close * .93; eye.lerpVectors(desktopEye, closeEye, close); look.lerpVectors(desktopLook, closeLook, close); if (!calm) { 
 const m = 1 - close * .85, u = camera.userData; u.x ??= u.y ??= 0; u.x = damp(u.x, par.x * LEAN.x * m, 3, dt); u.y = damp(u.y, par.y * LEAN.y * m, 3, dt); eye.x += u.x; eye.y += u.y; } camera.position.copy(eye); camera.lookAt(look); if (recheck && close < .01) { 
 recheck = false; camera.updateMatrixWorld(); for (const w of sheets) if (w.where === "desk") { w.spot = trayFor(w.slot); if (w !== peeled) w.to = w.spot.clone(); } else if (w.where === "wall" && (w.moved || w.printed) && w !== peeled) { const z = (w.to ?? w.g.position).z; w.to = stickTo((w.to ?? w.g.position).clone()).setZ(z); } for (const o of props) if (o.moved && o.place === "desk") keep(o.g.position); for (const s of slides) if (s.moved) { keep(s.home.p); if (s.place === "desk") { s.g.position.x = s.home.p.x; s.g.position.z = s.home.p.z; } } settle(); } if (!calm) dither.uniforms.seed.value = Math.floor(now * 24) % 97 * 13; clearGone(); 
 for (const w of sheets) { const inHand = w === peeled, G = w.g.position, turn = w.g.rotation, flat = -Math.PI / 2; if (inHand) carrySheet(w); if (w.to) { 
 const f = 1 - Math.exp(-(inHand ? 15 : w.pace) * dt), lag = w.to.x - G.x, drop = w.to.y - G.y; G.x += lag * f; G.y += drop * f; G.z += (w.to.z - G.z) * f; const held = inHand ? THREE.MathUtils.lerp(flat + .45, -.2, w.k) + (calm ? 0 : THREE.MathUtils.clamp(drop * .3, -.15, .15) * w.k) : w.where === "wall" ? 0 : flat; turn.z = damp(turn.z, w.rest * (inHand && w.where === "desk" ? .4 : 1) + (inHand && !calm ? THREE.MathUtils.clamp(lag * .55, -.32, .32) : 0), Math.min(10, w.pace), dt); turn.x = damp(turn.x, held, 12, dt); if (w.landing && Math.abs(w.where === "wall" ? G.z - w.to.z : drop) < .03) { w.landing = false; w.where === "wall" ? sound.stick() : sound.drop(); } if (!inHand && G.distanceTo(w.to) < .0008 && Math.abs(turn.x - held) < .002) { G.copy(w.to); turn.set(held, 0, w.rest); w.to = null; } } w.g.userData.under.visible = (w.up > .001 || !!w.to) && (inHand ? w.k > .3 : w.where === "wall"); const { stiff, loose } = w.g.userData.how, to = inHand ? .4 : w.where === "desk" && sheets.some(o => o !== peeled && o.where === "desk" && o.slot > w.slot && Math.hypot(o.spot.x - w.spot.x, o.spot.z - w.spot.z) < 1) ? 0 : !w.on && w.where === "desk" ? .1 : w.on ? 1 + (calm ? 0 : Math.sin(now * Math.sqrt(stiff) * .24) * .035) : 0; w.v += ((to - w.up) * stiff - w.v * (calm ? 2 * Math.sqrt(stiff) : loose)) * dt; const next = w.up + w.v * dt; if (Math.abs(next - w.up) > 1e-5 || Math.abs(to - w.up) > 1e-3) { w.up = next; w.g.userData.lift(Math.max(0, w.up)); } else if (w.up && !to) { w.up = w.v = 0; w.g.userData.lift(0); } } 
 let pose = tray.rotation.y * 91 + pj.position.y * 57 + homeScale, i = 0; for (const o of [...slides, ...props]) { const p = o.g.position, q = o.g.quaternion; pose += (p.x * 1.3 + p.y * 7.1 + p.z * 3.7 + q.x * 5.3 + q.y * 2.9 + q.z * 4.1 + (o.g.visible ? 11 : 0)) * (1 + (i++ % 17) * .37); } for (const w of sheets) if (w.printed || w.moved) pose += (w.g.position.x * 1.7 + w.g.position.y * 6.1 + w.g.position.z * 2.3 + w.g.rotation.x) * (1 + (i++ % 19) * .29); for (const b of boxes) pose += b.out * (13 + i++) + b.g.position.x + b.g.position.z * 3; renderer.shadowMap.needsUpdate = !(Math.abs(pose - posed) < 1e-5); posed = pose; if (below) camera.setViewOffset(innerWidth, innerHeight, 0, 0, innerWidth, innerHeight + below); composer.render(dt); if (!open) settleIn(gap); if (below) { camera.clearViewOffset(); if (open) matchTop(); } });