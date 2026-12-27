'use strict';

// Checks the words a player reads: bright enough, big enough, true for a touch screen, and in view when they change.
// Node has no page layout, so the hub's own HTML is read here with the colours and sizes of index.html; how it looks was checked in a browser.
// Run: node tools/test_play_words.js   (prints PASS <number of checks>)

const fs = require('fs'), path = require('path'), vm = require('vm');
const { createGame, ROOT } = require('./lib/headless.js');

let checked = 0; const bad = [];
const ok = (cond, msg) => { checked++; if (!cond) bad.push(msg); };

// --- a small reader of index.html's rules: every { selectors, body, media }
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = page.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [];
(function read(s, media) {
  for (let i = 0; i < s.length;) {
    const o = s.indexOf('{', i); if (o < 0) break;
    let d = 1, e = o + 1; while (d && e < s.length) { if (s[e] === '{') d++; else if (s[e] === '}') d--; e++; }
    const head = s.slice(i, o).split(';').pop().trim(), body = s.slice(o + 1, e - 1);
    if (head.startsWith('@media')) read(body, head); else if (!head.startsWith('@')) rules.push({ sels:head.split(',').map(x => x.trim()), body, media });
    i = e;
  }
})(css, '');
const prop = (body, name) => { const m = body.match(new RegExp('(?:^|[;\\s])' + name + '\\s*:\\s*([^;]+)')); return m ? m[1].replace('!important', '').trim() : null; };
const last = (test, name, media = '') => rules.reduce((v, r) => (r.media === media && r.sels.some(test) && prop(r.body, name)) || v, null);

// --- contrast, as WCAG counts it, over the near-black the menus and the HUD sit on
const BG = [3, 10, 20];
const colour = c => { if (c[0] === '#') { const h = c.length === 4 ? [...c.slice(1)].map(x => x + x).join('') : c.slice(1); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(1); } const n = c.match(/[\d.]+/g).map(Number); return n.length > 3 ? n : n.concat(1); };
const light = c => { const f = c.map(v => { v /= 255; return v <= 0.03928 ? v/12.92 : ((v + 0.055)/1.055)**2.4; }); return 0.2126*f[0] + 0.7152*f[1] + 0.0722*f[2]; };
const contrast = (c, op) => { const [r, g, b, a] = colour(c), k = a*op; return (light([r, g, b].map((v, i) => v*k + BG[i]*(1 - k))) + 0.05)/(light(BG) + 0.05); };

// Walks the HTML a tab returns and gives every piece of text its colour, the opacity of all it sits in, and its size
const VOID = /^(input|img|br)$/;
function texts(html) {
  const out = [], stack = [{ color:'#e0e8ff', op:1, px:16, cls:[] }];
  for (const t of html.match(/<[^>]+>|[^<]+/g)) {
    if (t[0] !== '<') { const s = t.replace(/&\w+;/g, ' ').trim(); if (/[\w?]/.test(s)) out.push({ s, ...stack[stack.length - 1] }); continue; }
    if (t[1] === '/') { stack.pop(); continue; }
    const tag = t.match(/^<(\w+)/)[1]; if (VOID.test(tag)) continue;
    const p = stack[stack.length - 1], cls = ((t.match(/class="([^"]*)"/) || [])[1] || '').split(/\s+/).filter(Boolean), style = (t.match(/style="([^"]*)"/) || [])[1] || '';
    // a rule counts when its last part names this tag or its classes, and the parts before it name something this element is inside
    const fits = sel => { const parts = sel.split(/\s+/), me = parts.pop(), has = (m, tg, cl) => { if (/::|:not|:hover/.test(m) || (/:disabled/.test(m) && !/\sdisabled/.test(t))) return false; m = m.replace(/:disabled/, ''); const w = m.match(/^\w+/); return (!w || w[0] === tg) && (w || /\./.test(m)) && (m.match(/\.[\w-]+/g) || []).every(c => cl.includes(c.slice(1))); };
      return has(me, tag, cls) && parts.every(a => a === '.sys-main' || stack.some(x => has(a, x.tag, x.cls))); };
    const get = n => prop(style, n) || last(fits, n);
    stack.push({ tag, cls, color:get('color') && get('color') !== 'inherit' ? get('color') : p.color, op:p.op*(get('opacity') || 1), px:parseFloat(get('font-size') || p.px) });
  }
  return out;
}

const { ctx, api } = createGame();
const at = expr => vm.runInContext(expr, ctx);
const fresh = () => { api.player = api.createPlayer('WordBot'); api.resetWorld(); return api.player; };
const SHADOWS = `player.shadows = [1,2,3,4,5,6,7,8].map(i => ({ name:'Goblin', nick:i === 1 ? 'Biter' : '', hp:9, maxHp:9, damage:i, color:'#8844ff', grade:'Elite', kind:'melee' }))`;
const TABS_SEEN = ['tabStatus()', 'tabGates()', 'tabTree()', 'tabShadows()', `(${SHADOWS}, tabShadows())`, 'tabArmory()', 'tabControls()', 'tabRecord()'];

// 1. faint text: everything a new hunter reads in the hub, locked rows too, stands out 4.5 to 1 or more
fresh();
for (const call of TABS_SEEN) for (const x of texts(at(call))) { const c = contrast(x.color, x.op); ok(c >= 4.5, `${call}: "${x.s.slice(0, 40)}" is too faint (${c.toFixed(2)})`); }
for (const sel of ['.sys-tab', '.card-sub', '.hud-rank', '.hud-wave', '.hud-enemies', '.audio-ctrl label', '.top-btn', '#title-screen .prompt', '#title-screen .subtitle', '.title-continue', '.boon-card .b-key', '#extraction-overlay .extract-enemy-name', '#extract-info', '#pause-overlay .pause-stats div', '.title-high-scores h3']) {
  const c = contrast(last(s => s === sel, 'color'), 1); ok(c >= 4.5, `${sel} is too faint (${c.toFixed(2)})`);
}
{ const lost = page.match(/id="extract-skip"[^>]*opacity:([\d.]+)/); ok(contrast('#00d4ff', lost ? +lost[1] : 1) >= 4.5, 'LEAVE IT is too faint'); }
for (const sel of ['.gate-item.locked', '.node.locked']) ok(last(s => s === sel, 'opacity') < 0.8 && last(s => s === sel, 'border-style') === 'dashed', sel + ' no longer looks locked');

// 2. small text: 11 pixels or more, in the hub, in every rule for phones, and in what is painted on the canvas
fresh();
for (const call of TABS_SEEN) for (const x of texts(at(call))) ok(x.px >= 11, `${call}: "${x.s.slice(0, 40)}" is ${x.px}px`);
{
  const SPARE = /hud-skills|skill-slot|hud-hint|hud-bottom-right|combo-label|sys-pop/; // the desktop HUD, and the COMBO label under its own large number
  for (const r of rules) { const px = prop(r.body, 'font-size'); if (px && /^[\d.]+px$/.test(px) && !r.sels.every(s => SPARE.test(s))) ok(parseFloat(px) >= 11, `${r.sels.join(', ')} is ${px} ${r.media}`); }
  for (const m of page.match(/style="[^"]*font-size:[\d.]+px/g) || []) ok(parseFloat(m.split('font-size:')[1]) >= 11, 'index.html: ' + m);
  const side = '@media (max-height: 500px) and (orientation: landscape)', scale = +last(s => s === '.hud-top-left', 'transform', side).match(/scale\(([\d.]+)\)/)[1];
  for (const sel of ['.hud-bar-text', '.hud-row', '.hud-level', '.hud-rank', '.boon-chip b']) { const px = parseFloat(last(s => s === sel, 'font-size', side) || last(s => s === sel, 'font-size'))*scale; ok(px >= 11, `a phone held sideways draws ${sel} at ${px.toFixed(1)}px`); }
  for (const f of ['js/11-render-world.js', 'js/12-render-fx.js', 'js/12b-overlay.js', '3d/render3d.js']) for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').match(/ctx\.font = '[^']*?\d+px/g) || []) ok(parseFloat(m.match(/(\d+)px/)[1]) >= 11, `${f}: ${m}`);
}

// 3. words that name a key: a touch player is told what to tap, and a desktop player still reads the keys. The same screens on both.
{
  const real = vm.createContext, said = {}; let els;
  const gameOn = ua => { // a page whose elements remember their words, on a device with this name
    vm.createContext = box => { const soak = box.document; els = {}; if (ua) box.navigator = { userAgent:ua };
      box.document = new Proxy({ getElementById:id => els[id] || (els[id] = new Proxy({}, { get:(t, k) => k in t ? t[k] : soak[k] })) }, { get:(t, k) => k in t ? t[k] : soak });
      return real(box); };
    try { return createGame(); } finally { vm.createContext = real; } };
  for (const [who, ua] of [['touch', 'iPhone'], ['desk', null]]) {
    const g = gameOn(ua), run = e => vm.runInContext(e, g.ctx), w = said[who] = {};
    ok(run('isMobile') === (who === 'touch'), who + ': the test page is not the kind it says');
    g.api.player = g.api.createPlayer('KeyBot'); g.api.resetWorld();
    w.title = els['title-prompt'] && typeof els['title-prompt'].textContent === 'string' ? els['title-prompt'].textContent : page.match(/id="title-prompt">([^<]+)/)[1];
    w.shadows = run('tabShadows()'); w.armory = run('tabArmory()'); w.tree = run('tabTree()'); w.controls = run('tabControls()');
    run('__t = []; toast = t => __t.push(t); while (player.level < 10) playerGainXp(player.xpToNext - player.xp)'); w.skill = run('__t.filter(t => /^NEW SKILL/.test(t)).join()');
    g.api.startDungeon(g.api.GATE_DEFS[0]); run('run.boons[BOONS[0].id] = 1; showBoons()'); w.cards = els['boon-cards'].innerHTML;
  }
  const t = said.touch, d = said.desk;
  ok(!/press/i.test(t.shadows) && /tap <b[^>]*>ARISE<\/b>/.test(t.shadows), 'touch SHADOWS: ' + t.shadows.slice(-260, -100)); ok(/press <b[^>]*>E<\/b> to say the word/.test(d.shadows), 'desktop SHADOWS lost the E key');
  ok(!/Press F/.test(t.armory) && /Tap the red ✚/.test(t.armory), 'touch ARMORY: the potion names a key'); ok(/Restores 40% HP\. Press F in a gate\./.test(d.armory), 'desktop ARMORY lost the F key');
  ok(!/\[[1-5R]\]/.test(t.tree), 'touch SKILL TREE shows key numbers'); ok(/\[1\]/.test(d.tree) && /\[R\]/.test(d.tree), 'desktop SKILL TREE lost its keys');
  ok(!/\[ \d \]/.test(t.cards) && /b-name/.test(t.cards), 'touch reward cards show key numbers'); ok(/\[ 1 \]/.test(d.cards) && /\[ 3 \]/.test(d.cards), 'desktop reward cards lost their keys');
  ok(/NEW SKILL/.test(t.skill) && !/\[/.test(t.skill), 'touch NEW SKILL message shows a key: ' + t.skill); ok(/\[\d\]/.test(d.skill), 'desktop NEW SKILL message lost its key');
  ok(t.title === 'TAP TO BEGIN', 'touch title says ' + t.title); ok(d.title === 'TAP OR PRESS ENTER TO BEGIN', 'desktop title says ' + d.title);
  ok(t.controls.indexOf('<h3>Touch</h3>') < t.controls.indexOf('<h3>Keyboard'), 'touch CONTROLS starts with the keyboard'); ok(d.controls.indexOf('<h3>Keyboard') < d.controls.indexOf('<h3>Touch</h3>'), 'desktop CONTROLS changed its order');
}

// 4. pop-up messages: a long one goes on to a second line instead of losing its end, and on a tablet it keeps off the health bars
{
  const get = (sel, name, words) => rules.reduce((v, r) => (words.every(w => r.media.includes(w)) && r.sels.includes(sel) && prop(r.body, name)) || v, null);
  ok(get('.toast', 'white-space', ['portrait', 'max-width: 520px']) === 'normal' && get('.toast', 'text-overflow', ['portrait', 'max-width: 520px']) === null, 'an upright phone cuts long messages off');
  const top = get('.touch #toast-container', 'top', ['portrait', 'min-width']); ok(top && parseFloat(top.match(/(\d+)px/)[1]) > 205, 'on an upright tablet messages sit on the health bars'); // the stat block, with two rows of chips, ends at 205
  for (const way of ['portrait', 'landscape']) { ok(get('.touch .toast', 'white-space', [way, 'min-width']) === 'normal', `a ${way} tablet keeps long messages on one line`); }
  const side = get('.touch .toast', 'max-width', ['landscape', 'min-width']); ok(side && +side.match(/- (\d+)px/)[1] >= 560, 'on a tablet held sideways a wide message reaches the health bars'); // the bars end 280 in from the left
}

// 5. a tapped tab brings its page up to just under the tab row on a phone; spending a point there, and any tap on a tablet, moves nothing
for (const phone of [true, false]) {
  const real = vm.createContext, clicks = [], els = {}, menu = { scrollTop:0, addEventListener:(t, f) => { if (t === 'click') clicks.push(f); } };
  vm.createContext = box => { const soak = box.document, put = o => new Proxy(o, { get:(t, k) => k in t ? t[k] : soak[k] });
    els['system-menu'] = put(menu); els['sys-main'] = put({ getBoundingClientRect:() => ({ top:643 - menu.scrollTop }) }); els['sys-tabs'] = put({ parentElement:{ offsetHeight:162 } }); // the sizes measured at 360 x 560
    box.getComputedStyle = () => phone ? { position:'sticky', top:'-56px' } : { position:'static', top:'auto' }; box.navigator = { userAgent:'iPhone' };
    box.document = put({ getElementById:id => els[id] || soak }); return real(box); };
  let g; try { g = createGame(); } finally { vm.createContext = real; }
  const run = e => vm.runInContext(e, g.ctx), tap = dataset => { const el = { dataset }; for (const f of clicks) f({ detail:1, target:{ closest:() => el } }); };
  g.api.player = g.api.createPlayer('TabBot'); run(`gameState = 'HUB'; player.statPoints = 3`);
  tap({ act:'tab', v:'gates' }); ok(run('menuTab') === 'gates', 'the tab tap did not open GATES');
  ok(menu.scrollTop === (phone ? 537 : 0), `${phone ? 'phone: a tapped tab leaves its page below the screen' : 'tablet: a tapped tab moved the menu'} (scrolled to ${menu.scrollTop})`);
  menu.scrollTop = 700; tap({ act:'stat', v:'STR' }); ok(run('player.statPoints') === 2 && menu.scrollTop === 700, 'spending a point moved the page');
}
ok(last(s => s === '.sys-header', 'position', '@media (max-width: 768px)') === 'sticky', 'the tab row does not stay on a phone\'s screen');
ok(last(s => s === '.sys-header', 'position') === null, 'the tab row became sticky on wide screens too');

if (bad.length) { for (const b of bad.slice(0, 30)) console.log('FAIL ' + b); process.exit(1); }
console.log('PASS ' + checked);
