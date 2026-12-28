'use strict';

// light3d.js — the light of the 3D page: which graphics level is on, the pool of torch lights, real shadows, flames, shafts of light, dust and the fog behind
// the walls. Nothing here is random during play: flicker and drift come from the clock.

// ---------------------------------------------------------------- Graphics level
// settings.graphics is auto, high or low. AUTO starts high on a computer and low on a touch device, and steps down once, for this visit, when the game runs slowly.
const Gfx = { level: '', broken: '', stepped: false, sum: 0, n: 0, wait: 0 };
function gfxWanted() {
  if (Gfx.broken) return 'low'; // a graphics feature is missing or the glow failed: never tried again this visit
  if (settings.graphics === 'high' || settings.graphics === 'low') return settings.graphics;
  return Gfx.stepped || isMobile ? 'low' : 'high';
}
// Called once a drawn frame with the time since the last one, in ms. Over 24 ms on average for 3 seconds of play: step down. It never steps back up
function gfxWatch(ms, playing) {
  if (!playing || Gfx.level !== 'high' || settings.graphics !== 'auto' || !(ms > 0)) { Gfx.sum = Gfx.n = 0; if (!playing) Gfx.wait = 1000; return; }
  ms = Math.min(ms, 250); // a tab left and come back to is one long frame, not a slow game
  if (Gfx.wait > 0) { Gfx.wait -= ms; return; } // the first second builds the room and its shaders
  Gfx.sum += ms; Gfx.n++;
  if (Gfx.sum < 3000) return;
  if (Gfx.sum / Gfx.n > 24) Gfx.stepped = true;
  Gfx.sum = Gfx.n = 0;
}
const isHigh = () => Gfx.level === 'high';

// ---------------------------------------------------------------- Lights
const Light3D = (function () {
  const A = LOOK3D.all, pool = [], spots = []; // spots: what gives light in this place: { x, y, z, power, reach, colour, ph, nx, nz, w: wanted now }
  let look = LOOK3D.c_gate, root = null, sun = null;
  const tmp = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), dir = new THREE.Vector3(...A.keyDir).normalize();

  function setup(scene, key) {
    root = scene; sun = key;
    for (let i = 0; i < A.lights; i++) { const l = new THREE.PointLight(0xffffff, 0, 100); l.visible = false; scene.add(l); pool.push({ l, s: null, k: 0 }); }
    const c = sun.shadow.camera; c.left = c.bottom = -A.shadowBox; c.right = c.top = A.shadowBox; c.near = 100; c.far = 2600;
    sun.shadow.mapSize.set(A.shadowMap, A.shadowMap); sun.shadow.radius = A.shadowSoft; sun.shadow.bias = A.shadowBias; sun.shadow.normalBias = A.shadowNormalBias;
    scene.add(sun.target);
    right.crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(); up.crossVectors(dir, right);
  }
  // The number of lights changes only here, when the graphics level does
  function level(high) {
    for (const p of pool) { p.l.visible = high; p.s = null; p.k = 0; p.l.intensity = 0; }
    sun.castShadow = high;
    if (!high && sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  function clear() { spots.length = 0; for (const p of pool) p.s = null; } // a light keeps its strength k, so a rebuilt room does not blink
  function add(s) { s.ph = (s.x * 0.37 + s.z * 0.71) % 6.283; s.w = false; spots.push(s); return s; }

  // The nearest torches to (x, z) have the real lights. A light whose torch is no longer among them fades out, moves, and fades in
  function step(x, z, dt, t) {
    const n = pool.length;
    for (const s of spots) { s.w = false; s.d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z); }
    for (let i = 0; i < n; i++) { let b = null; for (const s of spots) if (!s.w && (!b || s.d < b.d)) b = s; if (!b || b.d > 1.7e6) break; b.w = true; }
    for (const p of pool) if (p.s && p.s.w) p.s.w = 'held';
    for (const p of pool) {
      if (!p.s || p.s.w !== 'held') {
        p.k = Math.max(0, p.k - A.lightFade * dt);
        if (p.k === 0 || !p.s) { // free to move
          p.s = null; let b = null; for (const s of spots) if (s.w === true && (!b || s.d < b.d)) b = s;
          if (b) { b.w = 'held'; p.s = b; p.l.position.set(b.x, b.y, b.z); p.l.color.set(b.colour); p.l.distance = b.reach; }
        }
      } else p.k = Math.min(1, p.k + A.lightFade * dt);
      const s = p.s; p.l.intensity = s ? p.k * s.power * flicker(t, s.ph) : 0;
    }
  }
  const flicker = (t, ph) => 1 - A.flicker + A.flicker * (0.55 * Math.sin(t * 11 + ph) + 0.3 * Math.sin(t * 17.3 + ph * 2.1) + 0.35 * Math.sin(t * 5.1 + ph * 0.7));
  const settle = (x, z, t) => { step(x, z, 9, t); step(x, z, 9, t); }; // a room seen for the first time is lit at once

  // The shadow box: centred a little ahead of the hunter, moved in whole shadow pixels so edges do not crawl
  function follow(x, z, fx, fz) {
    const px = A.shadowBox * 2 / A.shadowMap; tmp.set(x + fx * A.shadowBox * 0.45, 0, z + fz * A.shadowBox * 0.45);
    const a = Math.round(tmp.dot(right) / px) * px, b = Math.round(tmp.dot(up) / px) * px, c = tmp.dot(dir);
    sun.target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, c);
    sun.position.copy(sun.target.position).addScaledVector(dir, 1300);
  }

  // Light painted into the stone when a room is built: how strongly the torches reach (x, y, z) on a face that looks along (nx, ny, nz). out[0] torches, out[1] roof light
  const out = [0, 0];
  function bake(x, y, z, nx, ny, nz, from = spots) {
    let a = 0, b = 0;
    for (const s of from) {
      const dx = s.x - x, dy = s.y - y, dz = s.z - z, R = s.roof ? s.reach : A.bakeReach * (look.reach || 1), d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > R * R || !(s.torch || s.roof)) continue;
      if (s.torch && (x - s.fx) * s.nx + (z - s.fz) * s.nz < -2) continue; // the other side of the wall it hangs on
      const d = Math.sqrt(d2) || 1, face = (dx * nx + dy * ny + dz * nz) / d, k = 1 - d / R;
      const v = k * k * Math.max(0, 0.3 + 0.7 * face);
      if (s.roof) b += v; else a += v;
    }
    out[0] = Math.min(a, 1.6); out[1] = Math.min(b, 1.4); return out;
  }
  // Adds aGlow to a shape already standing at (ox, oy, oz), or at unit height that will be stretched to `tall`
  function bakeGeometry(g, ox, oy, oz) {
    const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 2);
    g.computeBoundingBox(); const b = g.boundingBox, gap = (v, lo, hi) => Math.max(0, lo - v, v - hi); // only what can reach the shape at all is asked about for each corner
    const near = spots.filter(s => (s.torch || s.roof) && Math.hypot(gap(s.x, b.min.x + ox, b.max.x + ox), gap(s.y, b.min.y + oy, b.max.y + oy), gap(s.z, b.min.z + oz, b.max.z + oz)) <= (s.roof ? s.reach : A.bakeReach * (look.reach || 1)));
    for (let i = 0; i < p.count; i++) { const r = bake(p.getX(i) + ox, p.getY(i) + oy, p.getZ(i) + oz, n.getX(i), n.getY(i), n.getZ(i), near); a[i * 2] = r[0]; a[i * 2 + 1] = r[1]; }
    g.setAttribute('aGlow', new THREE.BufferAttribute(a, 2)); return g;
  }

  return { setup, level, clear, add, step, settle, follow, bake, bakeGeometry, flicker, pool, spots, get look() { return look; }, set look(v) { look = v; } };
})();

// ---------------------------------------------------------------- Flames, halos, shafts, dust and the far dark
// All of these are one instanced mesh or one cloud of points each. fog: false, or the fog's colour would be added on top as a box of haze.
const Air3D = (function () {
  const T = { value: 0 }, noFog = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  // A flat card that turns to the camera. size comes from the instance's own scale, so an instance shrunk to nothing is gone. pull brings it towards the camera, off the wall behind it
  const CARD = (upright, pull) => `attribute float aPh; uniform float uT; varying vec2 vP; varying float vPh;
    void main() { vP = uv * 2.0 - 1.0; vPh = aPh; vec4 c = modelViewMatrix * instanceMatrix * vec4(0, 0, 0, 1); float w = length(instanceMatrix[0].xyz), h = length(instanceMatrix[1].xyz);
      vec3 u = ${upright ? 'normalize((viewMatrix * vec4(0, 1, 0, 0)).xyz)' : 'vec3(0, 1, 0)'};
      c.xyz += vec3(1, 0, 0) * position.x * w + u * position.y * h; c.xyz += normalize(-c.xyz) * ${pull}.0 * step(0.001, w); gl_Position = projectionMatrix * c; }`;
  const OUT = '\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n';
  const flameMat = colour => new THREE.ShaderMaterial({ ...noFog, uniforms: { uT: T, uC: { value: new THREE.Color(colour) }, uP: { value: isHigh() ? LOOK3D.all.flame : LOOK3D.all.lowFlame } }, vertexShader: CARD(true, 4), fragmentShader: `
    uniform float uT, uP; uniform vec3 uC; varying vec2 vP; varying float vPh;
    void main() { float y = vP.y * 0.5 + 0.5, t = uT * 6.0 + vPh * 7.0;
      float x = vP.x + (sin(y * 7.0 - t * 1.7) * 0.16 + sin(y * 13.0 - t * 2.9) * 0.08) * y;          // the tongue sways more towards the tip
      float w = 0.62 * sqrt(clamp(y * 3.2, 0.0, 1.0)) * pow(max(0.0, 1.0 - y * (1.02 + 0.12 * sin(t * 1.3))), 0.75);
      float a = 1.0 - smoothstep(w * 0.35, w + 0.02, abs(x)), core = 1.0 - smoothstep(0.0, w * 0.7 + 0.01, abs(x) + y * 0.35);
      vec3 c = mix(uC, vec3(1.0, 0.95, 0.85), core * 0.75); gl_FragColor = vec4(c * a * uP * (0.35 + core), a); ${OUT} }` });
  const haloMat = (colour, k) => new THREE.ShaderMaterial({ ...noFog, uniforms: { uT: T, uC: { value: new THREE.Color(colour) }, uP: { value: k } }, vertexShader: CARD(false, 26), fragmentShader: `
    uniform float uT, uP; uniform vec3 uC; varying vec2 vP; varying float vPh;
    void main() { float r = length(vP), a = pow(max(0.0, 1.0 - r), 2.4) * (0.85 + 0.15 * sin(uT * 9.0 + vPh)); gl_FragColor = vec4(uC * a * uP, a); ${OUT} }` });
  // A shaft from the roof: a cone that comes out of the dark above, is strongest low down and melts into the pool it paints on the floor, soft at its sides. aOn: 0 for a chamber he is not in, or the wall between would cut it off in a hard line
  const shaftGeo = new THREE.CylinderGeometry(0.42, 1, 1, 20, 1, true).translate(0, 0.5, 0);
  const shaftMat = colour => new THREE.ShaderMaterial({ ...noFog, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { uT: T, uC: { value: new THREE.Color(colour) }, uP: { value: LOOK3D.all.shaft }, uK: { value: 1 } }, vertexShader: `
    attribute float aOn; varying float vY, vOn; varying vec3 vN, vV; varying vec3 vW;
    void main() { vOn = aOn; vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz; vY = position.y; vec4 v = viewMatrix * w; vV = -v.xyz; vN = normalize((viewMatrix * vec4(normalize(vec3(normal.x, 0.0, normal.z)), 0.0)).xyz); gl_Position = projectionMatrix * v; }`, fragmentShader: `
    uniform float uT, uP, uK; uniform vec3 uC; varying float vY, vOn; varying vec3 vN, vV, vW;
    void main() { float f = abs(dot(normalize(vN), normalize(vV))), s = 0.72 + 0.28 * sin(vW.x * 0.11 + vW.z * 0.09 + uT * 0.35) * sin(vW.z * 0.17 - uT * 0.22);
      float a = f * f * s * smoothstep(0.0, 0.13, vY) * (1.0 - smoothstep(0.16, 0.8, vY)) * smoothstep(60.0, 260.0, length(vV)) * (1.0 - smoothstep(900.0, 1500.0, length(vV))) * vOn; gl_FragColor = vec4(uC * a * uP * uK, a); ${OUT} }` });
  const card = new THREE.PlaneGeometry(1, 1);
  // cards: [x, y, z, width, height] for each instance. The caller owns the mesh; clearFloorAndWalls frees it
  function cards(list, mat) {
    const g = card.clone(), m = new THREE.InstancedMesh(g, mat, list.length), ph = new Float32Array(list.length), M = new THREE.Matrix4();
    list.forEach((c, i) => { M.makeScale(c[3], c[4], 1).setPosition(c[0], c[1], c[2]); m.setMatrixAt(i, M); ph[i] = (c[0] * 0.37 + c[2] * 0.71) % 6.283; });
    g.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1)); m.frustumCulled = false; m.renderOrder = 5; return m;
  }
  function shafts(list, colour) { // [x, z, radius, height]
    const m = new THREE.InstancedMesh(shaftGeo.clone(), shaftMat(colour), list.length), M = new THREE.Matrix4();
    list.forEach((c, i) => { M.makeScale(c[2], c[3], c[2]).setPosition(c[0], 0, c[1]); m.setMatrixAt(i, M); }); m.geometry.setAttribute('aOn', new THREE.InstancedBufferAttribute(new Float32Array(list.length).fill(1), 1)); m.frustumCulled = false; m.renderOrder = 6; return m;
  }

  // Dust: a box of points that wraps round the hunter, so it is everywhere and never made again. It catches the light of the torches that have one
  let dust = null;
  function makeDust(scene) {
    const n = LOOK3D.all.dustCount, r = Stone3D.rng(99), p = new Float32Array(n * 3), k = new Float32Array(n); for (let i = 0; i < n; i++) { p[i * 3] = r(); p[i * 3 + 1] = r(); p[i * 3 + 2] = r(); k[i] = r(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 1));
    const L = LOOK3D.all.lights;
    dust = new THREE.Points(g, new THREE.ShaderMaterial({ ...noFog, uniforms: { uT: T, uAt: { value: new THREE.Vector3() }, uS: { value: 800 }, uP: { value: LOOK3D.all.dust }, uL: { value: Array.from({ length: L }, () => new THREE.Vector4()) }, uC: { value: new THREE.Color() }, uA: { value: new THREE.Color() } }, vertexShader: `
      attribute float aK; uniform float uT, uS; uniform vec3 uAt; uniform vec4 uL[${L}]; varying float vB, vA;
      void main() { vec3 B = vec3(900.0, 190.0, 900.0), d = vec3(sin(aK * 40.0) * 9.0, 5.0 + 5.0 * aK, cos(aK * 31.0) * 9.0) * uT + vec3(sin(uT * 0.7 + aK * 20.0), 0, cos(uT * 0.6 + aK * 33.0)) * 9.0;
        vec3 w = mod(position * B + d - uAt, B) - B * 0.5; w += uAt; w.y = mod(position.y * B.y + d.y, B.y);
        vB = 0.0; for (int i = 0; i < ${L}; i++) { float q = max(0.0, 1.0 - distance(w, uL[i].xyz) / 260.0); vB += q * q * uL[i].w; }
        vec4 v = viewMatrix * vec4(w, 1.0); vA = smoothstep(70.0, 160.0, -v.z) * smoothstep(0.0, 14.0, w.y) * (1.0 - smoothstep(150.0, 190.0, w.y));
        gl_PointSize = clamp((1.2 + 2.2 * aK * aK) * uS / -v.z, 1.0, 7.0); gl_Position = projectionMatrix * v; }`, fragmentShader: `
      uniform vec3 uC, uA; uniform float uP; varying float vB, vA; void main() { float a = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0); gl_FragColor = vec4((uC * vB + uA * 0.16) * a * vA * uP, 1.0); ${OUT} }` }));
    dust.frustumCulled = false; dust.renderOrder = 7; dust.visible = false; scene.add(dust);
  }

  // Above and behind the walls: fog in the gate's colour, darkest at the top, and nothing else
  let sky = null;
  function makeSky(scene) {
    sky = new THREE.Mesh(new THREE.CylinderGeometry(3000, 3000, 5200, 40, 1, true), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { uLow: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uFog: { value: new THREE.Color() } }, vertexShader: `
      varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: `
      uniform vec3 uLow, uTop, uFog; varying vec3 vP;
      void main() { float y = clamp(vP.y / 2600.0, -1.0, 1.0);
        vec3 c = mix(uLow, uTop, smoothstep(0.0, 0.6, y)); c = mix(uFog, c, smoothstep(-0.12, 0.04, y));
        gl_FragColor = vec4(c, 1.0); ${OUT} }` }));
    sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  }
  // A shut door is a curtain of light: strongest at the floor and in the middle, gone before it meets a jamb, thinning upwards, with slow bands rising through it. An open way is the same curtain, low and calm
  const gateMat = (colour, power, thick = 1) => new THREE.ShaderMaterial({ ...noFog, blending: THREE.NormalBlending, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { uT: T, uC: { value: new THREE.Color(colour) }, uP: { value: power }, uA: { value: thick } }, vertexShader: `
    varying float vY, vX; varying vec3 vW; void main() { vY = position.y + 0.5; vX = uv.x * 2.0 - 1.0; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: `
    uniform float uT, uP, uA; uniform vec3 uC; varying float vY, vX; varying vec3 vW;
    void main() { float s = vW.x + vW.z, band = 0.5 + 0.5 * sin(vW.y * 0.42 - uT * 3.0), wisp = 0.5 + 0.5 * sin(s * 0.09 + sin(vW.y * 0.06 + uT * 0.8) * 2.0 + uT * 0.6);
      float side = 1.0 - smoothstep(0.35, 0.96, abs(vX)); float a = pow(1.0 - vY, 1.5) * (0.5 + 0.14 * band + 0.26 * wisp) * side; gl_FragColor = vec4(uC * uP * (0.7 + 0.5 * (1.0 - vY)), clamp(a * smoothstep(0.0, 0.09, vY), 0.0, 0.8) * uA); ${OUT} }` });
  // What metal and wet cloth mirror: a small picture of a dark hall, a band of torches at eye height and a pale opening above. One a gate, kept; three.js blurs it for each roughness
  const halls = {};
  function hall(look, id) {
    if (halls[id]) return halls[id];
    const w = 256, h = 128, d = new Uint8Array(w * h * 4), c = new THREE.Color(), sh = new THREE.Color(look.shaft), to = new THREE.Color(look.torch), fo = new THREE.Color(look.ambient);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = y / h * 2 - 1, u = x / w * 6.28318, lamp = Math.pow(Math.max(0, Math.cos(u * 3 + 0.4)), 14) * Math.exp(-Math.pow((v - 0.1) / 0.16, 2)), up = Math.max(0, (v - 0.55) / 0.45), i = (y * w + x) * 4;
      c.copy(fo).multiplyScalar(v < 0 ? 0.03 : 0.1); c.r += to.r * lamp + sh.r * up * up * 0.8; c.g += to.g * lamp + sh.g * up * up * 0.8; c.b += to.b * lamp + sh.b * up * up * 0.8;
      c.convertLinearToSRGB(); d[i] = Math.min(255, c.r * 255); d[i + 1] = Math.min(255, c.g * 255); d[i + 2] = Math.min(255, c.b * 255); d[i + 3] = 255;
    }
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.mapping = THREE.EquirectangularReflectionMapping; t.encoding = THREE.sRGBEncoding; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return (halls[id] = t);
  }
  const freeHalls = () => { for (const id in halls) { halls[id].dispose(); delete halls[id]; } };
  return { T, hall, freeHalls, gateMat, flameMat, haloMat, cards, shafts, makeDust, makeSky, get dust() { return dust; }, get sky() { return sky; } };
})();
