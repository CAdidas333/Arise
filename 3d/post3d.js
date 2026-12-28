'use strict';

// post3d.js — the glow. On HIGH the room is drawn into an off-screen picture that can hold light brighter than white; what is brighter than LOOK3D.all.bloomAt is
// blurred at a quarter and an eighth of the size and added back, then the whole picture gets its film curve and the gate's colour grade. Round and soft: no streaks.
// Anything missing or failing puts the page on LOW for the visit (Gfx.broken) and the frame is drawn the plain way.
const Post3D = (function () {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), stage = new THREE.Scene(); quad.frustumCulled = false; stage.add(quad);
  const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
  let R = null, w0 = 0, h0 = 0, M = null, checked = false, seen = 0;

  function materials() {
    const A = LOOK3D.all;
    return {
      bright: pass({ tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uAt: { value: new THREE.Vector2(A.bloomAt, A.bloomKnee) } }, `
        varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx, uAt;
        vec3 one(vec2 o) { vec3 c = min(texture2D(tMap, vUv + o * uPx).rgb, vec3(24.0)); float m = max(c.r, max(c.g, c.b)), k = smoothstep(uAt.x, uAt.x + uAt.y, m) * (m - uAt.x) / max(m, 0.001); return c * max(k, 0.0) / (1.0 + 0.12 * m); } // the last part keeps one hot pixel from flashing
        void main() { gl_FragColor = vec4((one(vec2(-1, -1)) + one(vec2(1, -1)) + one(vec2(-1, 1)) + one(vec2(1, 1))) * 0.25, 1.0); }`),
      copy: pass({ tMap: { value: null } }, 'varying vec2 vUv; uniform sampler2D tMap; void main() { gl_FragColor = texture2D(tMap, vUv); }'),
      blur: pass({ tMap: { value: null }, uWay: { value: new THREE.Vector2() } }, `
        varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uWay;
        void main() { vec3 c = texture2D(tMap, vUv).rgb * 0.1964826; vec2 a = uWay * 1.4117647, b = uWay * 3.2941176, d = uWay * 5.1764706;
          c += (texture2D(tMap, vUv + a).rgb + texture2D(tMap, vUv - a).rgb) * 0.2969069; c += (texture2D(tMap, vUv + b).rgb + texture2D(tMap, vUv - b).rgb) * 0.0944704; c += (texture2D(tMap, vUv + d).rgb + texture2D(tMap, vUv - d).rgb) * 0.0103814; gl_FragColor = vec4(c, 1.0); }`),
      last: pass({ tMap: { value: null }, tA: { value: null }, tB: { value: null }, uBloom: { value: 1 }, uExp: { value: 1 }, uSat: { value: 1 }, uCon: { value: 1 }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) } }, `
        varying vec2 vUv; uniform sampler2D tMap, tA, tB; uniform float uBloom, uExp, uSat, uCon; uniform vec3 uLift, uGain;
        vec3 fit(vec3 v) { return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081); }
        vec3 film(vec3 c) { // the same curve as THREE.ACESFilmicToneMapping, so LOW and HIGH agree
          c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * (c * uExp / 0.6);
          return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * fit(c), 0.0, 1.0); }
        void main() { vec3 c = texture2D(tMap, vUv).rgb + (texture2D(tA, vUv).rgb * 0.55 + texture2D(tB, vUv).rgb * 0.75) * uBloom;
          c = film(c); c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, step(0.0031308, c)); // to screen colour
          float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, uSat); c = (c - 0.35) * uCon + 0.35; c = c * uGain + uLift * (1.0 - l);
          c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; // a hair of grain, so dark fades show no steps
          gl_FragColor = vec4(c, 1.0); }`),
    };
  }
  function able() { const c = renderer.capabilities, e = renderer.extensions; return !!(c.isWebGL2 && (e.has('EXT_color_buffer_float') || e.has('EXT_color_buffer_half_float')) && c.maxTextureSize >= 4096); }
  function free() { if (R) for (const k in R) R[k].dispose(); R = null; w0 = h0 = 0; checked = false; seen = 0; } // new pictures are checked again
  function size(w, h) {
    if (R && w === w0 && h === h0) return;
    free(); w0 = w; h0 = h;
    const rt = (a, b, o) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), Object.assign({ type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }, o));
    R = { main: rt(w, h, { depthBuffer: true, samples: 4 }), a: rt(w / 4, h / 4), b: rt(w / 4, h / 4), c: rt(w / 8, h / 8), d: rt(w / 8, h / 8) };
  }
  function run(mat, from, to) { mat.uniforms.tMap.value = from.texture; quad.material = mat; renderer.setRenderTarget(to); renderer.render(stage, cam); }
  function blur(from, tmp, k) { const u = M.blur.uniforms.uWay.value; u.set(k / from.width, 0); run(M.blur, from, tmp); u.set(0, k / from.height); run(M.blur, tmp, from); }

  // Draws the frame. calm: 0 to 1, less glow when the player asked for softer flashes. False: it failed, and the caller draws the plain way
  function render(scene, camera, look, calm, w, h) {
    try {
      if (!M) M = materials();
      const fit = Math.min(1, Math.sqrt(LOOK3D.all.pixels / (w * h))); w = Math.round(w * fit); h = Math.round(h * fit);
      size(w, h);
      renderer.setRenderTarget(R.main);
      if (!checked) { const gl = renderer.getContext(); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('no half-float picture'); }
      renderer.render(scene, camera);
      Post3D.calls = renderer.info.render.calls; Post3D.triangles = renderer.info.render.triangles; // the main pass (and its shadow pass), for the numbers table
      M.bright.uniforms.uPx.value.set(1 / w, 1 / h); run(M.bright, R.main, R.a); blur(R.a, R.b, 1.15); run(M.copy, R.a, R.c); blur(R.c, R.d, 1.6);
      const u = M.last.uniforms, g = look.grade; u.tA.value = R.a.texture; u.tB.value = R.c.texture; u.uBloom.value = look.bloom * calm; u.uExp.value = look.exposure; u.uSat.value = g.sat; u.uCon.value = g.contrast; u.uLift.value.set(...g.lift); u.uGain.value.set(...g.gain);
      run(M.last, R.main, null);
      checked = true; const n = (renderer.info.programs || []).length; // looked again when shaders were made since: the hub warm-up makes only some
      if (n !== seen) { seen = n; if ((renderer.info.programs || []).some(p => p.diagnostics && p.diagnostics.runnable === false)) throw new Error('a shader did not compile'); }
      return true;
    } catch (e) { try { renderer.setRenderTarget(null); free(); } catch (e2) {} return false; }
  }
  return { able, render, free, calls: 0, triangles: 0 };
})();
