// The projected picture, the volumetric beam and floating dust motes.
// Supports dynamic per-photo aspect ratios via setHalf(hx, hy).
import * as THREE from "three";
import { rng } from "./art.js";

const common = /* glsl */`
  uniform sampler2D art; uniform float on, blur, time, motion, lodK, color; uniform vec3 A, C; uniform vec2 halfSize;
  float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

export function makeLight(art, A, C, halfSize, S0) {
  const u = {
    art: { value: art },
    on: { value: 0 },
    blur: { value: 1 },
    time: { value: 0 },
    motion: { value: 1 },
    lodK: { value: 0 },
    color: { value: 1 },
    haze: { value: 1 },
    A: { value: A },
    C: { value: C },
    halfSize: { value: halfSize },
  };
  const base = { uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

  // Unit-scaled 2.3x2.3 plane scaled by (halfSize.x, halfSize.y, 1) so raycasting & rendering resize together.
  const picture = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 2.3),
    new THREE.ShaderMaterial({
      ...base,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `varying vec2 p; void main(){ p = (uv * 2. - 1.) * 1.15; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: common + /* glsl */`
        varying vec2 p;
        float vnoise(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
        void main(){
          float asp = halfSize.x / max(halfSize.y, .001);
          vec2 stepScale = asp >= 1. ? vec2(1., asp) : vec2(1. / asp, 1.);
          vec2 weave = motion * vec2(sin(time*7.3) + sin(time*3.1), sin(time*5.7)) * .00035;
          vec2 uv = p * .5 + .5 + weave;
          vec3 col = vec3(0.), hal = vec3(0.); float wsum = 0.;
          // Lens blur while focusing
          for (int i = 0; i < 20; i++) { float f = float(i), a = f * 2.39996, r = sqrt(f / 20.) * blur * .045;
            col += textureLod(art, uv + vec2(cos(a), sin(a)) * stepScale * r, max(0., blur * 5. + lodK)).rgb; }
          col /= 20.;
          if (blur < .02) col = texture(art, uv).rgb;
          // Halation: bright highlights scatter into the warm red layer
          for (int i = 0; i < 32; i++) { float f = float(i) + .5, a = f * 2.39996, q = f / 32., w = exp(-3. * q);
            vec3 s = textureLod(art, uv + vec2(cos(a), sin(a)) * stepScale * q * .05, max(0., 3.2 + lodK)).rgb;
            hal += w * smoothstep(.55, 1., s.r) * vec3(1.); wsum += w; }
          float h = hal.r / wsum, lum = dot(col, vec3(.25, .6, .15));
          col += h * vec3(.6, .07, .01) * color * (1. - smoothstep(.3, 1., lum));
          // Isotropic film grain matched to true photo proportions
          vec2 g = uv * (asp >= 1. ? vec2(asp, 1.) : vec2(1., 1. / asp));
          float n = vnoise(g * 520.) * .6 + vnoise(g * 260. + 40.) * .4 - .5;
          float tone = sqrt(clamp(lum + h * .3, 0., 1.));
          col *= 1. + n * .5 * (1. - tone * .75) * (1. - blur);
          col = max(col, 0.) + .003;
          // Rounded 35mm film gate mask
          vec2 d = abs(p * halfSize) - halfSize + .055; float sd = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - .055;
          float gate = 1. - smoothstep(-.03 - blur * .12, .014, sd); col *= gate;
          col *= 1. - .1 * dot(p, p);
          // Subtle light spill onto the plaster wall around the frame
          float spill = (1. - gate) * exp(-max(sd, 0.) * 17.) * (1. - smoothstep(.1, .19, sd));
          col += textureLod(art, clamp(uv, .03, .97), 5. + lodK).rgb * spill * .06;
          gl_FragColor = vec4(col * vec3(1., .865, .67) * on * 1.12, gate * min(on, 1.) * .62);
        }`,
    })
  );
  picture.position.copy(C);
  picture.scale.set(halfSize.x, halfSize.y, 1);

  const g = new THREE.BoxGeometry(2, 2, 1), pos = g.attributes.position, block = pos.array.slice(), near = { value: S0 };
  u.S0 = near;

  const aim = s0 => {
    near.value = s0;
    picture.position.copy(C);
    picture.scale.set(halfSize.x, halfSize.y, 1);
    for (let i = 0; i < pos.count; i++) {
      const s = block[i * 3 + 2] > 0 ? s0 : .995;
      pos.setXYZ(
        i,
        A.x + (C.x - A.x) * s + block[i * 3] * halfSize.x * s,
        A.y + (C.y - A.y) * s + block[i * 3 + 1] * halfSize.y * s,
        A.z + (C.z - A.z) * s
      );
    }
    pos.needsUpdate = true;
  };
  aim(S0);

  const setHalf = (hx, hy) => {
    halfSize.set(hx, hy);
    aim(near.value);
  };

  const beam = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      ...base,
      side: THREE.BackSide,
      vertexShader: `varying vec3 w; void main(){ w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: common + /* glsl */`
        uniform float haze, S0; varying vec3 w;
        void clip(float a, float b, inout float t0, inout float t1){ if (abs(b) < 1e-6) { if (a < 0.) t1 = -1.; return; } float t = -a / b; if (b > 0.) t0 = max(t0, t); else t1 = min(t1, t); }
        void main(){
          vec3 o = cameraPosition, d = w - o; float len = length(d); d /= len;
          float t0 = 0., t1 = len, L = A.z - C.z, sa = (A.z - o.z) / L, sb = -d.z / L; vec2 dir = C.xy - A.xy;
          clip(sa - S0, sb, t0, t1);
          for (int i = 0; i < 2; i++) {
            float ca = (i == 0 ? o.x - A.x - dir.x * sa : o.y - A.y - dir.y * sa), cb = (i == 0 ? d.x - dir.x * sb : d.y - dir.y * sb);
            float hs = i == 0 ? halfSize.x : halfSize.y;
            clip(hs * sa - ca, hs * sb - cb, t0, t1); clip(hs * sa + ca, hs * sb + cb, t0, t1);
          }
          if (t1 <= t0) discard;
          const int N = 22; float dt = (t1 - t0) / float(N), j = hash(gl_FragCoord.xy + fract(time * motion) * 91.); vec3 sum = vec3(0.);
          for (int i = 0; i < N; i++) {
            vec3 p = o + d * (t0 + (float(i) + j) * dt); float s = (A.z - p.z) / L;
            vec2 q = (p.xy - A.xy - dir * s) / (halfSize * s);
            float smoke = .75 + .25 * sin(p.x * 3.1 + time * .21) * sin(p.y * 4.3 - time * .17 + p.z * 2.);
            vec2 e = smoothstep(1., .8, abs(q));
            sum += (textureLod(art, q * .5 + .5, 5.5 + lodK).rgb + .05) * smoke * e.x * e.y / (s * s * 5. + .12);
          }
          gl_FragColor = vec4(sum * dt * vec3(1., .9, .76) * on * haze * .42, 1.);
        }`,
    })
  );
  beam.frustumCulled = false;
  beam.renderOrder = 2;

  const N = 420, r = rng(5), a = new Float32Array(N * 3), k = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    a[i * 3] = r() * 2 - 1;
    a[i * 3 + 1] = r() * 2 - 1;
    a[i * 3 + 2] = S0 + Math.cbrt(r()) * (.97 - S0);
    k[i] = r();
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute("position", new THREE.BufferAttribute(a, 3));
  dg.setAttribute("k", new THREE.BufferAttribute(k, 1));
  const dust = new THREE.Points(
    dg,
    new THREE.ShaderMaterial({
      ...base,
      vertexShader: common + /* glsl */`
        attribute float k; varying float b;
        void main(){ vec2 q = position.xy + vec2(sin(time * .13 + k * 40.), sin(time * .1 + k * 70.) - time * .02 * k) * .12;
          q = mod(q + 1., 2.) - 1.; float s = position.z;
          vec3 w = mix(A, C, s) + vec3(q * halfSize * s, 0.); vec4 v = modelViewMatrix * vec4(w, 1.);
          vec2 e = smoothstep(1., .85, abs(q));
          b = e.x * e.y * (.35 + .65 * k) * (.6 + .4 * sin(time * (.6 + k) + k * 60.)) * min(1., .35 / s);
          gl_Position = projectionMatrix * v; gl_PointSize = clamp((6. + 16. * k * k) / -v.z, 1., 9.); }`,
      fragmentShader: `uniform float on, haze; varying float b; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1., .88, .7) * smoothstep(.5, 0., d) * b * on * haze * 1.8, 1.); }`,
    })
  );
  dust.frustumCulled = false;
  dust.renderOrder = 3;
  return { u, picture, beam, dust, aim, setHalf };
}
