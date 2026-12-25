'use strict';

// Checks the story cards: the opening a new hunter sees once, each gate's chapter card on the first visit, the closing line on the
// first clear, and that nothing else takes a key or starts a gate while a card is up. The words themselves are not checked, only
// that they are shown, with the hunter's name exactly as it was typed.
// Run: node tools/test_story.js   (prints PASS <number of checks>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

const fail = msg => { throw new Error(msg); };

try {
  const { ctx, api, soak } = createGame();
  const at = expr => vm.runInContext(expr, ctx);
  let checked = 0;
  const ok = (cond, msg) => { if (!cond) fail(msg); checked++; };

  // A page that keeps what is written to it: text, shown or hidden, and the lines added to the story card
  const els = {};
  const box = () => { const kids = []; let text = ''; return { kids, style:{}, value:'', classList:soak, appendChild(k) { kids.push(k); }, focus() {},
    get textContent() { return text; }, set textContent(v) { text = v; kids.length = 0; } }; };
  const el = id => els[id] || (els[id] = id === 'story-card' || id === 'story-dots' ? box() : new Proxy({ textContent:'', innerHTML:'', style:{}, value:'' }, { get: (t, k) => k in t ? t[k] : soak }));
  ctx.document = new Proxy({ getElementById: el, createElement: tag => tag === 'div' || tag === 'i' ? { className:'', textContent:'', style:{} } : soak }, { get: (t, k) => k in t ? t[k] : soak });
  const lines = cls => el('story-card').kids.filter(k => k.className === cls).map(k => k.textContent);
  const shown = id => el(id).style.display === 'flex';

  // The clock and the page's timers, run by hand
  let now = 1000, nextId = 1, waiting = [];
  ctx.performance = { now: () => now };
  ctx.setTimeout = (fn, ms) => { waiting.push({ id:nextId, fn, at:now + (ms || 0) }); return nextId++; };
  ctx.clearTimeout = id => { waiting = waiting.filter(t => t.id !== id); };
  const wait = ms => { now += ms; const due = waiting.filter(t => t.at <= now); waiting = waiting.filter(t => t.at > now); due.forEach(t => t.fn()); };
  const key = (k, extra = '') => at(`onKey(${JSON.stringify(k)}, { preventDefault() {}, target:null${extra} })`);
  const saved = () => JSON.parse(at('localStorage.getItem(SAVE_KEY)'));
  const title = () => at('gameState = "TITLE"; player = null; storyRun = null; menuTab = "status"; gateAsk = null');
  const newHunter = name => { title(); at('localStorage.clear()'); at('beginFromTitle()'); el('name-input').value = name; at('confirmName()'); };

  // 1. the table: an opening of cards of one to three lines, and for every gate a chapter number, its lines and one closing line
  const STORY = at('STORY'), GATES = api.GATE_DEFS;
  ok(Array.isArray(STORY.opening) && STORY.opening.length >= 2, 'the opening has fewer than two cards');
  for (const c of STORY.opening) ok(Array.isArray(c) && c.length >= 1 && c.length <= 3 && c.every(l => typeof l === 'string' && l.trim()), 'an opening card is not one to three lines of text');
  ok(STORY.opening.some(c => c.some(l => l.includes('{name}'))), 'the opening never says the hunter\'s name');
  GATES.forEach((g, i) => {
    const st = STORY[g.id];
    ok(st && st.chapter === i + 1, `${g.id} has no chapter, or not chapter ${i + 1}`);
    ok(Array.isArray(st.lines) && st.lines.length >= 1 && st.lines.length <= 3 && st.lines.every(l => typeof l === 'string' && l.trim()), `${g.id}'s chapter card is not one to three lines`);
    ok(typeof st.cleared === 'string' && st.cleared.trim(), `${g.id} has no closing line`);
  });

  // 2. a new hunter: name, then the opening (not the hub), first card up, the hub and the gates out of reach
  newHunter('Jinwoo');
  ok(api.gameState === 'STORY' && at('!!storyRun') && shown('story-overlay'), 'a new hunter was not given the opening');
  ok(saved().story.opening === false, 'the opening is marked as seen before it was');
  ok(lines('story-kicker').join() === '[ SYSTEM ]' && lines('story-line').join('|') === STORY.opening[0].join('|'), `the first card shows "${lines('story-line').join('|')}"`);
  ok(el('story-dots').kids.length === STORY.opening.length && el('story-dots').kids.filter(d => d.className === 'on').length === 1, 'the dots do not show card 1 of the opening');
  at('enterGate("e_gate"); enterEndless(); player.rift = true; enterRift()');
  ok(api.gameState === 'STORY' && api.dungeon === null && api.player.rift === true, 'a gate could be entered while the opening was up');
  key('2'); key('`'); key('m');
  ok(at('menuTab') === 'status' && api.player.level === 1 && at('storyRun.i') === 0, 'a hub or game key did something while the opening was up');

  // 3. a second click or a held key within a quarter second does not skip a card unread; after that Enter, Space and a click go on
  wait(100); at('storyNext()'); key('enter');
  ok(at('storyRun.i') === 0, 'the first card was skipped within 100 ms');
  wait(200); key('x'); key('shift'); key('enter', ', ctrlKey:true');
  ok(at('storyRun.i') === 0, 'a key other than Enter or Space moved the opening on');
  key('enter');
  ok(at('storyRun.i') === 1 && lines('story-line').join('|') === STORY.opening[1].join('|'), 'Enter did not show the second card');
  wait(300); key(' ');
  ok(at('storyRun.i') === 2, 'Space did not show the third card');
  for (let i = 3; i < STORY.opening.length; i++) { wait(300); at('storyNext()'); }
  ok(at('storyRun.i') === STORY.opening.length - 1, 'a click did not reach the last card');

  // 4. the last card says the name, and going on from it opens the hub with the opening marked as seen and saved
  const last = STORY.opening[STORY.opening.length - 1];
  ok(lines('story-line').join('|') === last.join('|').replace('{name}', 'Jinwoo'), `the last card shows "${lines('story-line').join('|')}"`);
  wait(300); key('enter');
  ok(at('storyRun') === null && !shown('story-overlay') && api.gameState === 'HUB', 'the opening did not end in the hub');
  ok(api.player.story.opening === true && saved().story.opening === true, 'the opening was not saved as seen');

  // 5. a name is shown exactly as typed, whatever is in it ($ followed by certain characters used to be rewritten)
  for (const name of ['Ca$$h', '$&', "A$'B", 'x$`y', '$$$', '{name}', 'Sung Jin-Woo']) {
    newHunter(name);
    ok(api.player.name === name, `the hunter is called "${api.player.name}", not "${name}"`);
    for (let i = 1; i < STORY.opening.length; i++) { wait(300); key('enter'); }
    const want = last.map(l => l.split('{name}').join(name)).join('|');
    ok(lines('story-line').join('|') === want, `the opening shows "${lines('story-line').join('|')}" to a hunter called "${name}", expected "${want}"`);
    wait(300); key('enter');
    ok(api.gameState === 'HUB', 'the opening did not end');
  }

  // 6. SKIP and Esc end the opening at once, and both count as seen
  newHunter('Skipper'); at('storyEnd()');
  ok(api.gameState === 'HUB' && api.player.story.opening === true && at('storyRun') === null, 'SKIP did not end the opening');
  newHunter('Escaper'); key('escape');
  ok(api.gameState === 'HUB' && saved().story.opening === true, 'Esc did not end the opening');

  // 7. a hunter who left during the opening sees it again; one who has seen it, or who played before the story existed, goes to the hub
  newHunter('Leaver'); title(); at('beginFromTitle()');
  ok(api.gameState === 'STORY' && at('!!storyRun') && api.player.name === 'Leaver', 'a hunter who left during the opening was not shown it again');
  key('escape'); title(); at('beginFromTitle()');
  ok(api.gameState === 'HUB' && at('storyRun') === null, 'the opening was shown a second time');
  { const d = saved(); delete d.story; d.level = 12; at(`localStorage.setItem(SAVE_KEY, ${JSON.stringify(JSON.stringify(d))})`); }
  title(); at('beginFromTitle()');
  ok(api.gameState === 'HUB' && api.player.story.opening === true, 'a hunter from before the story was given the opening');

  // 8. the first visit to a gate: its chapter card, and the gate does not start until the card is done
  newHunter('Walker'); key('escape');
  const e = GATES[0], se = STORY[e.id];
  at(`enterGate(${JSON.stringify(e.id)})`);
  ok(api.gameState === 'HUB' && api.dungeon === null && at('!!storyRun'), 'the first visit did not open with a chapter card');
  ok(lines('story-kicker').join() === `CHAPTER ${se.chapter}` && lines('story-title').join() === e.name && lines('story-rank').join() === `${e.rank}-RANK GATE`, 'the chapter card has the wrong heading');
  ok(lines('story-line').join('|') === se.lines.join('|'), 'the chapter card has the wrong lines');
  ok(saved().story.gates[e.id] === true, 'the chapter card was not saved as seen');
  at(`enterGate(${JSON.stringify(e.id)})`); wait(100); key('x');
  ok(api.dungeon === null, 'the gate started within 400 ms of the chapter card');
  wait(400); key('x'); // any key, once the card has been up for a moment
  ok(api.gameState === 'DUNGEON' && api.dungeon.gate.id === e.id && at('storyRun') === null && !shown('story-overlay'), 'a key did not start the gate from the chapter card');
  ok(waiting.every(t => t.fn !== at('storyEnd')), 'the chapter card left its timer running');

  // 9. the second visit starts at once; a chapter card left alone starts the gate by itself; Esc starts it too
  at('returnToHub()'); at(`enterGate(${JSON.stringify(e.id)})`);
  ok(api.gameState === 'DUNGEON' && at('storyRun') === null, 'the second visit showed the chapter card again');
  at('returnToHub()'); api.player.level = 10; at('enterGate("d_gate")');
  ok(api.gameState === 'HUB' && at('!!storyRun'), 'the D gate has no chapter card');
  wait(at('STORY_CHAPTER_MS') - 1);
  ok(api.gameState === 'HUB', 'the chapter card ended early');
  wait(1);
  ok(api.gameState === 'DUNGEON' && api.dungeon.gate.id === 'd_gate', 'a chapter card left alone did not start the gate');
  at('returnToHub()'); api.player.level = 25; at('enterGate("c_gate")'); key('escape');
  ok(api.gameState === 'DUNGEON' && api.dungeon.gate.id === 'c_gate', 'Esc on a chapter card did not start the gate');
  at('returnToHub()');

  // 10. a gate cleared before the story existed gets no card; a locked gate gets nothing at all
  api.player.level = 45; api.player.cleared.b_gate = 2; at('enterGate("b_gate")');
  ok(api.gameState === 'DUNGEON' && at('storyRun') === null, 'a gate already cleared showed a chapter card');
  at('returnToHub()'); at('enterGate("s_gate")');
  ok(api.gameState === 'HUB' && at('storyRun') === null && !api.player.story.gates.s_gate, 'a locked gate showed its chapter card');

  // 11. the closing line: on the first clear only, and gone on the next screen that has none
  const closing = () => el('victory-story').textContent;
  const clear = id => at(`startDungeon(GATE_DEFS.find(g => g.id === ${JSON.stringify(id)})); clearGate(makeEnemy(dungeon.gate.boss, 0, 0, { boss:true })); pendingExtraction = null; showVictory()`);
  clear('e_gate');
  ok(closing() === se.cleared && el('victory-story').style.display !== 'none', `the first clear shows "${closing()}"`);
  at('returnToHub()'); clear('e_gate');
  ok(closing() === '' && el('victory-story').style.display === 'none', 'the closing line was shown on the second clear');
  at('returnToHub()'); clear('d_gate');
  ok(closing() === STORY.d_gate.cleared, 'the D gate\'s first clear has no closing line');
  at('returnToHub()'); at('storyVictoryLine(RIFT)');
  ok(closing() === '' && el('victory-story').style.display === 'none', 'the rift\'s end screen kept the last closing line');

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL');
  console.error(err.stack);
  process.exit(1);
}
