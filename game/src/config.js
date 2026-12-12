// LAST LANTERN — every tuning number, colour and word the other modules share.
//
// Visual direction (committed, not generic dark-neon): a hand-painted labyrinth lit by one
// warm lantern. Deep ink-teal and stone for the dark, lantern gold for everything that is
// yours (the flame-child, the thread, the exit — the exit is ALWAYS gold, in every biome),
// and crimson reserved for the Hollow King alone, so red on screen always means danger.
// HUD text is warm cream on near-black ink-teal: #fff3d6 on #0a1411 is ~15:1, the muted
// #e3d3a8 is ~11:1 and the danger #ffb09a is ~9:1 — all comfortably past WCAG AA (4.5:1)
// even at small sizes and in a downscaled screenshot. Nothing in the HUD relies on colour
// alone: keys also carry shapes, the King also carries a crown and a distance counter.

/** The one-line scope strip shown on the cover, the HUD footer and the clear screen. */
export const COUNT_STRIP = '60 LEVELS · 5 BIOMES · 4 HUNTERS · 3 KEY COLOURS · ENDLESS SEEDS';

/** Shared palette. Biome colours live in BIOMES; these never change between biomes. */
export const PALETTE = {
  ink: '#0a1411', // page / HUD background, deep ink-teal near-black
  inkSoft: '#122019', // HUD panels and the map frame
  inkLine: '#2c463a', // panel borders, map grid
  cream: '#fff3d6', // primary HUD text on ink (~15:1)
  muted: '#e3d3a8', // secondary HUD text on ink (~11:1)
  gold: '#ffca55', // lantern gold: player, thread, exit, sparks
  goldBright: '#ffe9a8', // flame core / exit door highlight
  goldDeep: '#b97e1e', // gold shading, door frame
  king: '#e63950', // the Hollow King, and nothing else
  kingDark: '#7d1224', // King shading
  danger: '#ffb09a', // danger TEXT on ink (~9:1); king crimson is for shapes, not small text
  good: '#a8e6b0', // positive text on ink (light gained, level clear)
};

/**
 * The three key colours. Each key/door pair also has a shape, so colour is never the only
 * signal (colour-blind safe, and readable at screenshot thumbnail size).
 */
export const KEYS = [
  { id: 'verdigris', name: 'Verdigris key', color: '#3fd9b6', dark: '#14614f', shape: 'circle', symbol: '●' },
  { id: 'lapis', name: 'Lapis key', color: '#6ea8ff', dark: '#1d3f7d', shape: 'diamond', symbol: '◆' },
  { id: 'rose', name: 'Rose key', color: '#ff8fb3', dark: '#7d2445', shape: 'triangle', symbol: '▲' },
];

/**
 * Five biomes, twelve levels each. `wall` must read instantly against `floor` in a lit
 * corridor; `accent` is the biome's painted detail colour; `glow` tints the lantern light
 * as it falls on that biome's stone. The exit stays gold and the King stays crimson in all
 * five — only the labyrinth itself changes costume.
 */
export const BIOMES = [
  {
    id: 'catacombs',
    name: 'Catacombs',
    epithet: 'Bone shelves and cold stone',
    description: 'The dead were shelved here in rows. Learn the thread, the light and the King.',
    wall: '#47665a',
    wallEdge: '#6d8f7d',
    floor: '#182420',
    floorAlt: '#1e2e28',
    accent: '#d9c9a3',
    glow: '#ffca55',
    darkness: 0.82,
  },
  {
    id: 'flooded-vault',
    name: 'Flooded Vault',
    epithet: 'Water up to the thread',
    description: 'Drowned strongrooms. Patrols wade the corridors and bells carry over water.',
    wall: '#2e6472',
    wallEdge: '#4f93a3',
    floor: '#0e2831',
    floorAlt: '#12333f',
    accent: '#7fd4c1',
    glow: '#ffd97a',
    darkness: 0.85,
  },
  {
    id: 'ember-mines',
    name: 'Ember Mines',
    epithet: 'The mountain is still burning',
    description: 'Old diggings over a slow fire. Shortcuts ring bells, and bells wake hunters.',
    wall: '#7a4630',
    wallEdge: '#a06a45',
    floor: '#2a1a12',
    floorAlt: '#352016',
    accent: '#ff8c42',
    glow: '#ffb347',
    darkness: 0.84,
  },
  {
    id: 'thorn-court',
    name: 'Thorn Court',
    epithet: 'A garden that guards itself',
    description: 'A drowned palace garden gone to thorn. Hunters lean into junctions here.',
    wall: '#4a6b3a',
    wallEdge: '#6f9457',
    floor: '#1a2614',
    floorAlt: '#21301a',
    accent: '#e88bb0',
    glow: '#ffca55',
    darkness: 0.86,
  },
  {
    id: 'hollow-throne',
    name: 'The Hollow Throne',
    epithet: 'Where the King was crowned empty',
    description: 'Ash-violet stone and the throne room dark. Every hunter walks with the King.',
    wall: '#5d4d6e',
    wallEdge: '#84739a',
    floor: '#1d1826',
    floorAlt: '#251e31',
    accent: '#c9b8e8',
    glow: '#ffd97a',
    darkness: 0.88,
  },
];

/** The four hunter behaviours, in the order the game teaches them. */
export const HUNTER_TYPES = [
  { id: 'patrol', name: 'Patrol', description: 'Walks a fixed beat between dead ends.' },
  { id: 'junction-lean', name: 'Junction-lean', description: 'Waits at crossings, leaning toward your light.' },
  { id: 'trail-follow', name: 'Trail-follow', description: 'Smells the golden thread and follows it.' },
  { id: 'bell-seeker', name: 'Bell-seeker', description: 'Runs to any bell a key-door rings.' },
];

/** All gameplay tuning in one place. Times in seconds, distances in maze cells unless noted. */
export const TUNING = {
  // Logical canvas; the renderer scales this to the window, rules never depend on screen size.
  field: { width: 1280, height: 720 },
  step: 1 / 60, // fixed simulation step

  player: {
    speed: 5.6, // cells per second; a 41×41 solution is ~340 cells, so pace matters
    sprintMultiplier: 1.45,
    sprintLightCost: 0.6, // extra light-seconds burned per second of sprinting
    radius: 0.32, // cells, for wall collision
  },

  light: {
    // Light is vision and life: the radius shrinks as the timer runs down.
    maxRadiusCells: 5.2,
    minRadiusCells: 1.6,
    lowWarningSeconds: 10, // HUD timer turns danger-coloured below this
    sparkBonusSeconds: 3, // a spark in a dead end pays for the detour
    flareCostSeconds: 8, // [FLARE −8s] reveal the whole map briefly
    flareRevealSeconds: 3.5,
    cutCostSeconds: 15, // [CUT −15s] the King loses your trail, you lose the map home
    hunterTouchCostSeconds: 6, // a hunter's touch snuffs light, it does not end the run
    hunterTouchCooldownSeconds: 2.5,
  },

  king: {
    startDelaySeconds: 6, // grace before the King starts walking your thread
    speedCells: 4.0, // cells per second along your recorded trail; slower than you, relentless
    speedPerBiome: 0.25, // he quickens as you descend (5.0 cells/s at the throne)
    warnDistanceCells: 8, // HUD counter turns danger-coloured inside this
    catchDistanceCells: 0.55,
    cutSetbackCells: 14, // after a cut, he restarts this far behind your new thread
  },

  hunters: {
    patrolSpeed: 2.7,
    junctionLeanSpeed: 3.5,
    trailFollowSpeed: 3.8,
    bellSeekerSpeed: 4.4,
    senseRadiusCells: 4.5, // junction-lean wakes when your light reaches it
    bellRingRadiusCells: 99, // a rung bell is heard across the whole maze
  },

  scoring: {
    sparkPoints: 25,
    keyPoints: 40,
    bellPoints: 10, // ringing a bell is brave, and the game says so
    clearPoints: 200,
    lightSecondPoints: 5, // per second of light left at the exit
    starTwoLightFraction: 0.22, // finish with this much light left for the second star
    starThreeLightFraction: 0.4,
    starTwoStepRatio: 1.45, // or walk no more than this multiple of the solution
    starThreeStepRatio: 1.2,
  },

  map: {
    // The filling map panel: explored cells stay drawn, the rest is ink.
    panelWidth: 252,
    panelHeight: 252,
    exploredAlpha: 0.95,
    flareAlpha: 0.55,
  },

  audio: {
    masterGain: 0.5,
    heartbeatDistanceCells: 10, // the King's heartbeat fades in inside this
  },

  storageKey: 'last-lantern.progress.v1',
};

/** Type stacks: one display serif for titles, one humanist sans for HUD. No webfonts, ever. */
export const FONTS = {
  display: 'Georgia, "Iowan Old Style", "Times New Roman", serif',
  hud: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
};
