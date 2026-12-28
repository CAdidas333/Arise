'use strict';

// stone3d.js — the stone of the 3D page: wall textures worked out in code at load (colour, normal, roughness; a different stone for each gate), depth maps for the
// painted floors, and the material that lays them on in world units. Nothing here runs during play except on entering a gate. It has its own seeded generator.
// Art rule: joints, chips, veins and cracks only. No signs, no crossing marks, no figures.

// A torch too far off to reach a pixel is skipped there instead of being worked out and multiplied by nothing: the same picture, sooner
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(/RE_Direct\( directLight/g, 'if ( directLight.visible ) RE_Direct( directLight');

const STONE_TILE = 256; // one wall texture covers this many world units each way
const COLUMN_TILE = 100; // and one column texture: four blocks of 25. A shaft is 50 tall in the high view and 125 in the shoulder view, so whole blocks fit it in both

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
    const px = n / STONE_TILE, id = new Int32Array(n * n), dist = new Float32Array(n * n), meta = []; let y0 = 0, below = null, bottom = null;
    for (let c = 0; c < rows.length; c++) {
      // An upright joint that ran on through the next course would draw a cross in the mortar: of forty ways to cut a course the one is taken whose joints stand furthest from those below (and, at the top, from the bottom course, where the picture begins again)
      const y1 = y0 + rows[c], shy = (a, b) => { let m = 99; for (const p of a) for (const q of b || []) { const d = Math.abs(p - q) % STONE_TILE; m = Math.min(m, d, STONE_TILE - d); } return m; }; let cuts = null, best = -1;
      for (let t = 0; t < 40; t++) { const l = []; let x = r() * widths[1]; const first = x; while (x < first + STONE_TILE - widths[0] * 0.8) { l.push(x); x += widths[0] + r() * (widths[1] - widths[0]); } const m = Math.min(shy(l, below), c === rows.length - 1 ? shy(l, bottom) : 99); if (m > best) { best = m; cuts = l; } }
      below = cuts; bottom = bottom || cuts;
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

  // The gold course of a_gate (the one 10 tall) lies at the foot of the wall, where the plinth is: at torch height it ran behind every column and read as a cross
  // The six stones. pale and deep: the two ends of the colour, 0 to 255. joint: colour between stones. bevel and gap in world units. chip: how ragged the edges are. bump: grain on the face
  const KINDS = {
    e_gate: { lay: (n, r) => rocks(n, 4, 5, r), pale: [134, 132, 126], deep: [72, 72, 70], joint: [20, 21, 19], gap: 1.0, bevel: 9, chip: 5, bump: 0.55, moss: [66, 86, 40], rough: 0.95 },
    d_gate: { lay: (n, r) => courses(n, [16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16], [30, 42], r), pale: [150, 104, 74], deep: [82, 50, 38], joint: [34, 28, 26], gap: 1.1, bevel: 2.2, chip: 2.4, bump: 0.4, soot: 0.5, rough: 0.92 },
    c_gate: { lay: (n, r) => courses(n, [32, 26, 38, 32, 26, 38, 32, 32], [44, 84], r), pale: [212, 201, 176], deep: [134, 125, 108], joint: [36, 32, 32], gap: 0.9, bevel: 3.6, chip: 3.2, bump: 0.34, rough: 0.85 },
    b_gate: { lay: (n, r) => rocks(n, 8, 3, r), pale: [84, 74, 76], deep: [38, 33, 37], joint: [12, 8, 9], gap: 0.9, bevel: 5, chip: 2.6, bump: 0.5, rough: 0.8 },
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
    const K = KINDS[id], n = fine ? LOOK3D.all.stone : LOOK3D.all.stone / 2, r = rng(id.charCodeAt(0) * 977 + 5), laid = K.lay(n, r), wall = yield* weave(K, n, STONE_TILE, laid.next ? yield* laid : laid, fine);
    // The columns' own stone: whole blocks as wide as the column, one on the other, so there are only level joints and they run on round the corner
    const m = fine ? 384 : 192, col = yield* weave(Object.assign({}, K, { bevel: Math.min(K.bevel, 4), chip: Math.min(K.chip, 2.2), gold: null, joint: K.joint.map((v, i) => v + (K.deep[i] - v) * 0.45) }), m, COLUMN_TILE, drums(m, r), fine);
    return (cache[key] = { map: wall.map, normalMap: wall.normalMap, roughnessMap: wall.roughnessMap, colMap: col.map, colNormal: col.normalMap, colRough: col.roughnessMap });
  }
  function drums(n, r) {
    const id = new Int32Array(n * n), dist = new Float32Array(n * n), tall = COLUMN_TILE / 4, meta = [0, 1, 2, 3].map(() => ({ tone: 0.3 + 0.5 * r(), h: r(), row: 0, tall }));
    for (let i = 0; i < n; i++) { const y = (i + 0.5) * COLUMN_TILE / n, k = Math.floor(y / tall), d = Math.min(y - k * tall, (k + 1) * tall - y); for (let j = 0; j < n; j++) { id[i * n + j] = k; dist[i * n + j] = d; } }
    return { id, dist, meta };
  }
  // Paints one laid stone: its colour and, on HIGH, its two depth maps
  function* weave(K, n, tile, L, fine) {
    const u = n / tile;
    const big = yield* noise(n, 4, 5, 11), mid = yield* noise(n, 16, 5, 23), grain = yield* noise(n, 64, 4, 37), wob = yield* noise(n, 8, 5, 51), slow = K.vein ? yield* noise(n, 4, 2, 61) : null;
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
      if (K.vein) { const c = Math.abs(Math.sin(Math.PI * (((i % n) * 2 + Math.floor(i / n)) / n + slow[i] * 0.5 + mid[i] * 0.1 + m.tone * 3))), k = (1 - ss(0, 0.12 + 0.4 * mid[i] * big[i], c)) * (0.08 + 0.34 * big[i]) * inn; // broad soft slanting clouds, each block cut from another part of the rock. Never thin and dark: a thin one reads as writing
        R += (K.vein[0] - R) * k; G += (K.vein[1] - G) * k; B += (K.vein[2] - B) * k; }
      if (K.soot) { const k = ss(0.55, 0.85, big[i]) * K.soot; R *= 1 - k; G *= 1 - k; B *= 1 - k * 0.9; }
      if (K.gold && m.tall === 10) { const k = inn * (0.75 + 0.25 * grain[i]); R += (K.gold[0] * k - R) * inn; G += (K.gold[1] * k - G) * inn; B += (K.gold[2] * k - B) * inn; sh = 0.3; high += 2.4 * inn; }
      R += (K.joint[0] - R) * (1 - inn); G += (K.joint[1] - G) * (1 - inn); B += (K.joint[2] - B) * (1 - inn);
      if (K.moss) { const k = 0.85 * ss(0.58, 0.8, big[i] * 0.7 + mid[i] * 0.4 + (1 - face) * 0.12); const q = 0.55 + 0.7 * grain[i]; R += (K.moss[0] * q - R) * k; G += (K.moss[1] * q - G) * k; B += (K.moss[2] * q - B) * k; high += k * (1.2 + grain[i] * 2.2); sh = sh + (1 - sh) * k; }
      const o = i * 4; col[o] = Math.min(255, R); col[o + 1] = Math.min(255, G); col[o + 2] = Math.min(255, B); col[o + 3] = 255; h[i] = high;
      if (rough) { rough[o] = 255; rough[o + 1] = Math.max(20, Math.min(255, (sh + (1 - inn) * 0.3) * 255)); rough[o + 2] = 0; rough[o + 3] = 255; }
    }
    yield; const bumps = fine ? normals(h, n, n, u * 0.32) : null; yield;
    return { map: texture(col, n, n, true), normalMap: fine ? texture(bumps, n, n) : null, roughnessMap: fine ? texture(rough, n, n) : null };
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
  const WARNS = 6; // so many warnings on the floor at once dim the embers round them
  // The middle colour of a gate's stone, for its dressed slabs
  const plain = id => { const K = KINDS[id]; U.uPlain.value.setRGB(...K.pale.map((v, i) => (v * 0.5 + K.deep[i] * 0.5) / 255)).convertSRGBToLinear(); };
  // Tells the floor where the warnings lie. list: the game's telegraphs. Only the floor's own embers change, never a warning
  function warn(list) {
    let n = 0; if (U.uHot.value > 0) for (const g of list) {
      if (n >= WARNS) break; const a = U.uWarnA.value[n], b = U.uWarnB.value[n], d = Math.hypot(g.ax, g.ay) || 1; n++;
      if (g.type === 'circle') { a.set(g.x, g.y, 1, 0); b.set(0, g.r || 50); } else { a.set(g.x, g.y, g.ax / d, g.ay / d); b.set(g.len || 100, (g.w || 20) / 2); }
    }
    U.uWarnN.value = n;
  }
  // Shared by every stone surface, so a gate's colours change by writing here and never by touching a material
  const U = { uTorch: { value: new THREE.Color(0) }, uShaft: { value: new THREE.Color(0) }, uHot: { value: 0 }, uWallH: { value: 70 }, uShine: { value: LOOK3D.all.shine },
    uSky: { value: new THREE.Color(0) }, uLift: { value: new THREE.Color(0) }, uGilt: { value: new THREE.Color(0) }, uPlain: { value: new THREE.Color(0) }, uGlint: { value: 0 }, uFoot: { value: 0.3 },
    uWarnN: { value: 0 }, uWarnA: { value: Array.from({ length: WARNS }, () => new THREE.Vector4()) }, uWarnB: { value: Array.from({ length: WARNS }, () => new THREE.Vector2()) } };
  // kind: 'wall' lays the texture by world position, one flat side at a time, so no wall stretches however long or tall it is. 'column' and 'rubble' (both instanced) use the columns' own stone:
  // whole blocks, joints level all the way round, each piece cut from another block. 'floor' uses the mesh's own uvs.
  // aGlow (x torch, y roof light) is worked out per corner when a room is built: it costs nothing to draw, and it reaches the torches that have no real light. aLedge marks plinths, copings (1 along x, 2 along z) and the ends of walls at a doorway (3): plain dressed slabs
  const written = {}; // the shaders as changed below, written once for each kind of surface: every new wall asks for them, at every room lock
  function patch(mat, kind) {
    const wall = kind === 'wall', col = kind === 'column', stone = kind !== 'floor';
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      const key = kind + s.vertexShader.length + '|' + s.fragmentShader.length, had = written[key]; if (had) { s.vertexShader = had[0]; s.fragmentShader = had[1]; return; }
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute vec2 aGlow; ${wall ? 'attribute float aLedge;' : ''} varying vec2 vGlow; varying vec3 vStone; varying float vUp, vLedge; uniform float uWallH;`)
        .replace('#include <uv_vertex>', `
          vec4 wst = vec4(position, 1.0); vec3 wsn = normal;
          #ifdef USE_INSTANCING
            wst = instanceMatrix * wst; wsn = mat3(instanceMatrix) * wsn;
          #endif
          wst = modelMatrix * wst; vStone = wst.xyz; vGlow = aGlow; vUp = normal.y; vLedge = ${wall ? 'aLedge' : '0.0'};
          #ifdef USE_UV
            ${wall ? `vec3 wa = abs(wsn); vUv = (wa.y > wa.x && wa.y > wa.z ? wst.xz : wa.x > wa.z ? vec2(wst.z + 71.0, wst.y) : wst.xy) / ${STONE_TILE}.0;` : !stone ? 'vUv = (uvTransform * vec3(uv, 1)).xy;' : `
            #ifdef USE_INSTANCING
              vec3 wa = abs(normal), at = instanceMatrix[3].xyz; float pick = floor(fract(at.x * 0.137 + at.z * 0.219) * 4.0) * 0.25;
              vec2 across = position.xz * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));
              vUv = wa.y > 0.9 ? vec2(across.x, 12.5 + clamp(across.y, -9.0, 9.0)) : vec2(wa.x > wa.z ? across.y + 37.0 : across.x, ${col ? 'wst.y - uWallH * 0.11786' : 'wst.y + 3.0'}); // a column's joints are counted from the foot of its shaft
              vUv = vUv / ${COLUMN_TILE}.0 + vec2(pick * 1.7, pick);
            #endif`}
          #endif`);
      // A torch lights away the shadow the main light casts inside its pool
      const lights = THREE.ShaderChunk.lights_fragment_begin.replace(/getShadow\( directionalShadowMap\[ i \][^?]*\)(?= : 1\.0)/, m => 'mix( ' + m + ', 1.0, clamp( vGlow.x * 1.5, 0.0, 0.9 ) )')
        .replace('getDirectionalLightInfo( directionalLight, geometry, directLight );', m => m + (stone ? ' directLight.color *= 0.3;' : '')); // on walls and columns the main light is only a breath: at full strength it drew a pale line down every narrow side and edge that no torch reaches
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec2 vGlow; varying vec3 vStone; varying float vUp, vLedge; uniform vec3 uTorch, uShaft, uSky, uLift, uGilt, uPlain; uniform float uHot, uWallH, uShine, uGlint, uFoot; uniform int uWarnN; uniform vec4 uWarnA[${WARNS}]; uniform vec2 uWarnB[${WARNS}];
          float sHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
          float sNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', stone ? `
          float slab = 1.0, led = min(vLedge, 1.0); vec4 sampledDiffuseColor = texture2D(map, vUv); diffuseColor.rgb *= mix(sampledDiffuseColor.rgb, uPlain, led * 0.92);
          if (led > 0.5) { // dressed slabs 46 long, 25 tall up a jamb: a hairline joint between them, a tone of their own and fine grain
            float t = vLedge > 2.5 ? vStone.y / 25.0 : (vLedge > 1.5 ? vStone.z : vStone.x) / 46.0, f = abs(fract(t) - 0.5) * 2.0, w = fwidth(t) * 2.0, line = vLedge > 2.5 ? 0.94 : 0.965;
            slab = (0.84 + 0.3 * sHash(vec2(floor(t), 3.0))) * (0.74 + 0.52 * sNoise(vStone.xz * 0.55 + vStone.y * 0.43)) * (1.0 - 0.6 * smoothstep(line - w, line + w, f)); diffuseColor.rgb *= slab; }
          float big = sNoise(vec2(vStone.x + vStone.z, vStone.y * 1.4) / 150.0), gilt = 0.0; diffuseColor.rgb *= 0.72 + 0.56 * big; // broad stains, so the repeat does not show
          diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(0.2, 0.6, vUp) * step(vStone.y, 60.0); diffuseColor.rgb *= mix(uFoot, 1.0, smoothstep(-6.0, 34.0, vStone.y));
          ${wall || col ? `if (uGilt.r > 0.0 && abs(vUp) < 0.2) { gilt = 1.0 - smoothstep(6.0, 6.8, vStone.y); diffuseColor.rgb = mix(diffuseColor.rgb, uGilt * slab * slab * (0.35 + 0.75 * sNoise(vec2((vStone.x + vStone.z) * 0.12, vStone.y * 0.5))), gilt); /* old gilding, worn away in places */ }` : ''}` : `#include <map_fragment>
          float bright = max(diffuseColor.r, diffuseColor.g), over = max(0.0, bright - 0.11); diffuseColor.rgb *= 1.0 - uGlint * over / max(bright, 0.001); // painted specks are held back, or they look like hit sparks
          float hotR = uHot > 0.0 ? diffuseColor.r - 2.2 * max(diffuseColor.g, diffuseColor.b) : 0.0, hotK = smoothstep(0.03, 0.4, hotR), calm = 1.0; // embers: deep red, a thin hotter core. They stay darker than any warning on the floor
          if (hotK > 0.0) for (int i = 0; i < ${WARNS}; i++) { // under a warning and round it they go nearly out
            if (i >= uWarnN) break; vec4 a = uWarnA[i]; vec2 d = vStone.xz - a.xy; float t = clamp(dot(d, a.zw), 0.0, uWarnB[i].x); calm = min(calm, smoothstep(6.0, 70.0, length(d - a.zw * t) - uWarnB[i].y)); }
          vec3 hotC = (vec3(0.30, 0.022, 0.004) * hotK + vec3(0.34, 0.075, 0.008) * smoothstep(0.45, 1.1, hotR)) * uHot * mix(0.06, 1.0, calm); diffuseColor.rgb *= 1.0 - 0.9 * hotK;
          float big = sNoise(vStone.xz / 170.0), near = 1.0 - smoothstep(140.0, 420.0, length(vViewPosition)); diffuseColor.rgb *= 0.72 + 0.56 * big; // broad stains, so the repeat does not show
          if (near > 0.0) diffuseColor.rgb *= 1.0 + near * 0.5 * (sNoise(vStone.xz * 2.7) - 0.5); // close to the camera the picture is stretched: grain of its own keeps it crisp`)
        .replace('#include <normal_fragment_maps>', stone ? '#ifdef TANGENTSPACE_NORMALMAP\n vec3 mapN = texture2D(normalMap, vUv).xyz * 2.0 - 1.0; mapN.xy *= normalScale * (1.0 - 0.85 * min(vLedge, 1.0)); normal = perturbNormal2Arb(-vViewPosition, normal, mapN, faceDirection);\n#endif' : '#include <normal_fragment_maps>')
        .replace('#include <roughnessmap_fragment>', stone ? '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.42, gilt);' : '#include <roughnessmap_fragment>')
        .replace('#include <emissivemap_fragment>', stone ? '#include <emissivemap_fragment>' : '#include <emissivemap_fragment>\n totalEmissiveRadiance += hotC * (0.6 + 0.6 * big);')
        .replace('#include <lights_fragment_begin>', lights)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n irradiance += (uTorch * vGlow.x + uShaft * vGlow.y${stone ? ' + uLift' : ''}) * 3.14159;`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          ${stone ? '' : 'reflectedLight.directSpecular *= 1.0 / (1.0 + max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b)) / uShine);'} // a wet stone shines, it never burns out to a white blotch`)
        .replace('#include <output_fragment>', stone ? `
          { float m = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)), o = max(0.0, m - 0.3); outgoingLight *= (m - o + o / (1.0 + 1.5 * o)) / max(m, 0.001); } // beside a torch the stone still shows its joints: the brightest light is bent down, not cut
          outgoingLight = mix(outgoingLight, uSky, smoothstep(0.66, 0.985, vStone.y / uWallH) * step(80.0, uWallH)); // seen from the floor the walls go up into the dark: no edge at the top
          #include <output_fragment>` : '#include <output_fragment>');
      written[key] = [s.vertexShader, s.fragmentShader];
    };
    mat.customProgramCacheKey = () => 'stone' + kind;
    if (stone) mat.extensions = { derivatives: true }; // the stone shader uses fwidth() for slab joints; WebGL 1 MeshLambertMaterial needs the extension enabled
    return mat;
  }
  // One stone material for a gate's walls, columns or rubble. A wall needs its own, because walls fade one by one. Rubble takes the colour picture alone, enough for small stones
  function material(id, look, high, kind) {
    const t = walls(id, high), own = kind !== 'wall', o = { map: own ? t.colMap : t.map, color: new THREE.Color(look.stone).multiplyScalar(look.stoneGain), dithering: !high };
    if (!own) { o.transparent = true; o.opacity = 0.95; }
    if (!high || kind === 'rubble') return patch(new THREE.MeshLambertMaterial(o), kind);
    return patch(new THREE.MeshStandardMaterial(Object.assign(o, { normalMap: own ? t.colNormal : t.normalMap, normalScale: new THREE.Vector2(look.relief[0], look.relief[0]), roughnessMap: own ? t.colRough : t.roughnessMap, roughness: look.rough[0] })), kind);
  }

  // ---- Shapes ----
  // Joins boxes, or boxes that taper upwards, into one shape. list: [x, y, z, w, h, d, taper x, taper z] with y the foot; taper is how much narrower the top is; sub: cut finely for the painted-in light, or [nx, ny, nz]; plain: dressed slabs, 1 laid along x, 2 along z
  function blocks(list, nx, ny, nz) {
    const pos = [], nor = [], ledge = [];
    for (const [x, y, z, w, h, d, tx, tz, sub, plain] of list) {
      const g = (sub ? new THREE.BoxGeometry(w, h, d, sub[0] || nx || 1, sub[1] || ny || 1, sub[2] || nz || 1) : new THREE.BoxGeometry(w, h, d)), p = g.attributes.position;
      if (tx || tz) for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * (tx || 0)); p.setZ(i, p.getZ(i) - Math.sign(p.getZ(i)) * (tz || 0)); }
      const q = g.toNonIndexed(); if (tx || tz) q.computeVertexNormals();
      const a = q.attributes.position.array, b = q.attributes.normal.array;
      for (let i = 0; i < a.length; i += 3) { pos.push(a[i] + x, a[i + 1] + y + h / 2, a[i + 2] + z); nor.push(b[i], b[i + 1], b[i + 2]); ledge.push(plain || 0); }
      g.dispose(); q.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('aLedge', new THREE.Float32BufferAttribute(ledge, 1));
    return out;
  }
  return { walls, some, floor, trim, patch, material, blocks, warn, plain, rng, U, KINDS };
})();
