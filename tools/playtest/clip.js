'use strict';

// clip.js — records a short, smooth film of the robot player: the last room, the boss, and ARISE. Needs ffmpeg as well as what play.js needs.
//   node tools/playtest/clip.js out.mp4 [--device tablet-side] [--gate b_gate] [--level 45] [--seed 3] [--style skilled] [--seconds 60] [--scale 1] [--rooms 1]
// The page's clock is wound on one film frame at a time and each frame is photographed, so the film is smooth however slow the machine is.
// It therefore says nothing about frame rate, and it has no sound.

const { spawn } = require('child_process');
const { open, madeSave } = require('./play.js');
const a = process.argv.slice(2), flag = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i+1]; };
const out = a[0], FPS = 30, level = +flag('level', 45), max = +flag('seconds', 60)*FPS, back = +flag('rooms', 1); // rooms: how many chambers before the boss the film begins

(async () => {
  const army = [['Orc Raider', 'melee'], ['Orc Shaman', 'caster'], ['Goblin', 'melee'], ['Orc Chieftain', 'boss']].map(([name, kind]) => ({ name, nick:'', kind, damage:level, level, color:'#8844ff', size:14, grade:kind === 'boss' ? 'Marshal' : 'Knight' }));
  const g = await open({ device:flag('device', 'tablet-side'), seed:+flag('seed', 3), scale:+flag('scale', 1), every:1, save:madeSave(level, { shadows:army }) });
  await g.start(); await g.spend();
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', '23', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio:['pipe', 'inherit', 'inherit'] });
  let frames = 0, rolling = false, ending = -1;
  const run = g.wait;
  g.wait = async ms => { // every wait the player makes is filmed once the film is rolling
    if (!rolling) return run(ms);
    for (let left = ms; left > 0 && frames < max; left -= 1000/FPS) {
      await run(Math.round(1000/FPS*(frames+1)) - Math.round(1000/FPS*frames));
      await g.page.evaluate(ms => { for (const an of document.getAnimations()) { if (an.__at === undefined) { an.pause(); an.__at = 0; } an.__at += ms; const end = an.effect && an.effect.getComputedTiming().endTime; if (Number.isFinite(end) && an.__at >= end) an.finish(); else an.currentTime = an.__at; } }, 1000/FPS); // CSS animations keep the film's time, not the wall's
      const jpg = await g.page.screenshot({ type:'jpeg', quality:92 }); if (!ff.stdin.write(jpg)) await new Promise(ok => ff.stdin.once('drain', ok)); frames++;
    }
  };
  const r = await g.playGate({ stay:true, gate:flag('gate', 'b_gate'), style:flag('style', 'skilled'), onTick:async s => {
    if (!rolling && s.lock !== null && s.wave >= s.max - back && s.lock >= 0) { rolling = true; console.log('rolling at', s.t); }
    if (frames >= max) return 'stop';
  } });
  if (rolling && frames < max) await g.wait(2500);
  ff.stdin.end(); await new Promise(ok => ff.on('close', ok));
  console.log(JSON.stringify({ frames, seconds:+(frames/FPS).toFixed(1), end:r.end, grade:r.grade, stuck:r.stuck, errors:r.errors }));
  await g.close();
})().catch(e => { console.error(e); process.exit(1); });
