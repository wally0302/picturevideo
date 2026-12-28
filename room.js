// The workspace around the projector: oak desk, cutting mat, dynamic-aspect prints on the wall, loupe, film rolls, and slide boxes.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { HAND_FONT, rng } from "./art.js";

export const mat = (color, roughness = .6, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
export const cyl = (a, b, h, n = 48, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
export const lathe = (pts, n = 72) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n);
export const turned = (pts, b = .006, n = 96, steps = 2) => {
  const P = pts.map(p => new THREE.Vector2(...p)), out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const p = P[i];
    const a = p.clone().lerp(P[i - 1], Math.min(.45, b / p.distanceTo(P[i - 1])));
    const c = p.clone().lerp(P[i + 1], Math.min(.45, b / p.distanceTo(P[i + 1])));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      out.push(new THREE.Vector2((1 - t) ** 2 * a.x + 2 * t * (1 - t) * p.x + t * t * c.x, (1 - t) ** 2 * a.y + 2 * t * (1 - t) * p.y + t * t * c.y));
    }
  }
  return new THREE.LatheGeometry([...out, P.at(-1)], n);
};
export const puck = (top, bottom, h, b = .006, n = 48) => turned([[0, -h / 2], [bottom, -h / 2], [top, h / 2], [0, h / 2]], b, n);
export const fluted = (r, n, depth) => {
  const s = new THREE.Shape();
  for (let i = 0; i < n; i++) {
    for (const [t, d] of [[0, 1], [.24, 1], [.4, 0], [.84, 0]]) {
      const a = (i + t) / n * Math.PI * 2, q = r - depth * d;
      s[i || t ? "lineTo" : "moveTo"](Math.cos(a) * q, Math.sin(a) * q);
    }
  }
  s.closePath();
  return s;
};
export const box = (w, h, d, r = .015) => new RoundedBoxGeometry(w, h, d, 3, r);
export function add(parent, geo, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function group(parent, x, y, z, ry = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  parent.add(g);
  return g;
}
export function paint(w, h, draw, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const black = mat("#161618", .5), steel = mat("#c4c2bd", .28, .9);

// Pale oak veneer desk surface
export function oak() {
  const t = paint(2048, 2048, (g, W, H) => {
    const r = rng(52);
    g.fillStyle = "#c39a6b";
    g.fillRect(0, 0, W, H);
    const leaf = H / 4;
    for (let n = 0; n < 4; n++) {
      g.fillStyle = ["rgba(255,226,180,.10)", "rgba(92,56,24,.07)", "rgba(255,226,180,.03)", "rgba(92,56,24,.03)"][n];
      g.fillRect(0, n * leaf, W, leaf);
    }
    for (let i = 0; i < 1500; i++) {
      const y = r() * H, p = r() * 6.28, amp = 1 + r() * 5;
      g.lineWidth = .7 + r() ** 4 * 9;
      g.strokeStyle = r() > .45 ? `rgba(104,64,30,${.03 + r() * .13})` : `rgba(244,214,168,${.03 + r() * .1})`;
      for (const o of [-H, 0, H]) {
        if (y + o < -20 || y + o > H + 20) continue;
        g.beginPath();
        for (let x = 0; x <= W; x += 32) {
          const a = x / W * 6.2832;
          g.lineTo(x, y + o + Math.sin(a + p) * amp + Math.sin(a * 2 + p * 3) * amp * .3);
        }
        g.stroke();
      }
    }
    for (let i = 0; i < 15000; i++) {
      g.fillStyle = `rgba(82,48,22,${r() * .24})`;
      g.fillRect(r() * W, r() * H, 8 + r() * 46, 1);
    }
    for (let n = 0; n < 4; n++) {
      g.fillStyle = "rgba(70,40,18,.22)";
      g.fillRect(0, n * leaf, W, 1.2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 3);
  return t;
}

// ---- Dynamic-aspect darkroom prints with white borders & masking tape ----
const LIFTS = [
  { to: [.76, -.65], fold: .2, curl: 6, stiff: 150, loose: 12 },
  { to: [.707, -.707], fold: .03, curl: 2.2, stiff: 105, loose: 13 },
  { to: [.3, -.954], fold: -.08, curl: 1.75, stiff: 60, loose: 9 },
];

export function printSize(aspect = 1.5) {
  const a = Math.max(.5, Math.min(2.2, aspect || 1.5));
  let pw, ph;
  if (a >= 1) {
    pw = .76;
    ph = pw / a;
  } else {
    ph = .74;
    pw = ph * a;
  }
  const padX = .045, padTop = .048, padBot = .108;
  const sw = pw + padX * 2, sh = ph + padTop + padBot;
  const py = (padBot - padTop) / 2;
  return { pw, ph, sw, sh, hw: sw / 2, hh: sh / 2, py };
}

function curl(geo, flat, how, a, out, scaleX, scaleY) {
  const p = geo.attributes.position, n = geo.attributes.normal, c = geo.attributes.color;
  const [ux, uy] = how.to, k = how.curl * a;
  for (let i = 0; i < p.count; i++) {
    const x = flat[i * 3], y = flat[i * 3 + 1];
    // Normalize fold coordinate against sheet size so both landscape and portrait prints lift cleanly
    const nx0 = x * scaleX, ny0 = y * scaleY;
    const t = Math.max(0, nx0 * ux + ny0 * uy - how.fold);
    const q = t * k, bent = q > 1e-5;
    const back = bent ? Math.sin(q) / k - t : 0, up = bent ? (1 - Math.cos(q)) / k : 0;
    const nx = -Math.sin(q) * ux, ny = -Math.sin(q) * uy, nz = Math.cos(q);
    p.setXYZ(i, x + back * ux + nx * out, y + back * uy + ny * out, up + nz * out);
    n.setXYZ(i, nx, ny, nz);
    const tone = 1 + a * (Math.sin(q) * .18 - (t > 0 ? .13 * Math.exp(-((t - .07) ** 2) / .005) : 0));
    c.setXYZ(i, tone, tone, tone);
  }
  p.needsUpdate = n.needsUpdate = c.needsUpdate = true;
  geo.computeBoundingSphere();
}

const RAYS = 18, throws = Array.from({ length: RAYS }, (_, i) => {
  const r = Math.sqrt((i + .5) / RAYS) * .5, a = i * 2.39996;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { slant: { value: new THREE.Vector2(.12 + Math.cos(a) * r, -.62 + Math.sin(a) * r) }, wall: { value: 0 } },
    vertexShader: "uniform vec2 slant; uniform float wall; void main(){ vec4 p = modelMatrix * vec4(position, 1.); p.xy += max(0., p.z - wall - .024) * slant; p.z = wall + .0205; gl_Position = projectionMatrix * viewMatrix * p; }",
    fragmentShader: "void main(){ gl_FragColor = vec4(.03, .018, .008, .036); }",
  });
});
const tape = mat("#cdbb8c", .9, 0, { transparent: true, opacity: .8 });
const paper = mat("#f4f1ea", .85, 0, { side: THREE.DoubleSide, vertexColors: true });
const hidden = new THREE.MeshBasicMaterial({ visible: false });
for (const m of throws) m.side = THREE.DoubleSide;

export function photoPrint(scene, map, a, how, aspect = 1.5) {
  const g = group(scene, 0, 0, 0);
  g.rotation.z = a;
  const dim = printSize(aspect);
  const imgGeo = new THREE.PlaneGeometry(dim.pw, dim.ph, 28, 22);
  imgGeo.translate(0, dim.py, 0);
  const sheets = [
    [new THREE.PlaneGeometry(dim.sw, dim.sh, 28, 28), paper, .004],
    [imgGeo, mat("#ffffff", .7, 0, { map, vertexColors: true }), .0062],
  ].map(([geo, m, out], i) => {
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
    add(g, geo, m, 0, 0, 0, !i);
    return [geo, geo.attributes.position.array.slice(), out];
  });
  const under = new THREE.Group();
  g.add(under);
  for (const m of throws) {
    const o = new THREE.Mesh(sheets[0][0], m);
    o.renderOrder = -1;
    o.frustumCulled = false;
    under.add(o);
  }
  const grab = new THREE.Mesh(new THREE.PlaneGeometry(dim.sw, dim.sh), hidden);
  grab.position.z = .01;
  g.add(grab);
  const t = add(g, new THREE.PlaneGeometry(.24, .085), tape, .01, dim.hh, .012, false);
  t.rotation.z = a * 3;
  under.visible = false;
  const sx = .8 / dim.sw, sy = .8 / dim.sh;
  Object.assign(g.userData, {
    under,
    grab,
    tape: t,
    rest: a,
    how: LIFTS[how],
    hw: dim.hw,
    hh: dim.hh,
    sw: dim.sw,
    sh: dim.sh,
    aspect,
    lift: liftAmt => {
      for (const [geo, flat, out] of sheets) curl(geo, flat, LIFTS[how], liftAmt, out, sx, sy);
    },
  });
  g.userData.lift(0);
  return g;
}

function prints(scene, thumbs, aspects, wallZ, first3) {
  for (const m of throws) m.uniforms.wall.value = wallZ;
  const tilts = [-.035, .025, -.02];
  return first3.map((file, n) => {
    const g = photoPrint(scene, thumbs[file], tilts[n % tilts.length], n % 3, aspects[file] ?? 1.5);
    g.position.z = wallZ + .02;
    return g;
  });
}

// ---- Cutting mat ----
export function cuttingMat(w, d) {
  const cell = .2, m = .14, k = 420, nx = Math.floor((w - m * 2) / cell), nz = Math.floor((d - m * 2) / cell), x0 = (w - nx * cell) / 2, z0 = (d - nz * cell) / 2;
  const t = paint(Math.round(w * k), Math.round(d * k), (g, W, H) => {
    g.fillStyle = "#24473f";
    g.fillRect(0, 0, W, H);
    g.scale(k, k);
    g.strokeStyle = "#d6d6aa";
    g.fillStyle = "#d6d6aa";
    g.lineWidth = .006;
    const line = (a, b, c, e, o) => { g.globalAlpha = o; g.beginPath(); g.moveTo(a, b); g.lineTo(c, e); g.stroke(); };
    for (let i = 0; i <= nx; i++) line(x0 + i * cell, z0, x0 + i * cell, d - z0, i % 5 ? .13 : .42);
    for (let i = 0; i <= nz; i++) line(x0, z0 + i * cell, w - x0, z0 + i * cell, i % 5 ? .13 : .42);
    line(x0, z0, w - x0, z0, .6);
    line(x0, d - z0, w - x0, d - z0, .6);
    line(x0, z0, x0, d - z0, .6);
    line(w - x0, z0, w - x0, d - z0, .6);
    g.globalAlpha = .6;
    g.font = `500 .055px "Helvetica Neue", Helvetica, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let i = 0; i <= nx; i++) g.fillText(String(i), x0 + i * cell, d - z0 / 2);
    for (let i = 1; i <= nz; i++) g.fillText(String(i), x0 / 2, d - z0 - i * cell);
  });
  const g = new THREE.Group();
  add(g, box(w, .024, d, .01), mat("#24473f", .9), 0, .012, 0);
  add(g, new THREE.PlaneGeometry(w - .02, d - .02), mat("#ffffff", .9, 0, { map: t }), 0, .0255, 0, false).rotation.x = -Math.PI / 2;
  return g;
}

// ---- 8x loupe ----
function loupe(scene) {
  const g = group(scene, -.16, .026, -.42, .8);
  g.scale.setScalar(1.22);
  const acrylic = new THREE.MeshPhysicalMaterial({ color: "#e9f1f2", roughness: .04, clearcoat: 1, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false });
  acrylic.onBeforeCompile = s => s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "diffuseColor.a = mix(diffuseColor.a, .8, pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.));\n#include <opaque_fragment>");
  acrylic.customProgramCacheKey = () => "acrylic";
  add(g, lathe([[.2, 0], [.215, 0], [.22, .02], [.2, .15], [.192, .17], [.18, .17], [.186, .15], [.203, .02], [.2, 0]]), acrylic, 0, 0, 0, false).renderOrder = 1;
  const rimGlass = mat("#f4fbfc", .1, 0, { transparent: true, opacity: .6 });
  for (const [r, y] of [[.212, .008], [.19, .165]]) add(g, new THREE.TorusGeometry(r, .006, 8, 72), rimGlass, 0, y, 0, false).rotation.x = Math.PI / 2;
  const body = mat("#232326", .42);
  add(g, turned([[.12, .15], [.197, .15], [.197, .205], [.187, .205], [.187, .22]], .005), body);
  const s = fluted(.205, 48, .0085), hole = new THREE.Path();
  hole.absarc(0, 0, .15, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const kn = new THREE.ExtrudeGeometry(s, { depth: .078, bevelSize: .005, bevelThickness: .006, bevelSegments: 2 });
  kn.rotateX(-Math.PI / 2);
  add(g, toCreasedNormals(kn, .5), mat("#2e2e32", .5), 0, .22, 0);
  add(g, turned([[.18, .302], [.192, .302], [.192, .311], [.18, .311]], .003), steel);
  add(g, turned([[.187, .308], [.187, .35], [.174, .418], [.142, .418], [.131, .39], [.131, .366], [.137, .364], [.137, .35], [.126, .348], [.126, .29]], .008), mat("#1f1f22", .38, 0, { side: THREE.DoubleSide }));
  const ring = paint(1024, 48, (c, W, H) => {
    c.fillStyle = "#131315";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#e8e4da";
    c.font = "600 34px Helvetica, Arial, sans-serif";
    c.textBaseline = "middle";
    for (let i = 0; i < 3; i++) c.fillText("LUPE  8×", 40 + i * W / 3, H / 2);
  });
  add(g, cyl(.1885, .1885, .034, 72, true), mat("#ffffff", .4, 0, { map: ring }), 0, .328, 0, false);
  const lens = new THREE.MeshPhysicalMaterial({ color: "#0a0812", roughness: .02, metalness: .3, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [330, 330], envMapIntensity: .9 });
  add(g, new THREE.SphereGeometry(.2, 48, 16, 0, Math.PI * 2, 0, .69), lens, 0, .182, 0, false);
  return g;
}

// ---- 35mm film cartridges ----
const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';
const STOCK = {
  gold: {
    bg: "#f2b01c",
    art(t) {
      t.side("Kodak", 128, 300, `800 40px ${SANS}`, "#1b1916", "end");
      t.side("GOLD", 58, 20, `700 88px ${SERIF}`, "#1b1916", "start", 282);
      t.side("200", -22, 66, `800 84px ${SANS}`, "#1b1916");
      t.block(-62, 9, "#d3271f");
      t.block(-53, 5, "#1b1916");
      t.side("36 exp.  35 mm film for color prints", 178, 22, `500 17px ${SANS}`, "#1b1916");
      t.side("PROCESS C-41", 200, 22, `600 13px ${SANS}`, "#1b1916");
    },
  },
  portra: {
    bg: "#efe9dc",
    art(t) {
      t.block(-130, 222, "#5f4a92");
      t.block(92, 7, "#f2b61c");
      t.side("Kodak", 180, 22, `800 30px ${SANS}`, "#1b1916");
      t.side("Professional", 180, 298, `500 19px ${SANS}`, "#4a3b73", "end");
      t.side("Portra", 118, 22, `700 74px ${SANS}`, "#4a3b73", "start", 276);
      t.side("400", 18, 22, `800 88px ${SANS}`, "#ffffff");
      t.side("36", 18, 298, `300 88px ${SANS}`, "#cfc4ea", "end");
      t.side("Color negative film  ·  135-36", -10, 22, `500 16px ${SANS}`, "#e5def5");
    },
  },
  superia: {
    bg: "#128247",
    art(t) {
      t.block(-60, 172, "#f3f1ea");
      t.block(112, 9, "#d3271f");
      t.side("FUJICOLOR", 262, 22, `800 36px ${SANS}`, "#ffffff");
      t.side("36", 258, 300, `300 46px ${SANS}`, "#ffffff", "end");
      t.side("SUPERIA", 156, 20, `italic 800 78px ${SANS}`, "#ffffff", "start", 282);
      t.side("400", 34, 22, `800 88px ${SANS}`, "#14683a");
      t.side("CA135-36", 78, 298, `600 19px ${SANS}`, "#14683a", "end");
      t.side("Film for color prints", 52, 298, `500 14px ${SANS}`, "#3a3a38", "end");
      t.side("PROCESS C-41", 34, 298, `600 12px ${SANS}`, "#3a3a38", "end");
    },
  },
  c200: {
    bg: "#f0eee6",
    bands: [["#128247", 0, .6]],
    art(t) {
      t.text("36", -40, 100, `italic 300 78px ${SANS}`, "#1b1916");
      t.text("200", 64, 100, `italic 500 82px ${SANS}`, "#1b1916", 138);
      t.line(54, 18, 54, 310, "#8d9a90");
      t.text("CA135", -38, 156, `italic 600 23px ${SANS}`, "#ffffff");
      t.line(-40, 168, 44, 168, "#ffffff");
      t.text("C200", 66, 184, `italic 800 50px ${SANS}`, "#ffffff");
      t.text("FUJICOLOR", 66, 224, `800 27px ${SANS}`, "#ffffff", 136);
      t.text("FILM FOR COLOR PRINTS", 66, 246, `500 13px ${SANS}`, "#ffffff", 136);
      t.text("PROCESS", 66, 288, `500 12px ${SANS}`, "#ffffff");
      t.box(128, 275, 44, 17, "#ffffff");
      t.text("C-41", 135, 288, `700 13px ${SANS}`, "#ffffff");
      t.text("36 exp.", -38, 290, `600 17px ${SANS}`, "#ffffff");
      t.side("C200  135-36  200/24\u00b0", 32, 306, `500 13px ${SANS}`, "#d6ecdf", "end");
    },
  },
  slide: {
    bg: "#123f39",
    art(t) {
      t.block(-60, 200, "#1f6fa3");
      t.block(140, 6, "#e9c34a");
      t.side("FUJICHROME", 272, 22, `700 30px ${SANS}`, "#e9c34a");
      t.side("36", 268, 300, `300 42px ${SANS}`, "#f3f1ea", "end");
      t.side("Velvia", 188, 22, `italic 700 82px ${SERIF}`, "#f3f1ea", "start", 280);
      t.side("Color reversal film for professionals", 157, 22, `500 15px ${SANS}`, "#bcd2cb");
      t.side("50", 68, 22, `800 80px ${SANS}`, "#f3f1ea");
      t.side("RVP 135-36", 110, 298, `600 19px ${SANS}`, "#f3f1ea", "end");
      t.side("Color slide film", 88, 298, `500 15px ${SANS}`, "#d5e6ef", "end");
      t.side("PROCESS E-6", 69, 298, `600 12px ${SANS}`, "#d5e6ef", "end");
    },
  },
  ultra: {
    bg: "#f2b01c",
    art(t) {
      t.block(-60, 202, "#2b3f8f");
      t.block(142, 9, "#d3271f");
      t.side("Kodak", 270, 22, `800 34px ${SANS}`, "#1b1916");
      t.side("36 exp.", 270, 298, `600 23px ${SANS}`, "#1b1916", "end");
      t.side("UltraMax", 194, 20, `800 70px ${SANS}`, "#2b3f8f", "start", 282);
      t.side("All-purpose film for bright, sharp color", 163, 22, `500 15px ${SANS}`, "#1b1916");
      t.side("400", 68, 22, `800 80px ${SANS}`, "#ffffff");
      t.side("GC 135-36", 110, 298, `600 19px ${SANS}`, "#ffffff", "end");
      t.side("35 mm film for", 88, 298, `500 14px ${SANS}`, "#cfd8f5", "end");
      t.side("color prints", 70, 298, `500 14px ${SANS}`, "#cfd8f5", "end");
    },
  },
};

function printer(q, H) {
  const twice = draw => { for (const o of [0, 768]) { q.save(); q.translate(o, 0); draw(); q.restore(); } };
  return {
    block: (x, w, col) => twice(() => { q.fillStyle = col; q.fillRect(x, 0, w, H); }),
    text: (s, x, y, font, col, max) => twice(() => { q.font = font; q.fillStyle = col; q.fillText(s, x, y, max); }),
    side: (s, x, y, font, col, align = "start", max) => twice(() => { q.translate(x, y); q.rotate(Math.PI / 2); q.font = font; q.fillStyle = col; q.textAlign = align; q.fillText(s, 0, 0, max); }),
    line: (a, b, c, d, col) => twice(() => { q.strokeStyle = col; q.lineWidth = 1.5; q.beginPath(); q.moveTo(a, b); q.lineTo(c, d); q.stroke(); }),
    box: (x, y, w, h, col) => twice(() => { q.strokeStyle = col; q.lineWidth = 1.3; q.strokeRect(x, y, w, h); }),
  };
}
const sprocket = paint(512, 128, (g, W, H) => {
  g.fillStyle = "#4b3a36";
  g.fillRect(0, 0, W, H);
  for (let x = 8; x < W; x += 32) for (const y of [7, H - 21]) g.clearRect(x, y, 14, 14);
});
const filmMat = mat("#ffffff", .25, 0, { map: sprocket, alphaTest: .5, side: THREE.DoubleSide });
const R = .165, HT = .43;
const enamel = mat("#242427", .36);
const END = turned([[R - .01, -.013], [R + .008, -.013], [R + .008, .014], [.151, .014], [.146, .006], [.126, .006], [.119, .016], [.02, .016]], .005, 56);
const SPOOL = turned([[.062, 0], [.062, .075], [.041, .075], [.037, .004], [0, .004]], .006, 28);
const HUB = puck(.05, .05, .026, .005, 20), KEY = new THREE.BoxGeometry(.076, .03, .012);

function roll(scene, stock, x, z, { lying = false, ry = 0, leader = 0, y = .026 } = {}) {
  const s = STOCK[stock], g = group(scene, x, y, z, ry), c = new THREE.Group();
  g.add(c);
  if (lying) { c.rotation.z = Math.PI / 2; c.position.y = R + .012; } else c.position.y = HT / 2 + .035;
  const wrap = text => paint(text ? 1536 : 8, text || s.bands ? 640 : 8, (q, w, h) => {
    const W = w / 2, H = h / 2;
    q.scale(2, 2);
    q.fillStyle = s.bg;
    q.fillRect(0, 0, W, H);
    for (const [col, a, b] of s.bands ?? []) { q.fillStyle = col; q.fillRect(0, H * (1 - b), W, H * (b - a)); }
    if (text) s.art(printer(q, H));
  });
  add(c, cyl(R, R, HT, 56, true), mat("#ffffff", .32, .15, { map: wrap(true) })).rotation.y = -.85;
  for (const k of [0, 1]) add(c, END, enamel, 0, (k ? -1 : 1) * HT / 2, 0).rotation.x = k * Math.PI;
  add(c, SPOOL, enamel, 0, HT / 2 + .014, 0);
  add(c, KEY, enamel, 0, HT / 2 + .035, 0).rotation.y = .6;
  add(c, HUB, enamel, 0, -HT / 2 - .02, 0);
  const plain = wrap(false);
  plain.repeat.y = (HT - .01) / HT;
  plain.offset.y = .005 / HT;
  const lip = group(group(c, 0, 0, 0, lying ? 1.7 : .95), 0, 0, R * .93);
  add(lip, box(.15, HT - .01, .03, .01), mat("#ffffff", .4, .1, { map: plain }), .07, 0, .004);
  add(lip, box(.012, HT - .03, .02, .004), black, .148, 0, .004);
  if (leader) {
    const W = HT * .8, n = 28, geo = new THREE.PlaneGeometry(1, W, n, 1), p = geo.attributes.position, u = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const t = p.getX(i) + .5, a = t * leader * 1.9;
      p.setX(i, .148 + Math.sin(a) / 1.9);
      p.setZ(i, .004 + (1 - Math.cos(a)) / 1.9);
      if (t > .5 && p.getY(i) > 0) p.setY(i, W / 2 - W * .42 * THREE.MathUtils.smoothstep(t, .5, .62));
      u.setX(i, t * leader * 1.6);
      u.setY(i, p.getY(i) / W + .5);
    }
    geo.computeVertexNormals();
    add(lip, geo, filmMat);
  }
  return g;
}

function film(scene) {
  return [
    roll(scene, "gold", .1, -1.95, { ry: .5, y: 0 }),
    roll(scene, "portra", 1.02, -2.15, { ry: -.1, y: 0 }),
    roll(scene, "superia", 1.18, -1.05, { lying: true, ry: .55 }),
    roll(scene, "c200", .62, -.6, { ry: .25, leader: .34 }),
    roll(scene, "slide", -1.02, 1.7, { lying: true, ry: -.75, y: 0 }),
    roll(scene, "ultra", 3.5, .16, { lying: true, ry: .8 }),
  ];
}

export function furnish(scene, { thumbs, aspects, wallZ, first3 }) {
  const kit = [loupe(scene), ...film(scene)];
  const wallPrints = prints(scene, thumbs, aspects, wallZ, first3);
  return { kit, wallPrints };
}

// ---- Slide drawer boxes ----
export const BOX = { w: .66, h: .23, d: .66 };
const LID = (() => {
  const s = new THREE.Shape(), a = BOX.w / 2 - .003, b = BOX.d / 2 - .003, n = .052;
  s.moveTo(-a, b); s.lineTo(a, b); s.lineTo(a, -b); s.lineTo(n, -b); s.absarc(0, -b, n, 0, Math.PI); s.lineTo(-a, -b); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: .007, bevelSize: .003, bevelThickness: .003, bevelSegments: 2, curveSegments: 20 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, .003, 0);
  return toCreasedNormals(g, .6);
})();
const PRINT = { kodak: { bg: "#f0b31a", band: "#cf2a1f" }, fuji: { bg: "#1f8449", band: "#f1eee4" }, plain: { bg: "#d3c7b0", band: "#8d816b" } };

export function slideBox(name, print, seed) {
  const { w, h, d } = BOX, s = PRINT[print], e = .013, g = new THREE.Group(), drawer = new THREE.Group(), card = mat(s.bg, .72), inside = mat("#b9ab90", .95), r = rng(seed);
  add(g, box(w, e, d, .005), card, 0, e / 2, 0);
  add(g, LID, card, 0, h - e, 0);
  for (const k of [-1, 1]) add(g, box(e, h, d, .005), card, k * (w - e) / 2, h / 2, 0);
  add(g, box(w, h, e, .005), card, 0, h / 2, -(d - e) / 2);
  const stripe = mat(s.band, .72);
  add(g, box(w + .002, .001, .09, .0004), stripe, 0, h + .0003, d / 2 - .13, false);
  for (const k of [-1, 1]) add(g, box(.001, h - .01, .09, .0004), stripe, k * (w / 2 + .0003), h / 2, d / 2 - .13, false);
  const cut = mat("#cbbd9f", .9), strip = (a, b) => new THREE.BoxGeometry(a, b, .002);
  for (const k of [-1, 1]) {
    add(g, strip(.006, h - .012), cut, k * (w - e) / 2, h / 2, d / 2 - .0002, false);
    const side = w / 2 - .006 - .054;
    add(g, strip(side, .006), cut, k * (.054 + side / 2), h - e / 2, d / 2 - .0002, false);
  }
  add(g, strip(w - .012, .006), cut, 0, e / 2, d / 2 - .0002, false);
  const iw = w - e * 2 - .008, ih = h - e * 2 - .008;
  const front = paint(768, 256, (c, W, H) => {
    c.fillStyle = s.bg;
    c.fillRect(0, 0, W, H);
    c.fillStyle = s.band;
    c.fillRect(0, H - 34, W, 34);
    c.save();
    c.translate(W / 2, H * .43);
    c.rotate((r() - .5) * .025);
    c.fillStyle = "#f3eee0";
    c.shadowColor = "rgba(0,0,0,.3)";
    c.shadowBlur = 5;
    c.shadowOffsetY = 2;
    c.fillRect(-W * .465, -78, W * .93, 156);
    c.shadowColor = "transparent";
    c.fillStyle = "#1f2a55";
    c.textAlign = "center";
    c.textBaseline = "middle";
    let size = 104;
    do {
      c.font = `700 ${size}px ${HAND_FONT}`;
      size -= 4;
    } while (size > 36 && c.measureText(name).width > W * .84);
    c.fillText(name, 0, 4);
    c.restore();
  });
  const y = h / 2;
  g.add(drawer);
  add(drawer, box(iw, ih, .014, .004), card, 0, y, d / 2 - .012);
  add(drawer, new THREE.PlaneGeometry(iw - .006, ih - .006), mat("#ffffff", .75, 0, { map: front }), 0, y, d / 2 - .0045, false);
  add(drawer, box(iw, .008, d - .05, .003), inside, 0, e + .008, 0);
  for (const k of [-1, 1]) add(drawer, box(.008, ih * .8, d - .05, .003), inside, k * (iw / 2 - .004), e + ih * .4, 0);
  add(drawer, box(iw, ih * .8, .008, .003), inside, 0, e + ih * .4, -d / 2 + .03);
  g.userData.drawer = drawer;
  return g;
}
