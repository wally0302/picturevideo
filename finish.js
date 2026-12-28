// The finish on things: what shiny surfaces reflect, the wear and dust on them, and the soft shade where they meet the desk.
import * as THREE from "three";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// ---- The rest of this room, as seen in chrome and glass: cream walls, a paned window behind the viewer, a warm lamp to the right ----
// round: for a lens, one round light in place of the window and nothing else behind the viewer
export function surroundings(pmrem, round = false) {
  const s = new THREE.Scene(), flat = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
  const put = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); s.add(o); return o; };
  const cream = flat("#d8c7aa", .8), shade = flat("#b8a68a", .95), pane = flat("#fff4e4", 13), frame = flat("#5b4a38", .3);
  put(18, 9, .1, cream, 0, 3.5, -4.6); put(18, 9, .1, shade, 0, 3.5, 10); put(.1, 9, 15, shade, -9, 3.5, 2.7); put(.1, 9, 15, cream, 9, 3.5, 2.7);
  put(18, .1, 15, flat("#efe4d0", .75), 0, 8, 2.7); put(18, .1, 15, flat("#a87c4e", .45), 0, -1, 2.7);
  if (round) { const o = new THREE.Mesh(new THREE.CircleGeometry(1.05, 48), pane); o.position.set(-3.75, 1.9, 9.8); o.lookAt(0, 1, 0); s.add(o); } else {
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) put(1.5, 1.35, .1, pane, -4.6 + i * 1.7, 2.6 + j * 1.55, 9.8); // window
  put(3.8, 5, .06, frame, -3.75, 4.15, 9.92);
  }
  put(.1, 5, 1.5, flat("#ffd6a2", 11), 8.8, 3.4, -.5); // the lamp that washes along the wall
  put(3.2, .1, 3.2, flat("#fff0da", 6), 3.5, 7.9, 4); // ceiling light
  if (!round) { put(2.6, 4.6, .5, flat("#4a3a2b", .35), 3.2, 1.3, 9.6); put(1.2, 1.7, .8, flat("#2c2a2b", .4), .6, .4, 8.2); } // a bookcase, and whoever is looking
  const t = pmrem.fromScene(s, .012).texture; s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); return t;
}

// ---- Wear: smudges that break up the shine, a little unevenness in the colour, and dust settling on upward faces ----
const NOISE = `
  varying vec3 vObj; uniform vec3 wear;
  float h3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
export function worn(m, { shine = .2, tone = .05, dust = .1, unit = 1 } = {}) {
  if (m.userData.worn) return; m.userData.worn = true;
  m.onBeforeCompile = s => {
    s.uniforms.wear = { value: new THREE.Vector3(shine, tone, dust) }; s.uniforms.unit = { value: unit };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vObj; uniform float unit;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj = position * unit;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>" + NOISE).replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      float broad = n3(vObj * 8. + 3.), smear = broad * .6 + n3(vObj * vec3(23., 41., 19.)) * .4;
      roughnessFactor = clamp(roughnessFactor + (smear - .42) * wear.x, .03, 1.);
      diffuseColor.rgb *= 1. + (broad - .5) * wear.y;
      float settle = smoothstep(.5, .95, dot(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz)) * wear.z * (.35 + .65 * smear);
      if (settle > .004) settle += settle * .9 * smoothstep(.82, .97, n3(vObj * 95.));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .57, .5), settle); roughnessFactor = mix(roughnessFactor, .95, settle);`);
  };
  m.customProgramCacheKey = () => "worn"; m.needsUpdate = true;
}

// ---- Fewer, bigger pieces: parts of one thing that share a material and never move on their own become a single mesh, so the graphics card is asked far less often ----
// `apart` are the groups inside that do move; join those by themselves. See-through parts stay separate, as they are drawn in order of distance.
const TINY = .03, at = new THREE.Vector3(), tiny = o => { if (!o.isMesh || o.isInstancedMesh) return false; o.geometry.computeBoundingSphere(); return o.geometry.boundingSphere.radius * o.getWorldScale(at).x < TINY; }; // too small to shade anything
export function join(root, ...apart) {
  root.updateWorldMatrix(true, true); const back = root.matrixWorld.clone().invert(), alike = new Map();
  (function look(o) {
    for (const c of o.children) if (!apart.includes(c)) look(c);
    const m = o.material; if (o === root || !o.isMesh || o.isInstancedMesh || o.children.length || !o.visible || Array.isArray(m) || m.transparent || !m.visible) return;
    const key = [m.uuid, o.castShadow, o.receiveShadow, o.renderOrder, !!o.userData.noShade || tiny(o)].join(); alike.has(key) ? alike.get(key).push(o) : alike.set(key, [o]);
  })(root);
  for (const parts of alike.values()) {
    if (parts.length < 2) continue;
    const geo = mergeGeometries(parts.map(o => {
      const from = o.geometry, g = new THREE.BufferGeometry(), n = from.attributes.position.count; for (const k of ["position", "normal", "uv"]) g.setAttribute(k, from.attributes[k].clone());
      g.setIndex(from.index ? from.index.clone() : new THREE.BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1)); return g.applyMatrix4(back.clone().multiply(o.matrixWorld));
    }));
    const [a] = parts, one = new THREE.Mesh(geo, a.material); one.castShadow = a.castShadow; one.receiveShadow = a.receiveShadow; one.renderOrder = a.renderOrder; one.userData.noShade = !!a.userData.noShade || tiny(a);
    for (const o of parts) o.removeFromParent(); root.add(one);
  }
}

// ---- The scene pass: the 3D view is drawn once with smooth edges, then darkened where things meet. Later effects get a plain picture, which is much quicker. ----
// The contact shade is worked out at half size, for solid things only (not glass, lettering or the light itself).
export function scenePass(scene, camera, shaded) {
  const pass = new Pass(), full = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, ...(shaded && { depthTexture: new THREE.DepthTexture(4, 4) }) });
  const mix = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { view: { value: full.texture }, ao: { value: null }, dFull: { value: full.depthTexture ?? null }, dHalf: { value: null }, range: { value: new THREE.Vector2(camera.near, camera.far) }, k: { value: 0 } },
    vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    // Bringing the half-size shade up to full size, each pixel only listens to neighbours at its own depth, so shade never spills over an outline
    fragmentShader: `uniform sampler2D view, ao; uniform highp sampler2D dFull, dHalf; uniform float k; uniform vec2 range; varying vec2 u;
      float far(float d){ return range.x * range.y / (range.y - d * (range.y - range.x)); }
      void main(){
        vec4 c = texture2D(view, u);
        if (k > 0.) {
          ivec2 size = textureSize(dHalf, 0); vec2 p = u * vec2(size) - .5, f = fract(p); ivec2 b = ivec2(floor(p)); float z = far(texture2D(dFull, u).x), sum = 0., all = 0.;
          for (int i = 0; i < 4; i++) {
            ivec2 o = ivec2(i & 1, i >> 1), t = clamp(b + o, ivec2(0), size - 1); vec2 q = mix(1. - f, f, vec2(o));
            float w = (q.x * q.y + .01) / (.0015 + abs(far(texelFetch(dHalf, t, 0).x) - z) / z); sum += w * texelFetch(ao, t, 0).r; all += w;
          }
          c.rgb *= pow(vec3(mix(1., sum / all, k)), vec3(.88, 1., 1.1)); // light that has bounced off wood and paper is warm
        }
        gl_FragColor = c;
      }` });
  const quad = new FullScreenQuad(mix); let ao = null, skip = null;
  if (shaded) {
    ao = new GTAOPass(scene, camera, 4, 4, undefined, { radius: .34, distanceExponent: 1.6, thickness: .5, distanceFallOff: 1, scale: 1.2, samples: 15, screenSpaceRadius: false }, { lumaPhi: 10, depthPhi: .035, normalPhi: 2, radius: 5, radiusExponent: 1.2, rings: 2, samples: 16 });
    ao.output = GTAOPass.OUTPUT.Off; mix.uniforms.ao.value = ao.gtaoMap; mix.uniforms.dHalf.value = ao.depthTexture;
    ao._overrideVisibility = function () {
      if (!skip) { skip = []; scene.traverse(o => { if (o.isPoints || o.isLine || o.userData.noShade || [o.material].flat().some(m => m && (m.transparent || m.visible === false)) || tiny(o)) skip.push(o); }); }
      for (const o of skip) if (o.visible) { o.visible = false; this._visibilityCache.push(o); }
    };
  }
  pass.shade = !!ao; pass.strength = 1; pass.ao = ao; pass.changed = () => skip = null; // call after adding things to the scene
  pass.setSize = (w, h) => { full.setSize(w, h); ao?.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); };
  pass.warm = r => { // prepares the materials for this target ahead of the first frame, leaving out what isn't shown (the cameras, on a phone): preparing is most of the wait on a first visit
    const away = scene.children.filter(o => !o.visible && o.userData.skip); for (const o of away) scene.remove(o);
    r.setRenderTarget(full); const done = r.compileAsync(scene, camera); r.setRenderTarget(null); for (const o of away) scene.add(o); return done; };
  pass.render = (r, write) => {
    r.setRenderTarget(full); r.clear(); r.render(scene, camera);
    if (pass.shade) ao.render(r, null, null);
    mix.uniforms.k.value = pass.shade ? pass.strength : 0; r.setRenderTarget(write); quad.render(r);
  };
  return pass;
}