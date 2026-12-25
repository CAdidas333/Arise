'use strict';

// Houston's rule (D-0598): with Screen flashes OFF the sword cut gives off no more light than the thin arc it replaced (LOW is held to it too).
// Light is area x opacity x luminance, summed over the cut's life and the freeze when a blow lands, from the 2D shapes; pixels that clip at white are not modelled.
// Run: node tools/test_sword_light.js   (prints PASS <number of cases checked>)
const vm=require('vm'),{createGame}=require('./lib/headless.js'); const {ctx}=createGame(); const at=s=>vm.runInContext(s,ctx);
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2];};
// The arc as it was drawn until 2026-12-25 (three strokes with round ends)
const oldL=(a,p)=>{const al=1-p,sw=a.span*Math.min(1,p*2.4),f=(r,w,al,c)=>(sw*a.r*r*w+Math.PI*w*w/4)*al*lum(c); return f(.76,a.w*1.7,al*.35,a.color)+f(.86,a.w*(1-p)+1,al*.9,a.color)+f(.92,a.w*(1-p)*.35+1,al,'#ffffff');};
const cutShape=at('cutShape'),cw=at('cutWidth'),set=at('v=>{settings.flashes=v}');
const newL=(a,p)=>{const s=cutShape({...a,t:p*a.dur}),N=400;let L=0;for(const l of s.layers){let A=0;for(let i=0;i<N;i++){const t=l.thick*cw((i+.5)/N);A+=(a.r*t-t*t/2)*Math.abs(s.sweep)/N;}L+=A*l.alpha*lum(l.color);}return L;};
const arcs={plain:[{a:0,r:90,span:Math.PI*.85,dir:1,dur:.17,w:18,hero:1},.03],finisher:[{a:0,r:124,span:Math.PI*1.3,dir:1,dur:.26,w:30,hero:2},.07],'shadow strike':[{a:0,r:80,span:2.6,dir:1,dur:.2,w:24,hero:1},.07]};
let checked=0;
for(const [n,[a,fz]] of Object.entries(arcs)) for(const col of n==='shadow strike'?[at('COLORS.accent')]:[...at('WEAPONS.map(w=>w.color)'),'#bb66ff']){a.color=col;
  const life=f=>{let s=0,pk=0;const N=200;for(let i=0;i<N;i++){const v=f(a,(i+.5)/N);s+=v*a.dur/N;pk=Math.max(pk,v);}return [s+fz*f(a,1/60/a.dur),pk];};
  const o=life(oldL);
  for(const m of ['low','off']){set(m);const v=life(newL);
    for(const k of [0,1]){checked++;if(!(v[k]<=o[k])){console.error(`FAIL: ${n} ${col} at ${m}: ${k?'peak':'total'} light is ${(v[k]/o[k]).toFixed(2)} of the old arc`);process.exit(1);}}}
}
console.log('PASS '+checked);
