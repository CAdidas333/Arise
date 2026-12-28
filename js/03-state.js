'use strict';

// ================================================================
//  CANVAS + GAME STATE
// ================================================================
const canvas = $('gameCanvas');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  W = innerWidth; H = window.visualViewport ? Math.round(window.visualViewport.height) : innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  if (W*H*DPR*DPR > 3.6e6) DPR = Math.sqrt(3.6e6/(W*H)); // keep fill-rate sane on huge displays
  canvas.width = Math.round(W*DPR); canvas.height = Math.round(H*DPR);
}
addEventListener('resize', resize); resize();

let gameState = 'TITLE'; // TITLE | CREATE | STORY (the opening) | HUB | DUNGEON
let player = null, paused = false;
let viewYaw = 0; // camera turn in radians, set by the 3D view; 0 in the 2D game
let enemies = [], projectiles = [], particles = [], texts = [], rings = [], arcs = [], ghosts = [], bolts = [];
let telegraphs = [], orbs = [], remnants = [], rewardBoxes = [], spawnQueue = [], timers = [];
let camera = { x:0, y:0, shake:0, zoom:1, targetZoom:1, focus:null };
let dungeon = null, run = null;
let questProgress = { kills:0, damageTaken:0, gatesCleared:0 }, questDate = '';
let highScores = { bestLevel:0, bestCombo:0, totalKills:0, gatesCleared:0, bestGate:'-', bestFloor:0, damageTaken:0 };
let bonusQuestsUnlocked = false, allQuestsJustCompleted = false;
let comboCount = 0, comboTimer = 0;
let lastPlayerAttackTime = -99; // tracks when player last attacked (shadows only fight alongside you)
let legionTimer = 0;
const SHADOW_IDLE_TIMEOUT = 3, LEGION_DURATION = 12, STATIONARY_TIMEOUT = 10;
let lastMovePos = { x:0, y:0 }, lastMoveTime = 0;
let arenaW = 1400, arenaH = 1000; // expands during boss hunt
let gameTime = 0, clock = 0, hitStop = 0, timeScale = 1, slowT = 0;
let screenFlash = { alpha:0, color:'#fff' }, vignetteIntensity = 0.15;
let pendingExtraction = null, extractTries = 0;
let menuTab = 'status';
const moveDir = { x:0, y:0 };

const today = () => new Date().toDateString();
const tr = id => (player && player.tree[id]) || 0;   // skill-tree rank
const bn = id => (run && run.boons[id]) || 0;         // run-boon stacks
// run fn after `sec` — game time by default, wall-clock when real=true
const after = (sec, fn, real = false) => timers.push({ t:sec, fn, real });

// ================================================================
//  SAVE / LOAD
// ================================================================
let lastSave = null; // the save as this page last read or wrote it
let saveWarned = false;
function saveGame() {
  if (!player) return;
  const d = {
    v:VERSION, spv:2, name:player.name, level:player.level, xp:player.xp, rank:player.rank,
    stats:{...player.stats}, statPoints:player.statPoints, skillPoints:player.skillPoints, tree:{...player.tree},
    weapon:player.weapon, gold:player.gold, potions:player.potions, cleared:{...player.cleared},
    titles:[...player.titles], title:player.title, hue:player.hue, feats:{...player.feats}, slain:{...player.slain}, runs:player.runs.slice(0, 10),
    rift:!!player.rift, rifts:player.rifts|0, riftSeen:!!player.riftSeen,
    gear:{...player.gear}, bag:[...player.bag], story:{ opening:!!player.story.opening, gates:{...player.story.gates}, arose:!!player.story.arose },
    shadows:player.shadows.map(s => ({ name:s.name, nick:s.nick || '', kind:s.kind, damage:s.damage, level:s.level, color:s.color, size:s.size, grade:s.grade })), // the names the player gave them are saved with the army
    questProgress:{...questProgress}, questDate, highScores:{...highScores},
    questsCompleted:DAILY_QUESTS.filter(q => q.completed).map(q => q.id),
    bonusCompleted:BONUS_QUESTS.filter(q => q.completed).map(q => q.id), bonusQuestsUnlocked,
    settings:{...settings},
  };
  try { const raw = JSON.stringify(d); localStorage.setItem(SAVE_KEY, raw); lastSave = raw; }
  catch (e) { // storage full or blocked: say so once, where the player can see it (the opening would cover it, and the hub menu covers toasts)
    if (!saveWarned && (gameState === 'HUB' || gameState === 'DUNGEON')) { saveWarned = true; systemPop('WARNING', 'NOT SAVING', 'THIS BROWSER IS NOT KEEPING YOUR PROGRESS', 'violet'); }
  }
}
// An endless climb left early still counts the floors it cleared. While a boss is still falling (state 'dying') it is already beaten: its floor, or its gate, counts too
function keepFloor() {
  if (!dungeon) return;
  const won = dungeon.state === 'dying';
  if (dungeon.endless) highScores.bestFloor = Math.max(highScores.bestFloor, dungeon.wave - (won ? 0 : 1));
  else if (won && !dungeon.counted) { dungeon.counted = true; countClear(); } // the page may come back after all: clearGate then does not count it again
}
// The page is hidden or left (a locked phone, a closed tab, a reload, the 2D/3D switch): keep what was earned since the last save.
// Not before the hunter is loaded, and not when another tab or the other view has saved since: this page's hunter is then the older one.
function saveOnLeave() {
  if (!player || gameState === 'TITLE' || gameState === 'CREATE') return;
  try { if (localStorage.getItem(SAVE_KEY) !== lastSave) return; } catch (e) { return; }
  keepFloor(); saveGame();
}

function readSave() { try { const raw = lastSave = localStorage.getItem(SAVE_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
function hasSave() { return !!readSave(); }

function loadGame() {
  const d = readSave();
  if (!d || typeof d !== 'object' || !d.name) return false;
  // A damaged or hand-edited save must still load: every field is read as what it should be, and anything else falls back to a safe value
  const list = v => Array.isArray(v) ? v : [], obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k); // 'constructor' and the like are not names the game knows
  const whole = (v, lo = 0, hi = 1e9) => { const n = Math.floor(+v); return Number.isFinite(n) ? clamp(n, lo, hi) : lo; }; // a whole number in range; anything that is not a number counts as the lowest
  player = createPlayer(String(d.name).trim().slice(0, 16) || 'Hunter'); // the name box allows 16 letters, and never a blank
  player.level = whole(d.level, 1); player.rank = rankFor(player.level);
  const okColor = c => /^#[0-9a-f]{3,8}$/i.test(c) ? c : COLORS.accent; // saved strings end up in markup — keep them inert
  const st = obj(d.stats);
  for (const k in player.stats) { const n = Math.floor(+st[k]); if (Number.isFinite(n) && n >= 1) player.stats[k] = Math.min(n, 1e6); } // only the five stats, as whole numbers; a bad one keeps its starting value
  player.statPoints = whole(d.statPoints); player.gold = whole(d.gold, 0, 1e15);
  player.xpToNext = xpNeed(player.level);
  const bossNames = GATE_DEFS.map(g => g.boss.name);
  player.shadows = list(d.shadows).filter(s => s && typeof s === 'object').slice(0, 40).map(s => ({ name:String(s.name).slice(0, 40), nick:cleanNick(s.nick),
    kind:['melee','ranged','charger','bomber','brute','caster','boss'].includes(s.kind) ? s.kind : shadowKindFor(s.name),
    damage:+s.damage > 0 && +s.damage < 1e9 ? +s.damage : 5, level:whole(s.level, 1), color:okColor(s.color), size:+s.size > 0 && +s.size < 200 ? +s.size : 14,
    grade:own(GRADE_COLOR, s.grade) ? s.grade : (bossNames.includes(s.name) ? 'Marshal' : 'Soldier'), x:0, y:0, active:false, attackCd:0, animT:rand(0,9), facing:{ x:1, y:0 } }));
  if (d.v >= 17) {
    player.xp = whole(d.xp); player.skillPoints = whole(d.skillPoints);
    for (const id in obj(d.tree)) if (own(NODE, id)) player.tree[id] = clamp(d.tree[id]|0, 0, NODE[id].max);
    // Saves from before skill points were slowed to one per 2 levels: refund everything at the new rate
    const allowed = Math.floor(player.level/2), spent = Object.values(player.tree).reduce((a, b) => a + b, 0);
    if ((d.spv|0) < 2 && spent + player.skillPoints > allowed) {
      player.tree = {}; player.skillPoints = allowed;
      toast('SKILL TREE REBALANCED — 1 POINT PER 2 LEVELS. YOUR POINTS WERE REFUNDED.', 'purple', 6000);
    }
    player.weapon = clamp(d.weapon|0, 0, WEAPONS.length-1); player.potions = whole(d.potions);
    const cl = obj(d.cleared); // gate clears: only the gates the game has, as whole counts
    for (const g of GATE_DEFS) { const n = whole(cl[g.id]); if (n > 0) player.cleared[g.id] = n; }
    // Gear: a save from before gear has none, and anything that is not a clean item is dropped
    const gr = obj(d.gear);
    for (const s of GEAR_SLOTS) { const it = cleanGear(gr[s]); player.gear[s] = it && it.slot === s ? it : null; }
    player.bag = (Array.isArray(d.bag) ? d.bag.slice(0, 4*BAG_MAX) : []).map(cleanGear).filter(Boolean).slice(0, BAG_MAX);
  } else {
    // V16 save: the old XP curve was exponential, so re-seat XP on the new one and grant the skill points those levels would have earned
    player.xp = 0; player.skillPoints = Math.floor(player.level/2); player.potions = 2;
    toast(`SAVE UPGRADED TO V17 — ${player.skillPoints} SKILL POINTS GRANTED`, 'purple', 5000);
  }
  // Story: what has been shown. No field (a save from before the story) means nothing seen, but a hunter who has already played is not given the opening
  const sd = d.story && typeof d.story === 'object' ? d.story : {};
  player.story.opening = sd.opening === true || player.level > 1 || GATE_DEFS.some(g => player.cleared[g.id]);
  for (const g of GATE_DEFS) if (sd.gates && sd.gates[g.id] === true) player.story.gates[g.id] = true;
  player.story.arose = sd.arose === true;
  const set = obj(d.settings); // only the settings the game has; a volume is a number from 0 to 1 (anything else would stop the sound engine starting)
  for (const k in settings) if (typeof set[k] === typeof settings[k]) settings[k] = set[k]; // a list or a number where a word belongs is ignored
  for (const k of ['music', 'sfx']) settings[k] = Number.isFinite(settings[k]) ? clamp(settings[k], 0, 1) : k === 'music' ? 0.4 : 0.6;
  if (!AIM_MODES.includes(settings.aim)) settings.aim = 'auto';
  if (settings.hunter !== 'classic') settings.hunter = 'new';
  if (!Object.prototype.hasOwnProperty.call(SHAKE_SCALE, settings.shake)) settings.shake = 'full'; // bad or missing shake setting defaults to full
  if (!Object.prototype.hasOwnProperty.call(FLASH_SCALE, settings.flashes)) settings.flashes = 'full'; // bad or missing screen flash setting defaults to full
  if (settings.numbers !== 'off') settings.numbers = 'on'; // damage numbers default on
  if (settings.rumble !== 'off') settings.rumble = 'on'; // controller rumble default on
  settings.view = set.view === 'shoulder' ? 'shoulder' : 'high'; // the 3D view's camera: from above unless the save says the shoulder one
  const hs = obj(d.highScores), qp = obj(d.questProgress); // records and quest counts are shown in the menu: whole numbers only, and the best gate is a rank or '-'
  for (const k in highScores) if (k !== 'bestGate') highScores[k] = whole(hs[k]);
  highScores.bestGate = RANKS.includes(hs.bestGate) ? hs.bestGate : '-';
  questProgress = { kills:whole(qp.kills), damageTaken:whole(qp.damageTaken), gatesCleared:whole(qp.gatesCleared) };
  questDate = typeof d.questDate === 'string' ? d.questDate : '';
  DAILY_QUESTS.concat(BONUS_QUESTS).forEach(q => { q.completed = false; }); // the quest marks are the save's, not whatever an earlier load left behind
  list(d.questsCompleted).forEach(id => { const q = DAILY_QUESTS.find(x => x.id === id); if (q) q.completed = true; });
  list(d.bonusCompleted).forEach(id => { const q = BONUS_QUESTS.find(x => x.id === id); if (q) q.completed = true; });
  bonusQuestsUnlocked = !!d.bonusQuestsUnlocked;
  allQuestsJustCompleted = BONUS_QUESTS.every(q => q.completed);
  const knownTitles = new Set(TITLES.map(t => t.id));
  player.titles = [...new Set((Array.isArray(d.titles) ? d.titles : []).filter(id => knownTitles.has(id)))];
  const f = d.feats && typeof d.feats === 'object' ? d.feats : {};
  player.feats = { perfects:Math.max(0, f.perfects|0), boxes:Math.max(0, f.boxes|0), flawless:Math.max(0, f.flawless|0) };
  player.title = player.titles.includes(d.title) ? d.title : '';
  player.hue = player.titles.includes(d.hue) ? d.hue : ''; // worn glow colour: kept only if the hunter has earned that title
  // The Hunter's Record: only names the game knows, never a count under 0 (a save from before the Record has none)
  const known = recordNames(), sl = d.slain && typeof d.slain === 'object' ? d.slain : {};
  for (const k in sl) if (known.has(k)) player.slain[k] = Math.max(0, sl[k]|0);
  // Recent runs: only well-formed rows, whole numbers, at most 10 (a save from before has none)
  const n0 = x => Math.max(0, x|0), gid = id => GATE_DEFS.some(g => g.id === id);
  player.runs = [];
  for (const r of Array.isArray(d.runs) ? d.runs : []) {
    if (player.runs.length >= 10) break;
    if (!r || typeof r !== 'object' || !['gate', 'rift', 'fell'].includes(r.t)) continue;
    if (r.t !== 'rift' && !gid(r.id)) continue;
    if (r.t !== 'fell' && !['S', 'A', 'B', 'C'].includes(r.grade)) continue;
    player.runs.push(r.t === 'gate' ? { t:'gate', id:r.id, grade:r.grade, time:n0(r.time), kills:n0(r.kills) }
      : r.t === 'rift' ? { t:'rift', grade:r.grade, caught:n0(r.caught), total:n0(r.total) }
      : { t:'fell', id:r.id, endless:r.endless === true, wave:n0(r.wave), max:n0(r.max), kills:n0(r.kills) });
  }
  // The Gilded Rift: a save from before it has none open and none entered
  player.rift = d.rift === true; player.rifts = Math.max(0, d.rifts|0); player.riftSeen = d.riftSeen === true || player.rifts > 0;
  checkDailyReset();
  recalcPlayer(player); player.hp = player.maxHp; player.mp = player.maxMp;
  const past = checkTitles(true); if (past) toast(`THE SYSTEM GRANTS ${past} TITLE${past > 1 ? 'S' : ''} FOR PAST DEEDS`, 'purple', 4500);
  return true;
}

// Daily quests really are daily now
function checkDailyReset() {
  if (questDate === today()) return;
  questDate = today();
  questProgress = { kills:0, damageTaken:0, gatesCleared:0 };
  DAILY_QUESTS.forEach(q => { q.completed = false; });
}

// ================================================================
//  TOAST NOTIFICATIONS
// ================================================================
function toast(text, style = 'blue', duration = 2000, isStreak = false) {
  const box = $('toast-container');
  const cap = isMobile ? 2 : 4; // on a phone a tall stack of pop-ups covers the fight
  while (box.children.length >= cap) box.firstChild.remove();
  const el = document.createElement('div');
  el.className = `toast ${style}` + (isStreak ? ' streak' : '');
  el.textContent = text;
  box.appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity 0.5s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 500); }, duration);
}

// ================================================================
//  INPUT
// ================================================================
const keys = {};
const mouse = { x:W/2, y:H/2, down:false, moved:false, lastMove:-99, ax:0, ay:0 };
let touchAttack = false;
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT' && (e.target.type || 'text') === 'text') { if (e.key === 'Enter') onKey('enter', e); return; } // a text box takes its own keys (only Enter goes on to the game); a volume slider does not, so movement keeps working after one is touched
  const k = e.key.toLowerCase(); if (e.repeat && k !== 'tab') { if (k === ' ') e.preventDefault(); return; } keys[k] = true; onKey(k, e);
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; });
addEventListener('mousemove', e => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true;
  // only a deliberate move counts as aiming — a trackpad click that jitters a few pixels does not
  if (Math.hypot(mouse.x-mouse.ax, mouse.y-mouse.ay) > 14) { mouse.ax = mouse.x; mouse.ay = mouse.y; mouse.lastMove = clock; }
});
addEventListener('mousedown', e => {
  initAudio();
  if (e.target !== canvas || gameState !== 'DUNGEON') return;
  if (e.button === 2) { if (!window.view3D) dodge(); return; }
  mouse.down = true; useSkill(SKILL.slash);
});
addEventListener('mouseup', () => { mouse.down = false; });
addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden && gameState === 'DUNGEON' && !paused && dungeon && dungeon.state === 'fight') togglePause(); if (document.hidden) { touchAttack = false; saveOnLeave(); } }); // no finger is on a page that is out of sight
addEventListener('pagehide', saveOnLeave);
addEventListener('pageshow', e => { try { if (e.persisted && localStorage.getItem(SAVE_KEY) !== lastSave) location.reload(); } catch (x) {} }); // browser Back can bring this page back alive, old hunter and all: if the other view has saved since, start again from the newer save

// --- MOBILE TOUCH CONTROLS ---
// An iPad reports itself as a Mac and is 1180 to 1366 wide held sideways, so it is caught by its touch screen being the main pointer.
// ?touch=1 in the address forces the touch layout, to test it on a desktop browser.
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || ('ontouchstart' in window && innerWidth < 1024)
  || (navigator.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches) || /[?&]touch=1/.test(location.search);
const touchJoystick = { active:false, dx:0, dy:0 };
const padMove = { active:false, dx:0, dy:0 }; // left stick: the pad walks the hunter exactly like the touch stick
const padLook = { x:0, y:0 }; // right stick: turns the 3D view's camera (3d/render3d.js reads it); the 2D game has nothing to turn
let padAttack = false; // A is held down: keep attacking
addEventListener('gamepadconnected', () => toast('CONTROLLER CONNECTED', 'blue', 2000)); // a pad was switched on

// One entry point for every action button, on any device
function act(a) {
  if (gameState !== 'DUNGEON' || !player || paused) return;
  if (a === 'dodge') dodge();
  else if (a === 'potion') usePotion();
  else if (a === 'arise') tryArise();
  else if (SKILL[a]) useSkill(SKILL[a]);
}

if (isMobile) {
  document.body.classList.add('touch'); // bigger tap targets (index.html, `.touch` rules)
  document.body.style.cursor = 'default';
  document.body.style.height = '100dvh';
  const tc = $('touch-controls'); tc.style.display = 'block'; tc.style.height = '100dvh';
  addEventListener('orientationchange', () => setTimeout(resize, 200));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);

  // Prevent scrolling/zooming EXCEPT inside menus and overlays
  document.addEventListener('touchmove', e => {
    if (!e.target.closest || !e.target.closest('#system-menu, #extraction-overlay, #victory-overlay, #death-overlay, #name-screen, #title-screen, #boon-overlay, #pause-overlay')) e.preventDefault();
  }, { passive:false });

  const jZone = $('joystick-zone'), jThumb = $('joystick-thumb'), jBase = $('joystick-base');
  jThumb.style.cssText += 'left:50%;top:50%;bottom:auto;';
  const setThumb = (x, y) => { jThumb.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`; };
  let jCenter = { x:0, y:0 }, jTouchId = null;
  const jMove = touch => {
    const dx = touch.clientX - jCenter.x, dy = touch.clientY - jCenter.y, d = Math.hypot(dx, dy), maxR = 45;
    const cd = Math.min(d, maxR), nx = d > 0 ? dx/d : 0, ny = d > 0 ? dy/d : 0;
    setThumb(nx*cd, ny*cd);
    touchJoystick.active = true; touchJoystick.dx = nx*(cd/maxR); touchJoystick.dy = ny*(cd/maxR);
  };
  jZone.addEventListener('touchstart', e => {
    e.preventDefault(); initAudio();
    if (jTouchId !== null) for (const t of e.touches) if (t.identifier === jTouchId) return; // the first finger is still on the stick: a second one, or a palm, does not take it
    const touch = e.changedTouches[0], rect = jBase.getBoundingClientRect();
    jCenter = { x:rect.left + rect.width/2, y:rect.top + rect.height/2 };
    jTouchId = touch.identifier; jMove(touch);
  }, { passive:false });
  document.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (jTouchId === null && jZone.contains(t.target)) jTouchId = t.identifier; // the first finger has lifted and another one still on the stick moves: it takes over (a palm lying still never does)
      if (t.identifier === jTouchId) jMove(t);
    }
  }, { passive:false });
  const jEnd = e => { for (const t of e.changedTouches) if (t.identifier === jTouchId) { jTouchId = null; touchJoystick.active = false; touchJoystick.dx = touchJoystick.dy = 0; setThumb(0, 0); } };
  document.addEventListener('touchend', jEnd); document.addEventListener('touchcancel', jEnd);

  const btnMap = { 'tbtn-attack':'slash', 'tbtn-2':'dash_strike', 'tbtn-3':'shadow_strike', 'tbtn-4':'rulers', 'tbtn-5':'legion', 'tbtn-ult':'ult', 'tbtn-dodge':'dodge', 'tbtn-potion':'potion', 'tbtn-arise':'arise' };
  Object.entries(btnMap).forEach(([id, a]) => {
    $(id).addEventListener('touchstart', e => { e.preventDefault(); initAudio(); act(a); if (a === 'slash') touchAttack = true; }, { passive:false });
  });
  const atkEnd = () => { touchAttack = false; };
  $('tbtn-attack').addEventListener('touchend', atkEnd); $('tbtn-attack').addEventListener('touchcancel', atkEnd);
  $('pause-btn').addEventListener('touchstart', e => { e.preventDefault(); togglePause(); }, { passive:false });
}
