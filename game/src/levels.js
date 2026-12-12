// LAST LANTERN — the sixty levels. Five biomes of twelve, maze size climbing 15×15 to
// 41×41, hunters and key colours introduced one idea at a time and then combined. Every
// level is procedural from its seed, and any seed can be replayed or shared (?seed=…), so
// sixty levels is the campaign and endless seeds is the game after it.
//
// Difficulty comes from reasons, not just size: bigger mazes, less light per cell, more
// hunters of nastier kinds, and key-doors whose bells pull those hunters toward you.

import { BIOMES, KEYS, TUNING } from './config.js';

export const TOTAL_LEVELS = 60;
export const LEVELS_PER_BIOME = 12;

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

// Which hunters walk each biome, in teaching order. Counts grow within the biome.
const BIOME_HUNTERS = [
  ['patrol'], // Catacombs: one beat to learn
  ['patrol', 'bell-seeker'], // Flooded Vault: bells carry over water
  ['patrol', 'bell-seeker', 'trail-follow'], // Ember Mines: your thread betrays you
  ['junction-lean', 'trail-follow', 'bell-seeker'], // Thorn Court: crossings are watched
  ['patrol', 'junction-lean', 'trail-follow', 'bell-seeker'], // Hollow Throne: everyone
];

// Key colours per biome: none while you learn, then one, then two, then all three.
const BIOME_KEYS = [
  [],
  ['verdigris'],
  ['verdigris', 'lapis'],
  ['lapis', 'rose'],
  ['verdigris', 'lapis', 'rose'],
];

/** Odd maze size for a level: 15 at level 1, 41 at level 60, climbing evenly. */
export function sizeForLevel(n) {
  const t = (clampLevel(n) - 1) / (TOTAL_LEVELS - 1);
  return 15 + Math.round((t * 26) / 2) * 2;
}

function clampLevel(n) {
  return Math.min(TOTAL_LEVELS, Math.max(1, Math.round(n) || 1));
}

/**
 * The full definition of level n (1..60). `seedOverride` (including 0) replaces the
 * campaign seed for endless/shared-seed play; size, biome and hunters still come from n.
 * Returns { n, biomeIndex, biome, title, w, h, lightSeconds, hunterTypes, keyColours,
 * sparks, bells, seed, parSteps }.
 */
export function levelDef(n, seedOverride) {
  const level = clampLevel(n);
  const biomeIndex = Math.floor((level - 1) / LEVELS_PER_BIOME);
  const within = (level - 1) % LEVELS_PER_BIOME; // 0..11 inside the biome
  const biome = BIOMES[biomeIndex];
  const size = sizeForLevel(level);

  // Light budget: generous while learning, tighter per cell as the King quickens.
  // Measured, not guessed: with a farthest-cell exit the BFS solution runs about 8.4×
  // the maze width in cells (median over seeds at 15/21/29/41), so par is 8.4× width
  // and the slack multiplier is the room given for wrong turns, sparks and detours.
  // Seed variance is wide, so at runtime prefer lightForSolution() below, which scales
  // the budget to the actual generated maze; lightSeconds is the campaign-seed estimate.
  const parSteps = Math.round(size * 8.4);
  const walkSeconds = parSteps / TUNING.player.speed;
  const slack = 2.4 - biomeIndex * 0.18 - within * 0.02; // 2.40× early → ~1.46× at the throne
  const lightSeconds = Math.round(walkSeconds * slack + 15);

  // Hunters: the biome's roster, with a second copy of the earliest kind late in a biome
  // and a quiet first two levels of the whole game while the thread is taught.
  let hunterTypes = [];
  if (level > 2) {
    hunterTypes = BIOME_HUNTERS[biomeIndex].slice();
    if (within >= 8 && biomeIndex > 0) hunterTypes.push(BIOME_HUNTERS[biomeIndex][0]);
    if (level === TOTAL_LEVELS) hunterTypes.push('trail-follow'); // the throne room guard
  }

  const keyColours = BIOME_KEYS[biomeIndex].filter((id) => KEYS.some((k) => k.id === id));

  return {
    n: level,
    biomeIndex,
    biome,
    title: `${biome.name} ${ROMAN[within]}`,
    w: size,
    h: size,
    lightSeconds,
    hunterTypes,
    keyColours,
    sparks: 3 + biomeIndex + Math.floor(within / 4), // 3 early → 9 at the throne
    bells: keyColours.length, // one bell per key-door: every shortcut rings
    seed: seedOverride !== undefined && seedOverride !== null
      ? seedOverride >>> 0
      : (0x1a57 + level * 7919) >>> 0,
    parSteps,
  };
}

/**
 * The light budget for the maze actually generated: never less than the level's estimate,
 * and always enough to walk the true solution with the level's slack to spare. Seed
 * variance in solution length is wide (a 41×41 can run 250–700 cells), so the integrator
 * should call this with maze.solution.length and use the result as the run's lightSeconds
 * (and maze.solution.length itself as parSteps for starsFor).
 */
export function lightForSolution(def, solutionLength) {
  const slack = 2.4 - def.biomeIndex * 0.18 - ((def.n - 1) % LEVELS_PER_BIOME) * 0.02;
  const needed = (solutionLength / TUNING.player.speed) * slack + 15;
  return Math.round(Math.max(def.lightSeconds, needed));
}

/** All sixty level definitions, for the level-select map and the clear-screen strip. */
export function allLevels() {
  return Array.from({ length: TOTAL_LEVELS }, (_, i) => levelDef(i + 1));
}

/**
 * Stars for a finished run: 0 if the light died or the King caught you, 1 for reaching
 * the exit, 2 and 3 for finishing with light to spare or walking a clean line.
 * Accepts { cleared|won, lightLeft, lightSeconds, steps, parSteps } — lightSeconds and
 * parSteps may be omitted if lightFraction / stepRatio are given directly.
 */
export function starsFor(result) {
  if (!result || !(result.cleared ?? result.won)) return 0;
  const s = TUNING.scoring;
  const lightFraction = result.lightFraction ??
    (result.lightSeconds > 0 ? (result.lightLeft ?? 0) / result.lightSeconds : 0);
  const stepRatio = result.stepRatio ??
    (result.parSteps > 0 ? (result.steps ?? Infinity) / result.parSteps : Infinity);

  if (lightFraction >= s.starThreeLightFraction || stepRatio <= s.starThreeStepRatio) return 3;
  if (lightFraction >= s.starTwoLightFraction || stepRatio <= s.starTwoStepRatio) return 2;
  return 1;
}

/** Score for a finished run, from the same result shape starsFor accepts. */
export function scoreFor(result) {
  if (!result || !(result.cleared ?? result.won)) return 0;
  const s = TUNING.scoring;
  return Math.round(
    s.clearPoints +
      (result.sparksCollected ?? 0) * s.sparkPoints +
      (result.keysUsed ?? 0) * s.keyPoints +
      (result.bellsRung ?? 0) * s.bellPoints +
      Math.max(0, result.lightLeft ?? 0) * s.lightSecondPoints,
  );
}
