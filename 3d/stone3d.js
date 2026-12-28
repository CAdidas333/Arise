'use strict';

// stone3d.js — the stone of the 3D page: wall textures worked out in code at load (colour, normal, roughness; a different stone for each gate), depth maps for the
// painted floors, and the material that lays them on in world units. Nothing here runs during play except on entering a gate. It has its own seeded generator.
// Art rule: joints, chips, veins and cracks only. No signs, no crossing marks, no figures.

const STONE_TILE = 256; // one wall texture covers this many world units each way

const Stone3D = (function () {
  const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const cache = {}, noises = {}, whole = g => { let r; do r = g.next(); while (!r.done); return r.value; };

  // Smooth noise that repeats at the edges, 0 to 1, as one n by n field. base: how many lumps across
  // The slow makers below are generators: they stop often, so warm3D can make a gate's stone a little at a time while the hub is on screen
  function* noise(n, base, octaves, seed) {
    const key = n + '|' + base + '|' + octaves + '|' + seed;
    if (noises[key]) return noises[key];
    const out = new Float32Array(n * n), r = rng(seed); let amp = 1, sum = 0;
    for (let o = 0, p = base; o < octaves && p <= n; o++, p *= 2, amp *= 0.5) {
      const g = new Float32Array(p * p); for (let i = 0; i < g.length; i++) g[i] = r();
      const i0 = new Int32Array(n), i1 = new Int32Array(n), f = new Float32Array(n);
      for (let x = 0; x < n; x++) { const u = x * p / n, a = Math.floor(u), t = u - a; i0[x] = a % p; i1[x] = (a + 1) % p; f[x] = t * t * (3 - 2 * t); }
      for (let y = 0; y < n; y++) {
        const a = i0[y] * p, b = i1[y] * p, fy = f[y];
        for (let x = 0; x < n; x++) { const c = i0[x], d = i1[x], fx = f[x], t = g[a + c] + (g[a + d] - g[a + c]) * fx, q = g[b + c] + (g[b + d] - g[b + c]) * fx; out[y * n + x] += amp * (t + (q - t) * fy); }
      }
      sum += amp; yield;
    }
    for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(1, (out[i] / sum - 0.5) * 1.6 + 0.5));
    return (noises[key] = out);
  }

  // Which stone each pixel belongs to and how far (in world units) it is from that stone's edge. Two ways to lay it: cut courses, or rough rock
  function courses(n, rows, widths, r) { // rows: heights of the courses, summing to STONE_TILE; widths: [least, most] of a block
    const px = n / STONE_TILE, id = new Int32Array(n * n), dist = new Float32Array(n * n), meta = []; let y0 = 0;
    for (let c = 0; c < rows.length; c++) {
      const y1 = y0 + rows[c], cuts = []; let x = r() * widths[1];
      const first = x; while (x < first + STONE_TILE - widths[0] * 0.8) { cuts.push(x); x += widths[0] + r() * (widths[1] - widths[0]); }
      const base = meta.length; cuts.forEach(() => meta.push({ tone: r(), h: r(), row: c, tall: rows[c] }));
      for (let i = Math.round(y0 * px); i < Math.min(n, Math.round(y1 * px)); i++) {
        const wy = (i + 0.5) / px, dy = Math.min(wy - y0, y1 - wy);
        for (let j = 0; j < n; j++) {
          let wx = (j + 0.5) / px; if (wx < cuts[0]) wx += STONE_TILE;
          let k = cuts.length - 1; while (k > 0 && wx < cuts[k]) k--;
          const right = k + 1 < cuts.length ? cuts[k + 1] : cuts[0] + STONE_TILE;
          id[i * n + j] = base + k; dist[i * n + j] = Math.min(dy, wx - cuts[k], right - wx);
        }
      }
      y0 = y1;
    }
    return { id, dist, meta };
  }
  function* rocks(n, cols, rows, r) { // cells round jittered points
    const px = n / STONE_TILE, id = new Int32Array(n * n), dist = new Float32Array(n * n), meta = [], P = [], cw = STONE_TILE / cols, ch = STONE_TILE / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { P.push((i + 0.5 + (r() - 0.5) * 0.85 + (j % 2) * 0.5) * cw, (j + 0.5 + (r() - 0.5) * 0.7) * ch); meta.push({ tone: r(), h: r(), row: j, tall: ch }); }
    for (let y = 0; y < n; y++) { if (y % 32 === 31) yield; for (let x = 0; x < n; x++) {
      const wx = (x + 0.5) / px, wy = (y + 0.5) / px, cj = Math.floor(wy / ch), ci = Math.floor(wx / cw); let a = 1e9, b = 1e9, who = 0;
      for (let v = -1; v <= 1; v++) for (let u = -2; u <= 1; u++) {
        const jj = cj + v, ii = ci + u, k = ((jj + rows) % rows) * cols + ((ii + cols * 2) % cols);
        const qx = P[k * 2] + Math.floor(ii / cols) * STONE_TILE, qy = P[k * 2 + 1] + Math.floor(jj / rows) * STONE_TILE, sx = (wx - qx) / cw * 40, sy = (wy - qy) / ch * 40, d = Math.sqrt(sx * sx + sy * sy);
        if (d < a) { b = a; a = d; who = k; } else if (d < b) b = d;
      }
      id[y * n + x] = who; dist[y * n + x] = (b - a) * 0.5 * Math.min(cw, ch) / 40;
    } }
    return { id, dist, meta };
  }

  // Burning cracks for one wall texture: a few thin lines that climb, bend and branch, each fading out at both ends. 0 to 1 a pixel
  function burning(n, r) {
    const u = n / STONE_TILE, out = new Float32Array(n * n);
    const run = (x, y, a, len, wide, from, depth) => { // from: 0 a line that fades in as well, 1 a branch that starts as strong as what it leaves
      let turn = 0;
      for (let s = 0; s < len; s += 0.8) {
        const t = s / len, k = Math.sqrt(Math.min(1, (1 - t) * 2.2)) * (from ? 1 : Math.sqrt(Math.min(1, t * 3))), w = Math.max(0.3, wide * k), R = Math.ceil((w + 0.8) * u), cx = x * u, cy = y * u;
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
          const px = Math.floor(cx) + i, py = Math.floor(cy) + j, d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) / u, v = k * (1 - ss(w * 0.3, w + 0.5, d)), o = ((py % n + n) % n) * n + (px % n + n) % n; if (v > out[o]) out[o] = v;
        }
        if (r() < 0.16) turn = (r() - 0.5) * 1.7; // it bends at stones, not in curves
        x += Math.cos(a + turn) * 0.8; y += Math.sin(a + turn) * 0.8;
        if (depth < 2 && t > 0.15 && t < 0.7 && r() < 0.014) run(x, y, a + (r() < 0.5 ? -1 : 1) * (0.35 + r() * 0.75), len * (0.2 + 0.45 * r()), wide * k * 0.6, 1, depth + 1);
      }
    };
    for (let i = 0; i < 2; i++) run((i + 0.2 + 0.6 * r()) * STONE_TILE / 2, 6 + r() * 25, Math.PI / 2 + (i ? -1 : 1) * (0.25 + r() * 0.35), 130 + r() * 50, 1.15, 0, 0);
    return out;
  }

  // The gold course of a_gate (the one 10 tall) lies at the foot of the wall, where the plinth is: at torch height it ran behind every column and read as a cross
  // The six stones. pale and deep: the two ends of the colour, 0 to 255. joint: colour between stones. bevel and gap in world units. chip: how ragged the edges are. bump: grain on the face
  const KINDS = {
    e_gate: { lay: (n, r) => rocks(n, 4, 5, r), pale: [134, 132, 126], deep: [72, 72, 70], joint: [20, 21, 19], gap: 1.0, bevel: 9, chip: 5, bump: 0.55, moss: [66, 86, 40], rough: 0.95 },
    d_gate: { lay: (n, r) => courses(n, [16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16], [30, 42], r), pale: [150, 104, 74], deep: [82, 50, 38], joint: [34, 28, 26], gap: 1.1, bevel: 2.2, chip: 2.4, bump: 0.4, soot: 0.5, rough: 0.92 },
    c_gate: { lay: (n, r) => courses(n, [32, 26, 38, 32, 26, 38, 32, 32], [44, 84], r), pale: [212, 201, 176], deep: [134, 125, 108], joint: [36, 32, 32], gap: 0.9, bevel: 3.6, chip: 3.2, bump: 0.34, crack: 0.55, rough: 0.85 },
    b_gate: { lay: (n, r) => rocks(n, 8, 3, r), pale: [84, 74, 76], deep: [38, 33, 37], joint: [12, 8, 9], gap: 0.9, bevel: 5, chip: 2.6, bump: 0.5, lava: [255, 60, 10], rough: 0.8 },
    a_gate: { lay: (n, r) => courses(n, [10, 44, 44, 30, 44, 54, 30], [58, 96], r), pale: [138, 108, 78], deep: [76, 56, 42], joint: [20, 14, 10], gap: 0.8, bevel: 3.4, chip: 1.8, bump: 0.3, gold: [236, 172, 58], rough: 0.72 },
    s_gate: { lay: (n, r) => courses(n, [64, 64, 64, 64], [84, 128], r), pale: [234, 235, 236], deep: [188, 192, 199], joint: [52, 62, 78], gap: 0.6, bevel: 2.4, chip: 0.8, bump: 0.08, vein: [112, 122, 140], rough: 0.4 },
  };

  // The normal map of a height field; it repeats at the edges. up: strength. Writes a DataTexture's bytes
  function normals(h, w, ht, up) {
    const d = new Uint8Array(w * ht * 4);
    for (let y = 0; y < ht; y++) {
      const ya = ((y + ht - 1) % ht) * w, yb = ((y + 1) % ht) * w, yo = y * w;
      for (let x = 0; x < w; x++) {
        const xa = (x + w - 1) % w, xb = (x + 1) % w, nx = (h[yo + xa] - h[yo + xb]) * up, ny = (h[ya + x] - h[yb + x]) * up, l = 1 / Math.sqrt(nx * nx + ny * ny + 1), i = (yo + x) * 4;
        d[i] = (nx * l * 0.5 + 0.5) * 255; d[i + 1] = (ny * l * 0.5 + 0.5) * 255; d[i + 2] = (l * 0.5 + 0.5) * 255; d[i + 3] = 255;
      }
    }
    return d;
  }
  function texture(data, w, h, colour) {
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); if (colour) t.encoding = THREE.sRGBEncoding;
    t.needsUpdate = true; return t;
  }

  // What HIGH has used lately, the newest first: gates and floor pictures each on their own list. trim() frees the rest. It runs after a picture is drawn, when nothing on screen uses them any more
  const used = { wall: [], floor: [] };
  const recent = (id, list = 'wall') => { const l = used[list], i = l.indexOf(id); if (i >= 0) l.splice(i, 1); l.unshift(id); };
  function trim(high) { // HIGH keeps the walls and floors of two gates. LOW keeps none of HIGH's
    const keep = high ? 2 : 0, free = t => { for (const k in t) if (t[k]) t[k].dispose(); };
    for (const id of used.wall.splice(keep)) if (cache[id + '+']) { free(cache[id + '+']); delete cache[id + '+']; }
    for (const url of used.floor.splice(keep)) if (floors[url]) { free(floors[url]); delete floors[url]; }
    if (!high) for (const k in noises) delete noises[k];
  }

  // The textures of one gate's walls, kept while they are in use (trim). fine: HIGH, twice the detail and the two depth maps
  const jobs = {};
  function walls(id, fine) { while (!some(id, fine)); return cache[(KINDS[id] ? id : 'a_gate') + (fine ? '+' : '-')]; }
  // One small piece of that work. True when it is all there
  function some(id, fine) {
    if (!KINDS[id]) id = 'a_gate';
    const key = id + (fine ? '+' : '-'); if (fine) recent(id);
    if (cache[key]) return true;
    if (!(jobs[key] || (jobs[key] = make(id, fine, key))).next().done) return false;
    delete jobs[key]; return true;
  }
  function* make(id, fine, key) {
    const K = KINDS[id], n = fine ? LOOK3D.all.stone : LOOK3D.all.stone / 2, r = rng(id.charCodeAt(0) * 977 + 5), laid = K.lay(n, r), L = laid.next ? yield* laid : laid, u = n / STONE_TILE;
    const big = yield* noise(n, 4, 5, 11), mid = yield* noise(n, 16, 5, 23), grain = yield* noise(n, 64, 4, 37), wob = yield* noise(n, 8, 5, 51), slow = K.vein || K.crack ? yield* noise(n, 4, 2, 61) : null, fire = K.lava ? burning(n, r) : null;
    const col = new Uint8Array(n * n * 4), h = new Float32Array(n * n), rough = fine ? new Uint8Array(n * n * 4) : null;
    for (let i = 0; i < n * n; i++) {
      if (i % (n * 32) === 0) yield;
      const m = L.meta[L.id[i]], ragged = (mid[i] - 0.35) * K.chip, d = L.dist[i] - K.gap - Math.max(0, ragged);
      const face = ss(0, K.bevel, d), inn = ss(-0.6, 0.6, d);           // face: 0 at the edge, 1 on the flat. inn: 0 in the joint
      let g = (mid[i] - 0.5) * K.bump * 2 + (grain[i] - 0.5) * K.bump * 1.2, tone = 0.5 + (m.tone - 0.5) * 0.75 + (big[i] - 0.5) * 0.7 + g * 0.5, sh = K.rough + (grain[i] - 0.5) * 0.2;
      let high = inn * 1.2 + Math.sqrt(face) * K.bevel * 0.55 + g * 1.7 + (m.h - 0.5) * 1.6 * inn;
      tone = Math.max(0, Math.min(1, tone));
      let R = K.deep[0] + (K.pale[0] - K.deep[0]) * tone, G = K.deep[1] + (K.pale[1] - K.deep[1]) * tone, B = K.deep[2] + (K.pale[2] - K.deep[2]) * tone;
      const edge = ss(0.15, 0.5, face) * (1 - ss(0.5, 1, face)), lit = 0.62 + 0.38 * face + edge * 0.16; R *= lit; G *= lit; B *= lit; // worn edges are paler, the foot of the bevel darker
      if (K.crack) { const c = Math.abs(Math.sin(Math.PI * (((i % n) - Math.floor(i / n) * 2) / n + slow[i] * 1.4 + wob[i] * 0.45 + m.tone * 5))), k = (1 - ss(0.008, 0.035, c)) * ss(0.5, 0.62, big[i]) * K.crack * inn; // long slanting cracks, in patches
        R *= 1 - k; G *= 1 - k; B *= 1 - k; high -= k * 2.2; }
      if (K.vein) { const c = Math.abs(Math.sin(Math.PI * (((i % n) * 2 + Math.floor(i / n)) / n + slow[i] * 1.6 + mid[i] * 0.16 + m.tone * 3))), k = (1 - ss(0, 0.05 + 0.3 * mid[i] * big[i], c)) * (0.15 + 0.6 * big[i]) * inn; // soft slanting veins, each block cut from another part of the rock
        R += (K.vein[0] - R) * k; G += (K.vein[1] - G) * k; B += (K.vein[2] - B) * k; }
      if (K.soot) { const k = ss(0.55, 0.85, big[i]) * K.soot; R *= 1 - k; G *= 1 - k; B *= 1 - k * 0.9; }
      if (K.gold && m.tall === 10) { const k = inn * (0.75 + 0.25 * grain[i]); R += (K.gold[0] * k - R) * inn; G += (K.gold[1] * k - G) * inn; B += (K.gold[2] * k - B) * inn; sh = 0.3; high += 2.4 * inn; }
      R += (K.joint[0] - R) * (1 - inn); G += (K.joint[1] - G) * (1 - inn); B += (K.joint[2] - B) * (1 - inn);
      if (K.moss) { const k = 0.85 * ss(0.58, 0.8, big[i] * 0.7 + mid[i] * 0.4 + (1 - face) * 0.12); const q = 0.55 + 0.7 * grain[i]; R += (K.moss[0] * q - R) * k; G += (K.moss[1] * q - G) * k; B += (K.moss[2] * q - B) * k; high += k * (1.2 + grain[i] * 2.2); sh = sh + (1 - sh) * k; }
      if (K.lava) { const k = fire[i]; high -= k * 1.5; R += (K.lava[0] - R) * k; G += (K.lava[1] - G) * k; B += (K.lava[2] - B) * k; }
      const o = i * 4; col[o] = Math.min(255, R); col[o + 1] = Math.min(255, G); col[o + 2] = Math.min(255, B); col[o + 3] = 255; h[i] = high;
      if (rough) { rough[o] = 255; rough[o + 1] = Math.max(20, Math.min(255, (sh + (1 - inn) * 0.3) * 255)); rough[o + 2] = 0; rough[o + 3] = 255; }
    }
    yield; const bumps = fine ? normals(h, n, n, u * 0.32) : null; yield;
    return (cache[key] = { map: texture(col, n, n, true), normalMap: fine ? texture(bumps, n, n) : null, roughnessMap: fine ? texture(rough, n, n) : null });
  }

  // The painted floor's own depth: dark joints lie low, and patches worn smooth or wet shine. Made from its picture and kept while in use (trim); null when the picture cannot be read (a page opened from disk)
  const floors = {};
  function floor(url, img) {
    recent(url, 'floor');
    if (floors[url] !== undefined) return floors[url];
    try {
      const c = document.createElement('canvas'), w = c.width = img.width, ht = c.height = img.height, g = c.getContext('2d', { willReadFrequently: true });
      g.translate(0, ht); g.scale(1, -1); g.drawImage(img, 0, 0); // a picture's first row is its top, a DataTexture's its bottom
      const p = g.getImageData(0, 0, w, ht).data, raw = new Float32Array(w * ht), h = new Float32Array(w * ht), ro = new Uint8Array(w * ht * 4); let mean = 0;
      for (let i = 0; i < raw.length; i++) { raw[i] = Math.sqrt((p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11) / 255); mean += raw[i]; }
      mean /= raw.length;
      const blur = (src, k) => { // a repeating box blur, across then down
        const a = new Float32Array(src.length), b = new Float32Array(src.length), s = 1 / (2 * k + 1);
        for (let y = 0; y < ht; y++) { let t = 0; for (let q = -k; q <= k; q++) t += src[y * w + (q + w) % w]; for (let x = 0; x < w; x++) { a[y * w + x] = t * s; t += src[y * w + (x + k + 1) % w] - src[y * w + (x - k + w) % w]; } }
        for (let x = 0; x < w; x++) { let t = 0; for (let q = -k; q <= k; q++) t += a[((q + ht) % ht) * w + x]; for (let y = 0; y < ht; y++) { b[y * w + x] = t * s; t += a[((y + k + 1) % ht) * w + x] - a[((y - k + ht) % ht) * w + x]; } }
        return b;
      };
      const soft = blur(raw, 2), wide = blur(blur(raw, 14), 14), wet = whole(noise(512, 4, 3, 71));
      for (let i = 0; i < raw.length; i++) {
        const local = soft[i] - wide[i]; // under the stones round it: a joint
        h[i] = Math.max(-0.16, Math.min(0.05, local)) * 34 + (raw[i] - soft[i]) * 4;
        const x = i % w, y = (i / w) | 0, damp = ss(0.42, 0.95, wet[((y * 512 / ht) | 0) * 512 + ((x * 512 / w) | 0)]) * ss(-0.12, 0.06, local);
        ro[i * 4] = 255; ro[i * 4 + 1] = Math.max(0, Math.min(1, 0.92 - 0.5 * damp - (raw[i] - mean) * 0.25)) * 255; ro[i * 4 + 3] = 255;
      }
      floors[url] = { normalMap: texture(normals(h, w, ht, 0.55), w, ht), roughnessMap: texture(ro, w, ht) };
    } catch (e) { floors[url] = null; }
    return floors[url];
  }

  // ---- The material ----
  // Shared by every stone surface, so a gate's colours change by writing here and never by touching a material
  const U = { uTorch: { value: new THREE.Color(0) }, uShaft: { value: new THREE.Color(0) }, uHot: { value: 0 }, uWallH: { value: 70 }, uShine: { value: LOOK3D.all.shine } };
  // box: lay the texture by world position, one flat side at a time, so no wall stretches however long or tall it is. Without it the mesh's own uvs are used (the floor).
  // aGlow (x torch, y roof light) is worked out per corner when a room is built: it costs nothing to draw, and it reaches the torches that have no real light.
  function patch(mat, box) {
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aGlow; varying vec2 vGlow; varying vec3 vStone; varying float vUp, vFire;')
        .replace('#include <uv_vertex>', `
          vec4 wst = vec4(position, 1.0); vec3 wsn = normal;
          #ifdef USE_INSTANCING
            wst = instanceMatrix * wst; wsn = mat3(instanceMatrix) * wsn;
          #endif
          wst = modelMatrix * wst; vStone = wst.xyz; vGlow = aGlow; vUp = normal.y; vFire = 1.0;
          #ifdef USE_INSTANCING
            vFire = 0.0; // no fire in columns and rubble
          #endif
          #ifdef USE_UV
            ${box ? `vec3 wa = abs(wsn); vUv = (wa.y > wa.x && wa.y > wa.z ? wst.xz : wa.x > wa.z ? vec2(wst.z + 71.0, wst.y) : wst.xy) / ${STONE_TILE}.0;
            #ifdef USE_INSTANCING
              vUv = vUv * 1.7 + vec2(0.37, 0.0); // a column is cut from smaller blocks than the wall behind it, or it would vanish into it. No shift upwards: the wall's foot course (gold in a_gate) stays at the column's foot and comes round again only in its head, never across the shaft
            #endif` : 'vUv = (uvTransform * vec3(uv, 1)).xy;'}
          #endif`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec2 vGlow; varying vec3 vStone; varying float vUp, vFire; uniform vec3 uTorch, uShaft; uniform float uHot, uWallH, uShine;
          float sHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
          float sNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float hotR = uHot > 0.0 ? diffuseColor.r - 2.2 * max(diffuseColor.g, diffuseColor.b) : 0.0, hotK = smoothstep(0.03, 0.4, hotR); // embers: deep red, a thin hotter core. They stay darker than any warning on the floor
          vec3 hotC = (vec3(0.30, 0.022, 0.004) * hotK + vec3(0.34, 0.075, 0.008) * smoothstep(0.45, 1.1, hotR)) * uHot; diffuseColor.rgb *= 1.0 - 0.85 * hotK;
          float big = sNoise(${box ? 'vec2(vStone.x + vStone.z, vStone.y * 1.4) / 150.0' : 'vStone.xz / 170.0'}); ${box ? 'hotC *= vFire * 1.3 * smoothstep(0.42, 0.85, sNoise(vec2((vStone.x - vStone.z) / 230.0, 0.0) + 7.3)) * smoothstep(8.0, 34.0, vStone.y) * (1.0 - smoothstep(0.6, 0.92, vStone.y / uWallH));' : ''} diffuseColor.rgb *= 0.72 + 0.56 * big; // broad stains, so the repeat does not show
          ${box ? 'diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(0.2, 0.6, vUp) * step(vStone.y, 60.0); diffuseColor.rgb *= mix(0.3, 1.0, smoothstep(-6.0, 34.0, vStone.y)) * mix(1.0, 0.55, smoothstep(0.45, 1.0, vStone.y / max(uWallH, 71.0)) * step(80.0, uWallH));' : ''}`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += hotC * (0.6 + 0.6 * big);')
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n irradiance += (uTorch * vGlow.x + uShaft * vGlow.y) * 3.14159;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          ${box ? '' : 'reflectedLight.directSpecular *= 1.0 / (1.0 + max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b)) / uShine);'} // a wet stone shines, it never burns out to a white blotch`);
    };
    mat.customProgramCacheKey = () => 'stone' + (box ? 'B' : 'F');
    return mat;
  }
  // One stone material for a gate's walls, columns and copings. A wall needs its own, because walls fade one by one
  // plain: the colour picture alone, enough for small stones
  function material(id, look, high, see, plain) {
    const t = walls(id, high), o = { map: t.map, color: new THREE.Color(look.stone).multiplyScalar(look.stoneGain), dithering: !high };
    if (see) { o.transparent = true; o.opacity = 0.95; }
    if (!high || plain) return patch(new THREE.MeshLambertMaterial(o), true);
    return patch(new THREE.MeshStandardMaterial(Object.assign(o, { normalMap: t.normalMap, normalScale: new THREE.Vector2(look.relief[0], look.relief[0]), roughnessMap: t.roughnessMap, roughness: look.rough[0] })), true);
  }

  // ---- Shapes ----
  // Joins boxes, or boxes that taper upwards, into one shape. list: [x, y, z, w, h, d, taper x, taper z] with y the foot; taper is how much narrower the top is
  function blocks(list, nx, ny, nz) {
    const pos = [], nor = [];
    for (const [x, y, z, w, h, d, tx, tz, sub] of list) {
      const g = (sub ? new THREE.BoxGeometry(w, h, d, nx || 1, ny || 1, nz || 1) : new THREE.BoxGeometry(w, h, d)), p = g.attributes.position;
      if (tx || tz) for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * (tx || 0)); p.setZ(i, p.getZ(i) - Math.sign(p.getZ(i)) * (tz || 0)); }
      const q = g.toNonIndexed(); if (tx || tz) q.computeVertexNormals();
      const a = q.attributes.position.array, b = q.attributes.normal.array;
      for (let i = 0; i < a.length; i += 3) { pos.push(a[i] + x, a[i + 1] + y + h / 2, a[i + 2] + z); nor.push(b[i], b[i + 1], b[i + 2]); }
      g.dispose(); q.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return out;
  }
  return { walls, some, floor, trim, patch, material, blocks, rng, U, KINDS };
})();
