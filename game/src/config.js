// config.js — tuning, biomes and palette for LAST LANTERN v2.
export const W = 1280, H = 720;
export const BIOMES = [
  { name:'Catacombs',     wall:'#2e7d6b', wallTop:'#57c9a3', floorA:'#f2dfae', floorB:'#e8cf92', glow:'#ffd76a', sky:'#123332' },
  { name:'Flooded Vault', wall:'#2b6cb0', wallTop:'#63b3ed', floorA:'#cfe8f7', floorB:'#a9d3ee', glow:'#7ee0ff', sky:'#102a44' },
  { name:'Ember Mines',   wall:'#9c4221', wallTop:'#ed8936', floorA:'#fbd9a8', floorB:'#f0bd7e', glow:'#ffb347', sky:'#3a1c10' },
  { name:'Thorn Court',   wall:'#276749', wallTop:'#68d391', floorA:'#e6f4c5', floorB:'#cdeaa0', glow:'#d6ff7a', sky:'#17301d' },
  { name:'Hollow Throne', wall:'#553c9a', wallTop:'#9f7aea', floorA:'#e9ddff', floorB:'#cdb4f6', glow:'#e9b8ff', sky:'#241243' },
];
export const KEY_KINDS = [
  { id:'verdigris', color:'#14b8a6', shape:'circle', label:'Verdigris' },
  { id:'lapis',     color:'#3b82f6', shape:'diamond', label:'Lapis' },
  { id:'rose',      color:'#f43f5e', shape:'triangle', label:'Rose' },
];
export const HUNTER_KINDS = ['Warden','Bellwraith','Threadsniffer','Lantern Thief'];
export const COUNT_STRIP = '60 LEVELS · 5 BIOMES · 4 HUNTERS · 3 KEY COLOURS · ENDLESS SEEDS';
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const lerp=(a,b,t)=>a+(b-a)*t;
export function mulberry(seed){let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
