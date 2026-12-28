'use strict';

// look3d.js — every number that decides how the 3D page looks, in one table. Tune the look here; the code that reads it is in stone3d.js, light3d.js,
// post3d.js and render3d.js. Colours are written as they look on screen (sRGB); three.js turns them into light (linear) by itself.
THREE.ColorManagement.legacyMode = false; // before the first colour is made: r149's old name for "hex colours are sRGB"

const LOOK3D = {
  // ---- The same in every gate ----
  all: {
    stone: 1024,           // width of a wall texture on HIGH, in pixels (LOW takes half)
    lights: 8,             // how many torches near the hunter are real lights on HIGH. Fixed: a changing count would recompile every shader
    lightFade: 3.2,        // how fast a light moves to a nearer torch (share a second)
    flicker: 0.14,         // how much a torch wavers, 0 to 1
    torchHigh: 52,         // how high a flame stands above the floor
    torchReach: 340,       // how far a real torch light reaches
    roofPower: 1.1,        // strength of the real light under a shaft from the roof
    roofBake: 0.55,        // and of its painted-in light on the floor
    bakeReach: 330,        // how far a torch's painted-in glow reaches on stone (both settings)
    shadowBox: 560,        // half the side of the square round the hunter in which figures cast shadows
    shadowMap: 2048,       // shadow picture size; shadowBox * 2 / this is the size of one shadow pixel
    shadowSoft: 2.2,       // softness of the shadow edge
    shadowBias: -0.0006, shadowNormalBias: 1.6, // against speckle on lit faces, and against shadows that part from the feet
    keyDir: [-0.62, 1, 0.5], // where the shadow-casting light comes from
    hunter: { power: 1.25, reach: 230, high: 34 }, // the small light the hunter carries
    blob: { high: 0.62, low: 0.8 }, // darkness of the soft disc under every figure (HIGH has real shadows as well)
    bloomAt: 1.0,          // light brighter than this glows; painted warnings are never brighter than 1, so they never do
    bloomKnee: 0.35,       // how softly the glow begins
    bloomCalm: 0.25,       // the least bloom left when Screen flashes is OFF
    flame: 5.5,            // brightness of a torch flame (over bloomAt, so it glows)
    lowFlame: 1.5,         // LOW has no glow to spread a flame's light, so there it keeps its colour instead of burning white
    halo: 0.5,             // the soft ball of light round a flame
    shaft: 0.13,          // strength of a shaft of light from the roof
    shine: 0.4,            // the most a wet or polished floor can shine
    dust: 0.55,            // brightness of the drifting dust (HIGH)
    dustCount: 420,
    rim: 0.85,             // the light that edges every figure
    pixels: 4.4e6,         // HIGH draws at most this many pixels a frame and enlarges the rest (a 2x laptop screen is over 5 million)
    mirror: 0.9,           // how strongly steel, gold and cloth mirror the hall round them (HIGH)
    edge: 2.4,             // the line of light down each of the hunter's blades (over bloomAt, so it glows)
    hunterGlow: 1.7,       // the lit seam of his vest
    shot: 2.2,             // brightness of a flying shot
    lowBake: 1.9,          // LOW has no real torches, so the painted-in glow is this much stronger
    lowKey: 1.15,          // and the main light this much stronger
    lowFloor: 0.7,         // LOW's floor is this much darker, so that every warning stands out at least as well as on the old page
    far: { high: [560, 1700], shoulder: [330, 1650] }, // where the fog starts and is complete, for each camera
  },
  // ---- One entry a gate ----
  // torch: flame and pool colour. torchPower: strength of the real lights. bake: strength of the painted-in glow. key, keyPower: the shadow-casting light.
  // reach (left out: 1): how far torchlight carries, painted-in and real. ambient, ambientPower: light in the deepest shade. shaft: colour of the light from the roof. fog: colour of the far dark. sky: [low, high] behind the walls. exposure: whole picture.
  // bloom: strength of the glow. rim: edge colour on figures. stone: tint on the walls. stoneGain, floorGain: how light the stone is. rough: [wall, floor] 0 mirror to 1 chalk.
  // wallLift: light added to the deepest shade of walls and columns only. gilt: colour of the gilded course at the foot of walls and columns. glint: how far bright specks in the floor's picture are held back, 0 to 1. foot: how light the foot of a wall is.
  // floor (left out: none): tint on the floor's picture. relief: [wall, floor] depth of the stone's normal map. hot: glow of the burning cracks in the floor (they must stay darker than a warning). grade: { sat, contrast, lift, gain } lift tints the darks, gain the lights.
  e_gate: { torch: '#ffd9a2', torchPower: 2.3, bake: 1.0, key: '#c8d2d0', keyPower: 0.8, ambient: '#70777a', ambientPower: 0.34, shaft: '#e2ecc4', fog: '#0b120f', sky: ['#15211b', '#030504'], exposure: 1.0,
    bloom: 0.75, rim: '#d8ecd0', stone: '#ffffff', stoneGain: 1.35, floorGain: 2.18, rough: [0.95, 0.9], relief: [1.2, 1.2], hot: 0, wallLift: 0.08, grade: { sat: 1.0, contrast: 1.06, lift: [0.001, 0.003, 0.003], gain: [1.0, 1.01, 0.99] } },
  d_gate: { torch: '#ff9a3c', torchPower: 2.7, bake: 1.0, key: '#b9c4e8', keyPower: 0.95, ambient: '#6a6078', ambientPower: 0.34, shaft: '#ffc592', fog: '#1c100a', sky: ['#33190b', '#080405'], exposure: 1.0,
    bloom: 0.75, rim: '#ffc080', stone: '#ffffff', stoneGain: 1.5, floorGain: 3.0, rough: [0.95, 0.85], relief: [1.3, 1.3], hot: 0, wallLift: 0.1, grade: { sat: 1.06, contrast: 1.07, lift: [0.004, 0.002, 0.008], gain: [1.04, 1.0, 0.95] } },
  c_gate: { torch: '#b487ff', torchPower: 2.8, reach: 0.72, bake: 1.1, key: '#e6e0d0', keyPower: 0.8, ambient: '#7d7a76', ambientPower: 0.34, shaft: '#c4a8ff', fog: '#0e0c16', sky: ['#1a1628', '#040307'], exposure: 1.02,
    bloom: 0.85, rim: '#b79cff', stone: '#ffffff', stoneGain: 1.25, floorGain: 2.42, rough: [0.9, 0.92], relief: [1.2, 1.05], hot: 0, wallLift: 0.08, grade: { sat: 1.02, contrast: 1.06, lift: [0.003, 0.002, 0.007], gain: [1.0, 0.995, 1.01] } },
  b_gate: { torch: '#ff9350', torchPower: 2.8, bake: 1.0, key: '#c4b4b4', keyPower: 0.7, ambient: '#74605f', ambientPower: 0.34, shaft: '#ffa468', fog: '#150b09', sky: ['#21100b', '#050303'], exposure: 1.0,
    bloom: 0.8, rim: '#ff9468', stone: '#ffffff', stoneGain: 1.7, floorGain: 2.75, rough: [0.85, 0.95], relief: [1.4, 0.7], hot: 0.62, wallLift: 0.45, grade: { sat: 1.05, contrast: 1.08, lift: [0.008, 0.001, 0.003], gain: [1.04, 0.98, 0.95] } },
  a_gate: { torch: '#ffb83c', torchPower: 2.7, bake: 1.05, key: '#c9d0ee', keyPower: 0.75, ambient: '#74685c', ambientPower: 0.34, shaft: '#ffe2a0', fog: '#1e1508', sky: ['#3a2709', '#080604'], exposure: 1.0,
    bloom: 0.85, rim: '#ffd888', stone: '#ffffff', stoneGain: 1.5, floorGain: 2.7, rough: [0.7, 0.88], relief: [1.2, 0.75], hot: 0, wallLift: 0.22, gilt: '#d89a2e', glint: 0.95, foot: 0.55, grade: { sat: 1.08, contrast: 1.07, lift: [0.005, 0.003, 0.004], gain: [1.05, 1.0, 0.93] } },
  s_gate: { torch: '#cbe5ff', torchPower: 2.6, bake: 1.0, key: '#faf6f0', keyPower: 0.8, ambient: '#9a9da6', ambientPower: 0.34, shaft: '#d8f0ff', fog: '#0c1420', sky: ['#182a40', '#03050a'], exposure: 1.0,
    bloom: 0.8, rim: '#bfe4ff', stone: '#ffffff', stoneGain: 0.76, floorGain: 1.16, rough: [0.5, 0.78], relief: [0.9, 1.0], hot: 0, wallLift: 0.06, floor: '#dce6ff', grade: { sat: 0.98, contrast: 1.06, lift: [0.001, 0.004, 0.012], gain: [0.99, 1.0, 1.03] } },
};
// The look of a gate; the Gilded Rift wears the Dragon's Lair (its floor names the file)
const lookOf = g => (g && (LOOK3D[g.id] || LOOK3D[g.floor])) || LOOK3D.c_gate;
