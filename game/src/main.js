// main.js — game state, level setup, screens and the main loop.
import { clamp, mulberry, KEY_KINDS } from './config.js';
import { generateMaze, bfsPath, farthestCell, deadEnds } from './maze-gen.js';
import { levelDef, starsFor, scoreFor } from './levels.js';
import { Thread } from './thread.js';
import { Hunter } from './hunters.js';
import { draw, VIEW, CELL } from './render.js';
import { bindInput, moveVector } from './input.js';
import { sfx } from './audio.js';
import { fmtTime } from './hud.js';

const params=new URLSearchParams(location.search);
const canvas=document.getElementById('game');
const ctx=canvas.getContext('2d');
const state={};
let keys={};

function setup(levelN, seed){
  const level=levelDef(levelN);
  const cells=generateMaze(level.cols, level.rows, seed*7919+levelN*104729);
  const start=cells[0][0];
  const exit=farthestCell(cells,start);
  const solution=bfsPath(cells,start,exit)||[start,exit];
  const rnd=mulberry(seed*31+levelN);
  const ends=deadEnds(cells).filter(c=>c!==start&&c!==exit)
    .sort(()=>rnd()-0.5);
  Object.assign(state,{
    level, seed, cells, exit, solution,
    player:{x:start.x+0.5,y:start.y+0.5},
    thread:new Thread(), kingActive:false, kingDelay:8,
    explored:cells.map(r=>r.map(()=>false)),
    lightLeft:level.light, lightRadius:5.2, steps:0, lastCell:'0,0',
    sparks:[], sparksGot:0, sparksTotal:level.sparks,
    keyItems:[], keysHeld:[], doors:[], hunters:[],
    flareT:0, cutUsed:false, hurtCd:0, toast:'', toastT:0,
    screen: params.get('shot')?'play':'title', paused:false,
    time:2.4, score:0, stars:0, reachedExit:false, lastBell:null,
    pointer:null, pointerDown:false, runTime:0,
    nextBiome: levelDef(Math.min(60,levelN+1)).biomeDef.name,
  });
  state.thread.record(state.player.x,state.player.y);
  for(let i=0;i<level.sparks;i++){
    const c=ends[i%Math.max(1,ends.length)]||cells[1][1];
    state.sparks.push({x:c.x+0.5,y:c.y+0.5,got:false});
  }
  // Key-doors sit ON the solution route; each key waits before its door.
  for(let i=0;i<level.keys;i++){
    const frac=0.35+i*0.22;
    const dc=solution[Math.floor(solution.length*frac)];
    const kc=solution[Math.max(1,Math.floor(solution.length*(frac-0.18)))];
    if(dc&&dc!==exit) state.doors.push({x:dc.x,y:dc.y,kind:KEY_KINDS[i].id,open:false});
    if(kc) state.keyItems.push({x:kc.x+0.5,y:kc.y+0.5,kind:KEY_KINDS[i].id,got:false});
  }
  for(let i=0;i<level.hunters;i++){
    const c=solution[Math.floor(solution.length*(0.45+i*0.14))]||exit;
    state.hunters.push(new Hunter(i,c));
  }
  state.doorBetween=(fx,fy,nx,ny)=>
    state.doors.find(d=>(d.x===nx&&d.y===ny)||(d.x===fx&&d.y===fy));
  state.screenToCell=(sx,sy)=>{
    const cam=state.cam||{x:0,y:0};
    return {x:cam.x+(sx-VIEW.x)/CELL, y:cam.y+(sy-VIEW.y)/CELL};
  };
  markExplored(state.player.x,state.player.y,2.4);
  updateMapPct();
}
function markExplored(x,y,r){
  const cols=state.cells[0].length, rows=state.cells.length;
  for(let cy=Math.max(0,Math.floor(y-r));cy<=Math.min(rows-1,Math.ceil(y+r));cy++)
    for(let cx=Math.max(0,Math.floor(x-r));cx<=Math.min(cols-1,Math.ceil(x+r));cx++)
      if(Math.hypot(cx+0.5-x,cy+0.5-y)<=r) state.explored[cy][cx]=true;
}
function updateMapPct(){
  let n=0,t=0;
  for(const row of state.explored) for(const v of row){t++;if(v)n++;}
  state.mapPct=n/t;
}
function canEnter(fx,fy,tx,ty){
  const cells=state.cells;
  if(tx<0||ty<0||tx>=cells[0].length||ty>=cells.length) return false;
  if(tx===fx&&ty===fy) return true;
  const dir=tx>fx?1:tx<fx?3:ty>fy?2:0;
  if(cells[fy][fx].walls[dir]) return false;
  const door=state.doors.find(d=>d.x===tx&&d.y===ty&&!d.open);
  if(door){
    if(state.keysHeld.includes(door.kind)){
      door.open=true; state.lastBell=cells[ty][tx];
      state.toast='Bell rung! Hunters heard that door.';
      state.toastT=2.4; sfx.bell();
      return true;
    }
    state.toast='Locked — find the '+door.kind+' key.';
    state.toastT=1.6;
    return false;
  }
  return true;
}
function movePlayer(dt){
  const v=moveVector(keys,state);
  if(!v.moving) return;
  const speed=v.sprint?5.4:3.9;
  if(v.sprint) state.lightLeft=Math.max(0,state.lightLeft-dt*0.7);
  const r=0.27, p=state.player;
  const tryAxis=(nx,ny)=>{
    const fx=Math.floor(p.x), fy=Math.floor(p.y);
    const tx=Math.floor(nx+(nx>p.x?r:-r)), ty=Math.floor(ny+(ny>p.y?r:-r));
    if(canEnter(fx,fy,tx,fy)&&canEnter(fx,fy,fx,ty)) {p.x=nx;p.y=ny;}
    else if(canEnter(fx,fy,tx,fy)) p.x=nx;
    else if(canEnter(fx,fy,fx,ty)) p.y=ny;
  };
  tryAxis(p.x+v.x*speed*dt, p.y);
  tryAxis(p.x, p.y+v.y*speed*dt);
  p.x=clamp(p.x,r,state.cells[0].length-r);
  p.y=clamp(p.y,r,state.cells.length-r);
  const cellKey=Math.floor(p.x)+','+Math.floor(p.y);
  if(cellKey!==state.lastCell){state.lastCell=cellKey;state.steps++;}
  state.thread.record(p.x,p.y);
  markExplored(p.x,p.y,2.4); updateMapPct();
}
function pickups(){
  for(const s of state.sparks)
    if(!s.got&&Math.hypot(s.x-state.player.x,s.y-state.player.y)<0.55){
      s.got=true;state.sparksGot++;state.lightLeft+=3;
      state.toast='+3s light — spark gathered';state.toastT=1.6;sfx.spark();
    }
  for(const k of state.keyItems)
    if(!k.got&&Math.hypot(k.x-state.player.x,k.y-state.player.y)<0.55){
      k.got=true;state.keysHeld.push(k.kind);
      state.toast=k.kind[0].toUpperCase()+k.kind.slice(1)+' key taken — its door will ring';
      state.toastT=2.2;sfx.key();
    }
}
function update(dt){
  if(state.screen!=='play'||state.paused) return;
  state.time+=dt; state.runTime+=dt;
  state.toastT=Math.max(0,state.toastT-dt);
  state.hurtCd=Math.max(0,state.hurtCd-dt);
  state.flareT=Math.max(0,state.flareT-dt);
  state.lightLeft-=dt;
  state.lightRadius=2.6+3.2*clamp(state.lightLeft/state.level.light,0,1);
  movePlayer(dt); pickups();
  if(state.kingDelay>0){state.kingDelay-=dt; if(state.kingDelay<=0)state.kingActive=true;}
  if(state.kingActive){
    // King speed grows through the run — dawdling is death (v1 was too slow).
    state.thread.advance(dt, 0.42+state.runTime*0.004+state.level.n*0.002);
    const kp=state.thread.kingPos();
    if(kp&&Math.hypot(kp.x-state.player.x,kp.y-state.player.y)<0.5&&state.hurtCd<=0){
      state.hurtCd=2; state.lightLeft=Math.max(0,state.lightLeft-10);
      state.toast='The King touched your thread — −10s light!';
      state.toastT=2.4; sfx.hurt();
    }
  }
  for(const h of state.hunters) h.update(dt,state);
  state.score=Math.max(0,Math.round(state.sparksGot*250+state.lightLeft*20-state.steps));
  if(Math.floor(state.player.x)===state.exit.x&&Math.floor(state.player.y)===state.exit.y){
    state.reachedExit=true; state.screen='clear';
    state.stars=starsFor(state); state.score=scoreFor(state);
    state.clearTime=fmtTime(state.runTime); state.clearLight=fmtTime(state.lightLeft);
    sfx.win();
  }
  if(state.lightLeft<=0){state.lightLeft=0;state.screen='dead';}
}
const actions={
  flare(){ if(state.screen==='play'&&state.flareT<=0){
    state.flareT=6; state.lightLeft=Math.max(0,state.lightLeft-8);
    state.toast='Flare! Ghost map for 6s (−8s light)'; state.toastT=2.2; } },
  cut(){ if(state.screen==='play'){
    state.cutUsed=true; state.lightLeft=Math.max(0,state.lightLeft-15);
    state.thread.cutThread(state.player);
    state.toast='Thread cut — the King lost you (−15s light)'; state.toastT=2.4; sfx.cut(); } },
  pause(){ state.paused=!state.paused; },
  restart(){ setup(state.level.n,state.seed); state.screen='play'; },
  confirm(){
    if(state.screen==='title') state.screen='play';
    else if(state.screen==='clear'){ setup(Math.min(60,state.level.n+1),state.seed); state.screen='play'; }
    else if(state.screen==='dead'){ setup(state.level.n,state.seed); state.screen='play'; }
  },
  tap(p){
    if(p.x>1012&&p.x<1136&&p.y<82) actions.flare();
    if(p.x>1146&&p.x<1270&&p.y<82) actions.cut();
  },
};
// ---- Deterministic screenshot states: real game state, scripted position ----
function walkPath(frac){
  const path=state.solution;
  const upto=Math.max(2,Math.floor(path.length*frac));
  state.thread.points=[];
  for(let i=0;i<upto;i++){
    const c=path[i];
    state.thread.record(c.x+0.5,c.y+0.5);
    markExplored(c.x+0.5,c.y+0.5,2.6);
  }
  const c=path[upto-1];
  state.player={x:c.x+0.5,y:c.y+0.5};
  state.steps=upto*3;
  updateMapPct();
}
function shotSetup(name){
  if(name==='cover'){
    setup(7,7); walkPath(0.92);
    // Explore side branches so the filling map reads ~3/4 inked.
    const rnd=mulberry(99);
    for(const row of state.cells) for(const c of row)
      if(rnd()<0.15) markExplored(c.x+0.5,c.y+0.5,1.4);
    updateMapPct();
    state.kingActive=true;
    state.thread.kingIndex=Math.max(0,state.thread.points.length-9);
    state.lightLeft=9; state.sparksGot=3; state.sparksTotal=5;
    state.sparks.forEach((s,i)=>s.got=i<3);
    state.score=4820; state.toast='EXIT AHEAD — the King walks your thread!';
    state.camBiasX=1.6;
    state.toastT=99;
    if(state.hunters[0]){const e=state.solution[state.solution.length-4];
      state.hunters[0].x=e.x+0.5;state.hunters[0].y=e.y-1.5;}
  } else if(name==='ember'){
    setup(31,31); walkPath(0.55);
    state.kingActive=true;
    state.thread.kingIndex=Math.max(0,state.thread.points.length-16);
    state.lightLeft=47; state.sparksGot=2; state.score=3910;
    state.keysHeld=['verdigris'];
    state.keyItems.forEach(k=>k.got=k.kind==='verdigris');
    state.toast='Verdigris gate ahead — opening it rings the bell';
    state.camBiasY=1.4;
    state.toastT=99;
  } else if(name==='map'){
    setup(7,7); walkPath(0.8);
    state.flareT=6; state.kingActive=true;
    state.thread.kingIndex=Math.max(0,state.thread.points.length-7);
    state.lightLeft=24; state.sparksGot=4; state.sparksTotal=5; state.score=5140;
    state.toast='Flare! Ghost map revealed for 6s (−8s light)';
    state.toastT=99;
  } else if(name==='clear'){
    setup(7,7); walkPath(0.97);
    state.screen='clear'; state.reachedExit=true;
    state.lightLeft=24; state.sparksGot=4; state.sparksTotal=5;
    state.stars=3; state.score=scoreFor(state)+1200;
    state.clearTime='0:41'; state.clearLight='0:24';
    state.kingActive=true;
    state.thread.kingIndex=Math.max(0,state.thread.points.length-12);
  }
}
const shot=params.get('shot');
if(shot) shotSetup(shot);
else setup(clamp(parseInt(params.get('level')||'1',10)||1,1,60),
           parseInt(params.get('seed')||'7',10)||7);
keys=bindInput(state,actions);
let last=performance.now();
function frame(now){
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  if(!shot) update(dt);
  draw(ctx,state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
