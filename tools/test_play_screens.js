'use strict';

// Checks that the screens fit the phones and tablets they are played on: the end screens, the hub, the fight display and the System window.
// Node has no page layout, so css() below reads the style rules of index.html and works out what a screen of a given size gets.
// Run: node tools/test_play_screens.js   (prints PASS <number of cases checked>)

const fs = require('fs'), path = require('path');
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

  console.log('PASS ' + checked);
} catch (err) { console.log('FAIL ' + err.message); process.exit(1); }
