'use strict';

// Checks that the screens fit the phones and tablets they are played on: the end screens, the hub, the fight display and the System window.
// Node has no page layout, so css() below reads the style rules of index.html and works out what a screen of a given size gets.
// Run: node tools/test_play_screens.js   (prints PASS <number of cases checked>)

const fs = require('fs'), path = require('path'), vm = require('vm');
const { createGame } = require('./lib/headless.js');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const fail = msg => { throw new Error(msg); };
let checked = 0;
const ok = (cond, msg) => { if (!cond) fail(msg); checked++; };

// Every style rule in order: { media, sels, decl }
const RULES = [];
(function read(text, media) {
  for (let i = 0; i < text.length;) {
    const open = text.indexOf('{', i); if (open < 0) return;
    const head = text.slice(i, open).replace(/@import[^;]*\);/, '').trim();
    let depth = 1, j = open + 1; for (; depth; j++) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; }
    const body = text.slice(open + 1, j - 1); i = j;
    if (head.startsWith('@media')) read(body, head.slice(6).trim());
    else if (head[0] !== '@') RULES.push({ media, sels:head.split(',').map(s => s.trim()), decl:body.split(/;(?![^(]*\))/).map(d => { const c = d.indexOf(':'); return [d.slice(0, c).trim(), d.slice(c + 1).trim()]; }).filter(d => d[0]) });
  }
})(html.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, ''), '');
const fits = (media, w, h) => !media || media.split(',').some(q => q.split(/\band\b/).every(t => {
  const m = t.match(/\((max|min)-(width|height):\s*(\d+)px\)/);
  if (m) return m[1] === 'max' ? (m[2] === 'width' ? w : h) <= +m[3] : (m[2] === 'width' ? w : h) >= +m[3];
  return /landscape/.test(t) ? w > h : /portrait/.test(t) ? h >= w : false;
}));
const weight = s => (s.match(/#/g) || []).length*100 + (s.match(/\.|:(?!:)/g) || []).length*10 + s.split(/[\s>]+/).filter(p => /^[a-z]/.test(p)).length;
// What `prop` comes out as on a w by h screen, for an element these selectors match
function css(sels, prop, [w, h]) {
  let best = null, val = '';
  for (const r of RULES) if (fits(r.media, w, h)) for (const s of r.sels) if (sels.includes(s)) for (const [p, v] of r.decl) if (p === prop) {
    const n = weight(s) + (/!important/.test(v) ? 1e6 : 0); if (best === null || n >= best) { best = n; val = v.replace(/\s*!important/, ''); }
  }
  return val;
}
const px = (sels, prop, size) => parseFloat(css(sels, prop, size)) || 0;
const PHONE = [390, 664], SMALL = [360, 560], PHONE_SIDE = [750, 342], SMALL_SIDE = [640, 300], TABLET = [820, 1106], TABLET_SIDE = [1180, 746];
const name = s => s.join('x');
const { ctx, api } = createGame();
const at = expr => vm.runInContext(expr, ctx);

try {
  // 1. the end screens and the ARISE question: what does not fit can be scrolled to, and nothing is cut off the top
  for (const id of ['#victory-overlay', '#death-overlay', '#extraction-overlay']) for (const s of [PHONE, SMALL, PHONE_SIDE, SMALL_SIDE, TABLET, TABLET_SIDE]) {
    ok(css([id], 'overflow-y', s) === 'auto', `${id} cannot be scrolled at ${name(s)}`);
    ok(css([id], 'justify-content', s) !== 'center', `${id} spills off the top at ${name(s)}: a centred column that is too tall cannot be scrolled up to`);
    for (const end of ['::before', '::after']) ok(css([id + end], 'content', s) && css([id + end], 'margin', s) === 'auto', `${id} is not centred when it is short, at ${name(s)}`);
  }
  // sideways the title, the grade, five result lines, the story line and the buttons add up to less than a small phone's height
  for (const s of [PHONE_SIDE, SMALL_SIDE]) {
    const line = 1.3, h2 = ['#victory-overlay h2'], gr = ['#victory-grade', '#victory-overlay #victory-grade'], row = ['.victory-stats div'], st = ['#victory-story'], btn = ['.continue-btn', '.end-btns .continue-btn'];
    const rowGap = parseFloat(css(row, 'margin', s));
    const tall = px(h2, 'font-size', s)*line + px(h2, 'margin-bottom', s) + px(gr, 'font-size', s) + px(gr, 'margin-bottom', s) + 5*(px(row, 'font-size', s)*line + rowGap) + rowGap
      + px(st, 'margin-top', s) + px(st, 'padding-top', s) + px(st, 'font-size', s)*1.4 + px(['.end-btns'], 'margin-top', s) + 2*px(btn, 'padding', s) + px(btn, 'font-size', s)*line + 16;
    ok(tall <= s[1], `the GATE CLEARED screen is about ${Math.round(tall)} high on a ${name(s)} phone`);
    ok(css(['.end-btns'], 'flex-direction', s) === 'row', `RETURN and SAVE RESULT CARD are not side by side at ${name(s)}`);
  }
  for (const b of ['victory', 'death']) ok(new RegExp(`<div class="end-btns">\\s*<button[^>]*id="${b}-btn"[\\s\\S]*?id="${b}-share"[^>]*>[^<]*</button>\\s*</div>`).test(html), `the two ${b} buttons do not share a row`);

  // 2. upright, the end screen's title is centred and on one line (Orbitron capitals are about 0.77 of the size wide), and so is the button of the ARISE question
  for (const s of [PHONE, SMALL]) {
    const h2 = ['#victory-overlay h2'], b = ['.extract-btn'];
    ok(css(h2, 'text-align', s) === 'center', `the end screen's title is not centred at ${name(s)}`);
    ok('GATE CLEARED'.length*(px(h2, 'font-size', s)*0.77 + px(h2, 'letter-spacing', s)) <= s[0] - 16, `GATE CLEARED breaks into two lines at ${name(s)}`);
    ok('EXTRACT SHADOW'.length*(px(b, 'font-size', s)*0.77 + px(b, 'letter-spacing', s)) + 2*parseFloat(css(b, 'padding', s).split(' ')[1]) + 4 <= s[0] - 16, `EXTRACT SHADOW runs from edge to edge at ${name(s)}`);
  }

  // 3. the SHADOWS tab: one column of shadows on phones and tablets (two do not fit beside the card), two on a wide screen, and the page can never be wider than the glass
  api.player = api.createPlayer('Screens'); api.resetWorld();
  at("player.shadows = [1, 2, 3, 4].map(i => ({ name:'Orc ' + i, kind:'melee', damage:10*i, level:1, color:'#8844ff', size:14, grade:'Soldier' }))");
  const list = at('tabShadows()').match(/<div class="([^"]*)"[^>]*><div class="shadow-item"/)[1].split(' ').map(c => '.' + c), listSels = [...list, list.join('')];
  const cols = (sels, s) => css(sels, 'grid-template-columns', s);
  for (const s of [PHONE, SMALL, PHONE_SIDE, SMALL_SIDE, TABLET, [1024, 700]]) ok(cols(listSels, s) === 'minmax(0,1fr)', `the shadows are in columns of ${cols(listSels, s)} at ${name(s)}`);
  for (const s of [TABLET_SIDE, [1440, 800]]) ok(cols(listSels, s) === '1fr 1fr', `the shadows are not in two columns at ${name(s)}`);
  for (const s of [PHONE, SMALL, TABLET, TABLET_SIDE]) ok(/minmax\(0,1fr\)$/.test(cols(['.sys-body'], s)), `a wide tab stretches the whole hub at ${name(s)}`);
  ok(css(['.shadow-item #nick-input'], 'max-width', SMALL) === '100%', 'the box a shadow is named in does not give way to OK and CLEAR');

  // 4. the combo number: under three rows of reward icons (which end 231 down) on tablets and desktops; sideways on a phone above the boss bar and right of the stat bars
  const calc = (sels, prop, s) => parseFloat((css(sels, prop, s).match(/(\d+)px/) || [0, 0])[1]); // the first number of calc(120px + safe area)
  for (const s of [TABLET, TABLET_SIDE, [744, 1020], [960, 520], [1440, 800]]) ok(calc(['.hud-combo'], 'top', s) >= 232, `the combo number covers the reward icons at ${name(s)}`);
  for (const s of [PHONE_SIDE, SMALL_SIDE]) {
    const end = calc(['.hud-combo'], 'top', s) + px(['.combo-count'], 'font-size', s) + 1.3*(px(['.combo-label'], 'font-size', s) + px(['.combo-multi'], 'font-size', s));
    ok(calc(['.hud-combo'], 'left', s) >= 165 && end <= calc(['.boss-bar-wrap'], 'top', s), `the combo number covers the stat bars, the boss bar or the joystick at ${name(s)}`);
  }

  // 5. the ARISE button (40 high) and the boss bar (53 high with its two names) keep clear of each other
  for (const s of [TABLET, TABLET_SIDE, [744, 1020], [600, 860], [960, 520], PHONE, SMALL, PHONE_SIDE, SMALL_SIDE]) {
    const a = calc(['#tbtn-arise'], 'bottom', s), up = css(['.boss-bar-wrap'], 'bottom', s) !== 'auto', b = calc(['.boss-bar-wrap'], up ? 'bottom' : 'top', s);
    ok(up ? a >= b + 53 || a + 40 <= b : s[1] - a - 40 >= b + 40, `the boss bar is drawn over the ARISE button at ${name(s)}`);
  }

  // 6. the + buttons that spend points are 40 by 40 or more under a thumb, and stay beside their number
  for (const s of [PHONE, SMALL, PHONE_SIDE, SMALL_SIDE, TABLET, TABLET_SIDE]) for (const p of ['width', 'height']) ok(px(['.stat-btn', '.touch .stat-btn'], p, s) >= 40, `a + button's ${p} is ${css(['.stat-btn', '.touch .stat-btn'], p, s)} at ${name(s)}`);
  at("player.statPoints = 5; menuTab = 'status'");
  const plus = at('tabStatus()').match(/<span class="stat-value"[^>]*>\d+<button class="stat-btn"/g) || [];
  ok(plus.length === 5 && plus.every(p => /white-space:nowrap/.test(p)), 'a + button drops under its number when the row is narrow');

  // 7. the System window moves up while the ARISE question or YOU DIED is on the screen, also when it was open before them, and goes back after
  const pop = new Set(), real = ctx.document;
  const el = { classList:{ add:c => pop.add(c), remove:c => pop.delete(c), toggle:(c, on) => { if (on) pop.add(c); else pop.delete(c); } }, querySelector:() => ({}), offsetWidth:0 };
  ctx.document = new Proxy({ getElementById:id => id === 'sys-pop' ? el : real.getElementById(id) }, { get:(t, k) => k in t ? t[k] : real[k] });
  at("gameState = 'DUNGEON'; startDungeon(GATE_DEFS[2]); dungeon.state = 'fight'; systemPop('LEVEL UP', 'LV. 9', '')");
  ok(pop.has('on') && !pop.has('high'), 'the System window is not in its usual place in a fight');
  at("dungeon.state = 'cleared'; pendingExtraction = { def:GATE_DEFS[2].boss, x:0, y:0 }; showExtraction()");
  ok(pop.has('high'), 'a System window that is already open covers the ARISE heading');
  pop.clear(); at("systemPop('TITLE ACQUIRED', 'UNTOUCHABLE', '')"); ok(pop.has('high'), 'a new title covers the ARISE heading');
  at("pendingExtraction = null; dungeon.state = 'fight'; systemPop('TITLE ACQUIRED', 'UNTOUCHABLE', '')"); ok(!pop.has('high'), 'the System window does not go back after the question');
  pop.clear(); at("timers = []; showDeath(); timers.forEach(t => t.fn())"); ok(pop.has('high'), 'a System window that is already open covers YOU DIED');
  pop.clear(); at("systemPop('LEVEL UP', 'LV. 9', '')"); ok(pop.has('high'), 'a level-up covers YOU DIED');
  // the reward cards and the end screens: a level-up opens with the last kill, titles come 2.4 s apart; showing the screen moves an open window, and a later one opens high
  for (const [screen, open] of [['the reward cards', "dungeon.state = 'fight'; showBoons()"], ['GATE CLEARED', "dungeon.state = 'cleared'; showVictory()"], ['RIFT CLOSED', "startRift(); dungeon.state = 'cleared'; showRiftEnd()"]]) {
    at("startDungeon(GATE_DEFS[2]); pendingExtraction = null"); pop.clear(); at(open); ok(pop.has('high'), `a System window that is already open covers ${screen}`);
    pop.clear(); at("systemPop('LEVEL UP', 'LV. 9', '')"); ok(pop.has('high'), `a new System window covers ${screen}`);
  }
  for (const s of [SMALL, [375, 600]]) { // the window's three lines and frame end above the title, whose screen starts below them
    const hi = ['#sys-pop', '#sys-pop.high'], pad = parseFloat(css(hi, 'padding', s)), tall = calc(hi, 'top', s) + 2*pad + 2 + ['head', 'big', 'sub'].reduce((n, l) => n + px(['.sp-' + l, `#sys-pop .sp-${l}`, `#sys-pop.high .sp-${l}`], 'line-height', s), 0);
    ok(css(hi, 'width', s) === 'max-content' && tall > 40 && tall <= calc(['#victory-overlay'], 'padding-top', s), `the System window covers GATE CLEARED at ${name(s)}`);
  }
  ok(320 - 'GATE CLEARED'.length*(22*0.77 + px(['#victory-overlay h2'], 'letter-spacing', SMALL_SIDE))/2 >= 194, 'GATE CLEARED runs under the System window in the corner of a small sideways phone');
  at("pendingExtraction = null; returnToHub(); systemPop('GILDED RIFT', '', '')"); ok(!pop.has('high'), 'the System window is out of place in the hub');
  ctx.document = real;
  for (const s of [PHONE, SMALL, PHONE_SIDE, SMALL_SIDE, TABLET, TABLET_SIDE]) ok(calc(['#sys-pop', '#sys-pop.high'], 'top', s) <= 10, `the System window is not at the top over the ARISE question at ${name(s)}`);

  // 8. the two small lines of the title screen do not touch: the room under the first and the pull-up of the second leave 5 or more
  for (const s of [PHONE, SMALL, PHONE_SIDE, SMALL_SIDE, TABLET, TABLET_SIDE]) {
    const gap = px(['#title-screen .subtitle'], 'margin-bottom', s) + (css(['.title-ver'], 'margin-top', s) ? px(['.title-ver'], 'margin-top', s) : px(['.title-ver'], 'margin', s));
    ok(gap >= 5, `SOLO LEVELING RPG and the version line are ${gap} apart at ${name(s)}`);
  }

  // 9. sixteen wide letters are wider than the hub card, so the name may break
  for (const s of [PHONE, SMALL, TABLET, TABLET_SIDE]) ok(css(['.card-name'], 'overflow-wrap', s) === 'anywhere', `a long hunter's name runs out of its card at ${name(s)}`);

  // 10. a pop-up in the hub (SOLD, EQUIPPED, QUEST COMPLETE) is in front of the menu, at the bottom, and behind the pause and end screens; in a gate it stays where it was
  const style = {}, real2 = ctx.document;
  ctx.document = new Proxy({ getElementById:id => id === 'system-menu' ? { style } : real2.getElementById(id) }, { get:(t, k) => k in t ? t[k] : real2[k] });
  at("show('system-menu')"); const hub = '#system-menu[style*="' + style.display + '"] ~ #toast-container'; at("hide('system-menu')"); ctx.document = real2;
  ok(!hub.includes(style.display) && html.indexOf('id="toast-container"') > html.indexOf('id="system-menu"'), 'the hub rule for pop-ups cannot tell an open menu from a closed one');
  for (const s of [PHONE, SMALL, PHONE_SIDE, SMALL_SIDE, TABLET, TABLET_SIDE, [1440, 800]]) {
    const z = px(['#toast-container', hub], 'z-index', s);
    ok(z > px(['#system-menu'], 'z-index', s) && z < px(['#pause-overlay'], 'z-index', s), `a pop-up in the hub is behind the menu at ${name(s)}`);
    ok(css(['#toast-container', '.touch #toast-container', hub], 'top', s) === 'auto' && calc(['#toast-container', '.touch #toast-container', hub], 'bottom', s) <= 10, `a pop-up in the hub is not at the bottom at ${name(s)}`);
    ok(px(['#toast-container'], 'z-index', s) === 30 && css(['#toast-container'], 'pointer-events', s) === 'none', `a pop-up is out of place in a gate, or takes taps, at ${name(s)}`);
  }

  // 11. on a phone the line with the rank and the shown title ends before what is beside it: the combo number sideways, the boss's name upright ('Ancient Dragon' is 118 wide, 52 from the edge)
  for (const s of [PHONE, SMALL, PHONE_SIDE, SMALL_SIDE]) {
    const m = css(['.hud-rank'], 'max-width', s), wide = /100vw/.test(m) ? s[0] - parseFloat(m.split('-')[1]) : parseFloat(m), side = s[0] > s[1];
    ok(css(['.hud-rank'], 'overflow', s) === 'hidden' && css(['.hud-rank'], 'white-space', s) === 'nowrap', `a long title spills out of the rank line at ${name(s)}`);
    ok(side ? 20 + wide*0.8 <= calc(['.hud-combo'], 'left', s) : 20 + wide <= s[0] - 52 - 118, `the rank line runs under the ${side ? 'combo number' : "boss's name"} at ${name(s)}`);
  }

  // 12. a shadow's name of sixteen wide letters is wider than its row on a phone, so it may break
  ok(/class="shadow-name"/.test(at('tabShadows()')), 'the shadow rows have no .shadow-name');
  for (const s of [PHONE, SMALL]) ok(css(['.shadow-name'], 'overflow-wrap', s) === 'anywhere', `a long shadow name pushes its rank under the NAME button at ${name(s)}`);
  ok(css(['.shadow-name .grade'], 'display', PHONE) === 'inline-block', "a shadow's rank breaks in the middle of the word");

  // 13. the skill tree's diamonds lie in the corner over the name only where the column is wide enough for both: the longest name (14px, about 0.62 wide a letter) and its diamonds (10 each)
  const need = at("Math.max(...Object.values(NODE).map(n => n.name.length*(14*0.62 + 1) + n.max*10 + 10 + 24))"); // 24: the node's padding
  for (const s of [PHONE, SMALL, PHONE_SIDE, SMALL_SIDE, TABLET, [1024, 1300], TABLET_SIDE]) {
    const col = css(['.tree'], 'grid-template-columns', s) === '1fr' ? s[0] - 66 : (Math.min(s[0], 1240) - 80 - 280 - 16 - 42 - 28)/3;
    ok(css(['.node .n-pips'], 'position', s) === 'static' || col >= need, `the diamonds are drawn over a skill's name at ${name(s)}`);
  }

  // 14. upright, the whole pause column with all six buttons (the 3D page has CAMERA too) fits the screen, and the buttons stay 40 high
  for (const s of [PHONE, SMALL, [360, 510], [375, 600]]) {
    const btn = ['.continue-btn', '#pause-overlay .continue-btn'], gap = css(['#pause-overlay .continue-btn + .continue-btn'], 'margin-top', s) || '12px', one = px(btn, 'font-size', s)*1.25 + 2*px(btn, 'padding', s) + 2;
    const tall = 45 + px(['#pause-overlay h2'], 'margin-bottom', s) + 78 + px(['#pause-overlay .pause-stats'], 'margin-bottom', s) + 60 + px([...btn, '#pause-resume'], 'margin-top', s) + 6*one + 5*parseFloat(gap); // 78: three lines of numbers, 60: the sliders
    ok(tall <= s[1], `the pause screen is about ${Math.round(tall)} high at ${name(s)}`); ok(one >= 40, `a pause button is under 40 high at ${name(s)}`);
  }

  // 15. an iPhone held sideways gives the page the strip beside its notch too: the fight buttons and the joystick stay out of it
  for (const s of [PHONE_SIDE, SMALL_SIDE, [844, 390], TABLET_SIDE]) for (const [c, side] of [['.touch-btn-zone', 'right'], ['.touch-joystick-zone', 'left']])
    ok(css([c], side, s).includes(`env(safe-area-inset-${side}`), `${c} lies in the notch strip at ${name(s)}`);

  // 16. the window's heading, [ LEVEL UP ], stays on one line: on a small phone its closing bracket fell onto a second one
  for (const s of [PHONE, SMALL, PHONE_SIDE, SMALL_SIDE, TABLET]) ok(css(['.sp-head'], 'white-space', s) === 'nowrap', `the System window's heading can break in two at ${name(s)}`);

  console.log('PASS ' + checked);
} catch (err) { console.log('FAIL ' + err.message); process.exit(1); }
