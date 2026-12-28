'use strict';

// play.js — plays the real page in a headless browser with real touches, the way a hand on a phone or a tablet would.
// tools/balance_bot.js plays the rules without a page; this plays the page: the title, the name box, the story cards, the hub, the joystick,
// the buttons, the reward cards, the ARISE question and the end screens. It needs Playwright and Chromium on the machine that runs it
// (they are NOT part of the game: nothing here is loaded by index.html, and tools/test_all.sh does not run it).
//
//   node tools/playtest/play.js --device phone --style kid --gate e_gate --seed 1            one gate, from the title
//   node tools/playtest/play.js --device tablet --view 3d --style skilled --runs 6           six gates in a row, as far as the level allows
//   --real      play at real speed (needed for sound and frame checks); without it the page's clock is wound on by hand, much faster
//   --level N   start from a made-up save at level N instead of a new hunter          --shots DIR   save a picture at every new screen
// Prints one JSON line a run: how it ended, how long, errors, and anything that looked stuck.
//
// As a module: const g = await open({ device:'phone' }); await g.start(); await g.playGate({ gate:'e_gate', style:'kid' }); await g.close();

const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const TYPES = { '.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.mp3':'audio/mpeg', '.jpg':'image/jpeg', '.png':'image/png', '.webp':'image/webp' };

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const DEVICES = { // the page's own size in CSS pixels, browser bars already taken off
  'phone':        { w:390, h:664,  ua:IPHONE },   // a usual phone, upright
  'phone-side':   { w:750, h:342,  ua:IPHONE },   // the same phone held sideways
  'small':        { w:360, h:560,  ua:ANDROID },  // a small Android phone, upright
  'small-side':   { w:640, h:300,  ua:ANDROID },
  'tablet':       { w:820, h:1106, ua:IPAD },     // an iPad, upright
  'tablet-side':  { w:1180, h:746, ua:IPAD },
};

let server = null, users = 0;
function serve() { // one static server a process, on a free port
  users++;
  if (server) return server;
  server = new Promise(ok => {
    const s = http.createServer((q, r) => {
      let p = path.normalize(path.join(ROOT, decodeURIComponent(q.url.split('?')[0])));
      if (!p.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
      if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type':TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control':'no-store' }); fs.createReadStream(p).pipe(r);
    }).listen(0, '127.0.0.1', () => ok(s));
  });
  return server;
}

// Runs inside the page. brain(style) looks at the game and says what the thumbs should do now.
function brainSource() {
  const B = window.__bot = { rng:1, seen:new WeakSet(), wander:null, wt:0, tapped:{} };
  const rnd = () => { B.rng = (B.rng + 0x6D2B79F5) | 0; let t = Math.imul(B.rng ^ (B.rng >>> 15), 1 | B.rng); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0)/4294967296; };
  const inside = (r, x, y) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1, mid = r => ({ x:(r.x0+r.x1)/2, y:(r.y0+r.y1)/2 });
  const link = (a, b) => a !== b && ((Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= 0 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) >= 40) || (Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) >= 0 && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= 40));
  const near = (rs, x, y) => { let bi = -1, bd = 1e9; rs.forEach((r, i) => { const d = Math.hypot(Math.max(0, r.x0-x, x-r.x1), Math.max(0, r.y0-y, y-r.y1)); if (d < bd) { bd = d; bi = i; } }); return bi; };
  B.toward = (x, y, tx, ty) => { // the next point to walk to, room by room
    if (!layout) return { x:tx, y:ty };
    const rs = layout.rects, s = near(rs, x, y), g = near(rs, tx, ty); if (s === g) return { x:tx, y:ty };
    const prev = new Map([[s, -1]]), q = [s];
    while (q.length && !prev.has(g)) { const i = q.shift(); rs.forEach((r, j) => { if (!prev.has(j) && link(rs[i], r)) { prev.set(j, i); q.push(j); } }); }
    if (!prev.has(g)) return { x:tx, y:ty };
    const p = [g]; while (prev.get(p[0]) !== -1) p.unshift(prev.get(p[0]));
    while (p.length > 1 && inside(rs[p[1]], x, y)) p.shift();
    if (p.length < 2) return { x:tx, y:ty };
    const a = rs[p[0]], b = rs[p[1]], c = { x:(Math.max(a.x0, b.x0)+Math.min(a.x1, b.x1))/2, y:(Math.max(a.y0, b.y0)+Math.min(a.y1, b.y1))/2 };
    return Math.hypot(c.x-x, c.y-y) > 24 ? c : mid(b);
  };
  const covers = g => { if (g.type === 'circle') return Math.hypot(g.x-player.x, g.y-player.y) < g.r+8; const px = player.x-g.x, py = player.y-g.y, al = px*g.ax+py*g.ay, ac = Math.abs(py*g.ax-px*g.ay); return al > -8 && al < g.len+8 && ac < g.w/2+8; };
  const away = g => { if (g.type === 'circle') { const dx = player.x-g.x, dy = player.y-g.y, d = Math.hypot(dx, dy); return d > 1 ? [dx/d, dy/d] : [1, 0]; } const s = player.y*g.ax-player.x*g.ay; return s >= 0 ? [-g.ay, g.ax] : [g.ay, -g.ax]; };
  B.goal = () => { // where the game wants the hunter to go
    if (layout && layout.lock < 0) { if (isBossWave()) return layout.exit; const r = layout.rooms[dungeon.wave], ps = r.parts && r.parts.length ? r.parts : [r]; return mid(ps.reduce((a, b) => (b.x1-b.x0)*(b.y1-b.y0) > (a.x1-a.x0)*(a.y1-a.y0) ? b : a)); }
    let b = null, bd = 1e9; for (const e of enemies) if (e.alive && !(e.spawnT > 0)) { const d = Math.hypot(e.x-player.x, e.y-player.y); if (d < bd) { bd = d; b = e; } }
    if (dungeon.bossRef && dungeon.bossRef.alive && (!b || bd > 160)) { b = dungeon.bossRef; bd = Math.hypot(b.x-player.x, b.y-player.y); }
    return b ? { x:b.x, y:b.y, d:bd, foe:true } : null;
  };
  // styles: skilled (dodges 9 warnings in 10), half (1 in 2), kid (never dodges, mashes, strays, forgets potions half the time), attack (only the sword), still (stands and holds attack), walker (never attacks), walls (pushes at walls)
  B.think = style => {
    const o = { j:[0, 0], hold:false, taps:[] }; if (gameState !== 'DUNGEON' || !dungeon || dungeon.state !== 'fight' || paused || !player) return o;
    const skill = { skilled:0.9, half:0.5 }[style] || 0, g = B.goal(), t = gameTime;
    if (g && style !== 'still') { const w = B.toward(player.x, player.y, g.x, g.y); let dx = w.x-player.x, dy = w.y-player.y; const d = Math.hypot(dx, dy) || 1; if (!g.foe || g.d > 60) o.j = [dx/d, dy/d]; }
    if ((style === 'kid' && t > B.wt && rnd() < 0.03) || (style === 'walls' && t > B.wt && rnd() < 0.08)) { const a = rnd()*6.283; B.wander = [Math.cos(a), Math.sin(a)]; B.wt = t + (style === 'walls' ? 2.5 : 1) ; }
    if (t < B.wt && B.wander) o.j = B.wander;
    if (viewYaw && (o.j[0] || o.j[1])) { const c = Math.cos(viewYaw), s = Math.sin(viewYaw); o.j = [o.j[0]*c - o.j[1]*s, o.j[0]*s + o.j[1]*c]; } // the 3D camera is turned: aim the thumb so the hunter goes the right way
    if (skill && !(player.dodgeCd > 0)) for (const w of telegraphs) { const left = w.dur-w.t; if (B.seen.has(w) || left <= 0 || left > 0.25 || !covers(w)) continue; B.seen.add(w); if (rnd() < skill) { o.j = away(w); o.taps.push('tbtn-dodge'); break; } }
    if (style !== 'walker' && g && g.foe) o.hold = g.d < 110 || style === 'kid' || style === 'still';
    if (style === 'kid' && rnd() < 0.08) o.taps.push(['tbtn-2', 'tbtn-3', 'tbtn-4', 'tbtn-5', 'tbtn-ult', 'tbtn-potion', 'tbtn-dodge', 'tbtn-arise'][Math.floor(rnd()*8)]);
    if (['skilled', 'half', 'walls'].includes(style) && g && g.foe && g.d < 170) for (const [id, k] of [['tbtn-2', 'dash_strike'], ['tbtn-3', 'shadow_strike'], ['tbtn-4', 'rulers'], ['tbtn-5', 'legion']]) { const s = SKILL[k]; if (player.level >= s.unlockLevel && !(player.cds[k] > 0) && player.mp >= s.manaCost && (k !== 'legion' || player.shadows.length)) { o.taps.push(id); break; } }
    if (style !== 'attack' && style !== 'walker' && style !== 'still' && player.ult >= 100 && player.level >= SKILL.ult.unlockLevel) o.taps.push('tbtn-ult');
    if (player.hp < player.maxHp*0.35 && player.potions > 0 && style !== 'kid' && style !== 'still') o.taps.push('tbtn-potion');
    if (nearRemnant() && style !== 'attack') o.taps.push('tbtn-arise');
    return o;
  };
  // which screen is up, and what the game says about itself
  const up = id => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none'; };
  B.state = () => ({ g:gameState, d:dungeon && dungeon.state, wave:dungeon && dungeon.wave, max:dungeon && dungeon.maxWaves, gate:dungeon && dungeon.gate.id, lock:layout ? layout.lock : null, t:run ? +run.time.toFixed(2) : 0, clock,
    kills:run ? run.kills : 0, dmg:run ? run.dmgTaken : 0, hp:player ? player.hp : 0, maxHp:player ? player.maxHp : 0, lvl:player ? player.level : 0, gold:player ? player.gold : 0, pot:player ? player.potions : 0, shadows:player ? player.shadows.length : 0, paused, x:player ? player.x : 0, y:player ? player.y : 0,
    alive:enemies.filter(e => e.alive).length, boss:dungeon && dungeon.bossRef ? dungeon.bossRef.hp/dungeon.bossRef.maxHp : null, story:typeof storyRun !== 'undefined' && !!storyRun, grade:run ? run.grade : null, nan:!!player && [player.x, player.y, player.hp, player.mp, player.gold, player.xp].some(v => !Number.isFinite(v)),
    up:['title-screen', 'name-screen', 'system-menu', 'story-overlay', 'boon-overlay', 'extraction-overlay', 'victory-overlay', 'death-overlay', 'pause-overlay'].filter(up) });
}

// The page's web fonts, fetched once and kept, so a run needs no network after the first (set PLAYTEST_FONTS to a folder; without it the page asks the network itself)
async function fontRoute(ctx) {
  const dir = process.env.PLAYTEST_FONTS; if (!dir) return;
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => { const u = r.request().url(), css = /googleapis/.test(u), f = path.join(dir, css ? 'fonts.css' : path.basename(new URL(u).pathname));
    return fs.existsSync(f) ? r.fulfill({ body:fs.readFileSync(f), contentType:css ? 'text/css' : 'font/ttf', headers:{ 'access-control-allow-origin':'*' } }) : r.abort(); });
}

let browserP = null;
const o3 = o => o.view === '3d' ? 20 : 6;
async function open(opts = {}) {
  const { chromium } = require('playwright');
  const o = Object.assign({ device:'phone', view:'2d', seed:1, real:false, scale:1, shots:null, save:null, every:o3(opts) }, opts), dev = DEVICES[o.device];
  if (!dev) throw new Error('unknown device ' + o.device + ' (' + Object.keys(DEVICES).join(', ') + ')');
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}/`;
  browserP = browserP || chromium.launch({ args:['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const browser = await browserP;
  const ctx = await browser.newContext({ viewport:{ width:dev.w, height:dev.h }, deviceScaleFactor:o.scale, hasTouch:true, isMobile:true, userAgent:dev.ua, serviceWorkers:'block', ...(o.video ? { recordVideo:{ dir:o.video, size:{ width:dev.w, height:dev.h } } } : {}) });
  await fontRoute(ctx);
  const page = await ctx.newPage(), errors = [], cdp = await ctx.newCDPSession(page);
  page.on('pageerror', e => errors.push('pageerror: ' + (e.stack || e.message).slice(0, 600)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 600)); });
  page.on('response', r => { if (r.status() >= 400) errors.push('http ' + r.status() + ' ' + r.url()); });
  if (!o.real) await page.clock.install({ time:new Date('2026-12-27T12:00:00') });
  await page.addInitScript(s => { let a = s | 0; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0)/4294967296; }; }, o.seed*7919);
  if (o.save) await page.addInitScript(d => { if (!localStorage.getItem('__put')) { localStorage.setItem('__put', '1'); localStorage.setItem('arise_save', JSON.stringify(d)); } }, o.save); // once: a reload keeps what the game saved since
  await page.goto(base + (o.view === '3d' ? '3d/' : '') + (o.query || '') + '#debug', { waitUntil:'load' });
  if (!o.real) await page.clock.pauseAt(new Date('2026-12-27T12:01:00')); // from here time moves only when it is wound on: without this the wall's time leaks in between two steps
  const g = { page, ctx, cdp, errors, opts:o, dev, base, shotN:0, thumbs:new Map(), notes:[] };
  const prime = () => page.evaluate(`(${brainSource})(); __bot.rng = ${o.seed|0};`);
  await prime(); g.prime = prime;
  // wound on by hand, the page draws one frame in `every`: the rules still run at 60 a second, and drawing is most of the cost
  const thin = () => page.evaluate(n => { const d = draw, h = updateHUD; let i = 0; draw = () => { if (i++ % n === 0) d(); }; updateHUD = () => { if (i % n === 0) h(); }; }, o.every);
  if (!o.real && o.every > 1) await thin();
  g.state = () => page.evaluate(() => __bot.state());
  g.wait = async ms => { if (o.real) await page.waitForTimeout(ms); else await page.clock.runFor(ms); };
  // --- fingers: real touch events, several at once
  const send = type => cdp.send('Input.dispatchTouchEvent', { type, touchPoints:[...g.thumbs.values()] });
  const lifted = t => cdp.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[t] }); // a touchEnd names the finger that goes up; the others stay down
  g.down = async (id, x, y) => { g.thumbs.set(id, { x, y, id }); await send('touchStart'); };
  g.move = async (id, x, y) => { const t = g.thumbs.get(id); if (!t || (Math.abs(t.x-x) < 1 && Math.abs(t.y-y) < 1)) return; t.x = x; t.y = y; await send('touchMove'); };
  g.up = async id => { const t = g.thumbs.get(id); if (g.thumbs.delete(id)) await lifted(t); };
  g.lift = async () => { for (const id of [...g.thumbs.keys()]) await g.up(id); };
  g.box = sel => page.evaluate(s => { const e = typeof s === 'string' && document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return r.width && r.height ? { x:r.x+r.width/2, y:r.y+r.height/2, w:r.width, h:r.height, l:r.left, t:r.top } : null; }, sel);
  // a tap on what a finger would really hit; false when the thing is not there, is off the screen, or something else covers it
  g.tap = async (sel, { scroll = true } = {}) => {
    if (scroll) await page.evaluate(s => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block:'center' }); }, sel);
    const b = await g.box(sel); if (!b) return false;
    const hit = await page.evaluate(([s, x, y]) => { const e = document.querySelector(s), h = document.elementFromPoint(x, y); return !!h && (e === h || e.contains(h)); }, [sel, b.x, b.y]);
    if (!hit) { g.notes.push(`tap missed ${sel}: covered or off screen at ${Math.round(b.x)},${Math.round(b.y)}`); return false; }
    await g.tapAt(b.x, b.y); return true;
  };
  g.tapAt = async (x, y) => { const id = 9; g.thumbs.set(id, { x, y, id }); await send('touchStart'); g.thumbs.delete(id); await lifted({ x, y, id }); };
  g.shot = async name => { if (!o.shots) return null; fs.mkdirSync(o.shots, { recursive:true }); const f = path.join(o.shots, `${String(g.shotN++).padStart(3, '0')}-${name}.png`); await page.screenshot({ path:f }); return f; };

  // From the title to the hub, by touch: a new hunter types a name and taps through the opening; a saved one just continues
  g.start = async (name = 'Tester') => {
    await g.wait(400); await g.shot('title'); await g.tapAt(dev.w/2, dev.h*0.3); await g.wait(300);
    let s = await g.state();
    if (s.up.includes('name-screen')) { await g.shot('name'); await page.fill('#name-input', name); await g.tap('#name-btn'); await g.wait(400); }
    for (let i = 0; i < 60; i++) { s = await g.state(); if (s.g === 'HUB') break; if (i % 6 === 1) await g.shot('story'); await g.tapAt(dev.w/2, dev.h/2); await g.wait(700); }
    if ((await g.state()).g !== 'HUB') throw new Error('never reached the hub');
    await g.wait(300); await g.shot('hub'); return g.state();
  };
  g.tab = async id => { const ok = await g.tap(`[data-act="tab"][data-v="${id}"]`); await g.wait(150); return ok; };
  g.steer = async (dx, dy) => { // the left thumb on the joystick
    const m = Math.hypot(dx, dy);
    if (m < 0.1) { await g.up(1); return; }
    const b = g.jb || (g.jb = await g.box('#joystick-base')); if (!b) return;
    const x = b.x + dx/m*44, y = b.y + dy/m*44;
    if (g.thumbs.has(1)) await g.move(1, x, y); else await g.down(1, b.x, b.y).then(() => g.move(1, x, y));
  };
  g.hold = async on => { if (on === g.thumbs.has(2)) return; if (!on) return g.up(2); const b = g.ab || (g.ab = await g.box('#tbtn-attack')); if (b) await g.down(2, b.x, b.y); };
  g.press = async id => { const k = 'b_' + id, b = g[k] || (g[k] = await g.box('#' + id)); if (b) { g.thumbs.set(3, { x:b.x, y:b.y, id:3 }); await send('touchStart'); g.thumbs.delete(3); await lifted({ x:b.x, y:b.y, id:3 }); } };

  // One gate from the GATES tab to back in the hub. Never uses a shortcut into the game: every step is a finger on the glass.
  g.playGate = async ({ gate = 'e_gate', style = 'half', cap = 900, quiet = 100, stay = false, onTick = null } = {}) => {
    const out = { device:o.device, view:o.view, seed:o.seed, style, gate, end:null, stuck:[], notes:g.notes, errors };
    const before = await g.state(); out.fromLevel = before.lvl;
    if (!await g.tab('gates')) { out.end = 'no gates tab'; return out; }
    const sel = gate === 'endless' ? '[data-act="endless"]' : gate === 'rift' ? '[data-act="rift"]' : `[data-act="gate"][data-v="${gate}"]`;
    if (!await g.tap(sel)) { out.end = 'gate button not tappable'; return out; }
    for (let i = 0; i < 40; i++) { await g.wait(300); const s = await g.state(); if (s.g === 'DUNGEON') break; if (s.story) { if (i === 2) await g.shot('chapter'); await g.tapAt(dev.w/2, dev.h/2); } else if (await g.box('[data-act="gate-go"]')) await g.tap('[data-act="gate-go"]'); }
    if ((await g.state()).g !== 'DUNGEON') { out.end = 'gate never opened'; return out; }
    g.jb = g.ab = null; for (const k of Object.keys(g)) if (k.startsWith('b_')) delete g[k];
    let last = '', lastT = 0, minHp = 1, sawBoss = false, tick = 0; const t0 = Date.now(); let el = 0;
    for (;; tick++) {
      const s = await page.evaluate(st => Object.assign(__bot.state(), { do:__bot.think(st) }), style); el = s.clock - before.clock;
      if (s.nan) out.stuck.push('a number in the hunter is not a number'); if (s.g !== 'DUNGEON') { out.end = 'left'; break; }
      if (s.maxHp) minHp = Math.min(minHp, s.hp/s.maxHp);
      out.wave = s.wave; out.maxWave = s.max; out.time = s.t; out.kills = s.kills; out.dmgPct = Math.round(100*s.dmg/s.maxHp); out.level = s.lvl; out.shadows = s.shadows;
      const mark = [s.d, s.wave, s.kills, s.lock, s.boss === null ? '' : s.boss.toFixed(2), s.up.join()].join('|');
      if (mark !== last) { if (s.d !== last.split('|')[0] || s.wave !== +last.split('|')[1]) await g.shot(`${gate}-${s.d}-${s.wave}`); last = mark; lastT = s.clock; }
      else if (s.clock - lastT > quiet) { out.stuck.push({ mark, at:[Math.round(s.x), Math.round(s.y)], alive:s.alive }); out.end = 'stuck'; await g.shot('stuck'); break; }
      if (el > cap) { out.end = 'time cap'; break; }
      if (onTick && await onTick(s, tick, g) === 'stop') { out.end = 'stopped'; break; }
      if (s.boss !== null) sawBoss = true;
      if (s.d === 'boon') { await g.lift(); await g.wait(500); const n = await page.evaluate(() => dungeon.picks.length); if (!await g.tap(`[data-boon="${tick % n}"]`)) out.stuck.push('reward card not tappable'); await g.wait(100); }
      else if (s.up.includes('extraction-overlay')) { await g.lift(); await g.wait(400); await g.tap('#extract-btn'); await g.wait(2600); }
      else if (s.up.includes('victory-overlay')) { await g.lift(); await g.wait(900); await g.shot('victory'); out.end = 'cleared'; out.grade = (await g.state()).grade; if (!stay && !await g.tap('#victory-btn')) out.stuck.push('RETURN not tappable'); break; }
      else if (s.up.includes('death-overlay')) { await g.lift(); await g.wait(900); await g.shot('death'); out.end = 'died'; if (!stay && !await g.tap('#death-btn')) out.stuck.push('RETURN TO HUB not tappable'); break; }
      else if (s.d === 'fight' && !s.paused) { await g.steer(...s.do.j); await g.hold(s.do.hold); for (const id of s.do.taps) await g.press(id); await g.wait(50); }
      else { await g.lift(); await g.wait(200); }
    }
    await g.lift(); await g.wait(700);
    out.minHp = +minHp.toFixed(2); out.sawBoss = sawBoss; out.wall = Math.round((Date.now()-t0)/1000);
    if (!stay && ['cleared', 'died'].includes(out.end) && (await g.state()).g !== 'HUB') out.stuck.push('not back in the hub');
    return out;
  };
  // What a player does between gates: spend the points and put on the best gear, by touch
  g.spend = async () => {
    await g.tab('status'); if (await g.box('[data-act="auto"]')) await g.tap('[data-act="auto"]'); await g.wait(100);
    await g.tab('tree'); for (let i = 0; i < 40; i++) { const id = await page.evaluate(() => { if (!(player.skillPoints > 0)) return null; const l = Object.values(NODE).filter(n => (player.tree[n.id] || 0) < n.max && (!n.prev || player.tree[n.prev] > 0)); return l.length ? l[Math.floor(clock*7) % l.length].id : null; }).catch(() => null); if (!id || !await g.tap(`[data-act="node"][data-v="${id}"]`)) break; await g.wait(60); }
    await g.tab('armory'); if (await g.box('[data-act="gear-best"]')) await g.tap('[data-act="gear-best"]'); await g.wait(100);
  };
  g.close = async () => { await ctx.close(); if (--users === 0) { srv.close(); server = null; const b = browserP; browserP = null; await (await b).close(); } };
  return g;
}

// A made-up save, in the shape saveGame() writes: a hunter at `level` who has been everywhere, with points spent evenly
function madeSave(level = 1, extra = {}) {
  const each = 10 + level - 1, gates = ['e_gate', 'd_gate', 'c_gate', 'b_gate', 'a_gate', 's_gate'], yes = Object.fromEntries(gates.map(g => [g, true]));
  return Object.assign({ v:17, spv:2, name:'Tester', level, xp:0, stats:{ STR:each, AGI:each, INT:each, VIT:each, PER:each }, statPoints:0, skillPoints:Math.floor(level/2), tree:{}, weapon:Math.min(3, Math.floor(level/15)), gold:500*level, potions:2, cleared:{}, titles:[], title:'', hue:'', feats:{}, slain:{}, runs:[],
    rift:true, rifts:1, riftSeen:true, gear:{}, bag:[], story:{ opening:true, gates:yes, arose:true }, shadows:[], questProgress:{ kills:0, damageTaken:0, gatesCleared:0 }, questDate:'', highScores:{}, questsCompleted:[], bonusCompleted:[], bonusQuestsUnlocked:false, settings:{} }, extra);
}

module.exports = { open, madeSave, DEVICES, ROOT };

if (require.main === module) (async () => {
  const a = process.argv.slice(2), flag = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i+1] === undefined || a[i+1].startsWith('--') ? true : a[i+1]; };
  const level = +flag('level', 0), g = await open({ device:flag('device', 'phone'), view:flag('view', '2d'), seed:+flag('seed', 1), real:!!flag('real', false), shots:flag('shots', null), save:level ? madeSave(level) : null });
  try {
    await g.start();
    for (let i = 0; i < +flag('runs', 1); i++) {
      if (i) await g.spend();
      const gate = flag('gate', null) || await g.page.evaluate(() => [...GATE_DEFS].reverse().find(d => player.level >= d.reqLevel).id);
      console.log(JSON.stringify(await g.playGate({ gate, style:flag('style', 'half'), cap:+flag('cap', 900) })));
    }
  } finally { await g.close(); }
})().catch(e => { console.error(e); process.exit(1); });
