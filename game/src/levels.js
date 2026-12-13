// levels.js — the sixty-level campaign across five biomes, stars and score.
import { BIOMES } from './config.js';
export function levelDef(n){
  const biome = Math.min(4, Math.floor((n-1)/12));
  const within = (n-1)%12;
  const size = Math.min(41, 15 + Math.floor(within*1.4) + biome*3); // 15..41
  return {
    n, biome, biomeDef: BIOMES[biome],
    cols: size, rows: Math.max(13, size-2),
    light: 95 - biome*7 - within,               // seconds of lantern light
    hunters: Math.min(4, 1 + Math.floor((n-1)/9)),
    sparks: 4 + (n%4),
    keys: n<4 ? 0 : Math.min(3, 1+Math.floor((n-4)/14)),
    parSteps: size*size,
  };
}
export function starsFor(state){
  let s = 1;
  if(state.lightLeft >= state.level.light*0.3) s++;
  if(state.sparksGot >= Math.ceil(state.sparksTotal*0.6) && !state.cutUsed) s++;
  return s;
}
export function scoreFor(state){
  return Math.round(state.lightLeft*40 + state.sparksGot*250 +
    Math.max(0, state.level.parSteps-state.steps) + starsFor(state)*500);
}
