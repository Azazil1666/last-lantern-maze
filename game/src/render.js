// render.js — bright painted labyrinth, chunky walls, big hero and King.
import { clamp, KEY_KINDS } from './config.js';
import { drawMap, roundRect } from './map.js';
import { drawHud, drawObjectives, drawKey } from './hud.js';
export const VIEW={x:0,y:100,w:932,h:584};
export const CELL=46;
export function camera(state){
  const cols=state.cells[0].length, rows=state.cells.length;
  const vw=VIEW.w/CELL, vh=VIEW.h/CELL;
  return {
    x: clamp(state.player.x-vw/2+(state.camBiasX||0), 0, Math.max(0,cols-vw)),
    y: clamp(state.player.y-vh/2+(state.camBiasY||0), 0, Math.max(0,rows-vh)),
  };
}
export function draw(ctx,state){
  const B=state.level.biomeDef, cam=camera(state);
  state.cam=cam;
  ctx.fillStyle=B.sky; ctx.fillRect(0,0,1280,720);
  ctx.save();
  ctx.beginPath(); ctx.rect(VIEW.x,VIEW.y,VIEW.w,VIEW.h); ctx.clip();
  const x0=Math.max(0,Math.floor(cam.x)-1), x1=Math.min(state.cells[0].length-1,Math.ceil(cam.x+VIEW.w/CELL)+1);
  const y0=Math.max(0,Math.floor(cam.y)-1), y1=Math.min(state.cells.length-1,Math.ceil(cam.y+VIEW.h/CELL)+1);
  const px=cx=>VIEW.x+(cx-cam.x)*CELL, py=cy=>VIEW.y+(cy-cam.y)*CELL;
  // Floors: explored bright, unexplored a readable blue silhouette (maze always visible).
  for(let cy=y0;cy<=y1;cy++) for(let cx=x0;cx<=x1;cx++){
    const seen=state.explored[cy][cx]||state.flareT>0;
    const near=Math.hypot(cx+0.5-state.player.x,cy+0.5-state.player.y)<state.lightRadius;
    ctx.fillStyle = seen||near ? ((cx+cy)%2?B.floorA:B.floorB) : '#274b5c';
    ctx.fillRect(px(cx),py(cy),CELL+1,CELL+1);
    if(seen||near){ ctx.fillStyle='rgba(122,77,0,0.10)';
      ctx.beginPath();ctx.arc(px(cx)+CELL/2,py(cy)+CELL/2,3.5,0,7);ctx.fill(); }
  }
  // Golden thread — the mechanic as a line across the frame.
  const pts=state.thread.points;
  if(pts.length>1){
    ctx.lineCap='round'; ctx.lineJoin='round';
    ctx.strokeStyle='rgba(122,77,0,0.55)'; ctx.lineWidth=9; ctx.beginPath();
    pts.forEach((p,i)=>i?ctx.lineTo(px(p.x),py(p.y)):ctx.moveTo(px(p.x),py(p.y))); ctx.stroke();
    ctx.strokeStyle='#f5c542'; ctx.lineWidth=5; ctx.setLineDash([2,9]); ctx.beginPath();
    pts.forEach((p,i)=>i?ctx.lineTo(px(p.x),py(p.y)):ctx.moveTo(px(p.x),py(p.y))); ctx.stroke();
    ctx.setLineDash([]);
  }
  // Sparks, keys, doors.
  for(const s of state.sparks) if(!s.got) star(ctx,px(s.x),py(s.y),13,'#ffb703','#7a4d00');
  for(const k of state.keyItems) if(!k.got){
    ctx.fillStyle='rgba(255,255,255,0.85)';
    ctx.beginPath();ctx.arc(px(k.x),py(k.y),17,0,7);ctx.fill();
    drawKey(ctx,px(k.x),py(k.y),13,KEY_KINDS.find(q=>q.id===k.kind));
  }
  for(const d of state.doors) if(!d.open) drawDoor(ctx,state,d,px,py);
  // Chunky walls with a lit top edge.
  for(let cy=y0;cy<=y1;cy++) for(let cx=x0;cx<=x1;cx++){
    const c=state.cells[cy][cx];
    const seen=state.explored[cy][cx]||state.flareT>0||
      Math.hypot(cx+0.5-state.player.x,cy+0.5-state.player.y)<state.lightRadius+1;
    wallSeg(ctx,state,c,0,px,py,seen); wallSeg(ctx,state,c,3,px,py,seen);
    if(cy===state.cells.length-1) wallSeg(ctx,state,c,2,px,py,seen);
    if(cx===state.cells[0].length-1) wallSeg(ctx,state,c,1,px,py,seen);
  }
  drawExit(ctx,state,px,py);
  // Hunters, King, hero — big and distinct.
  for(const hu of state.hunters) drawHunter(ctx,hu,px(hu.x),py(hu.y),state.time);
  const kp=state.thread.kingPos();
  if(kp && state.kingActive) drawKing(ctx,px(kp.x),py(kp.y),state.time);
  drawHero(ctx,px(state.player.x),py(state.player.y),state);
  // Lantern glow (soft, never hides the maze).
  const g=ctx.createRadialGradient(px(state.player.x),py(state.player.y),30,
    px(state.player.x),py(state.player.y),state.lightRadius*CELL);
  g.addColorStop(0,'rgba(255,215,106,0.34)'); g.addColorStop(1,'rgba(255,215,106,0)');
  ctx.fillStyle=g; ctx.fillRect(VIEW.x,VIEW.y,VIEW.w,VIEW.h);
  ctx.restore();
  // Right rail: filling map + objectives.
  ctx.fillStyle='#0b201e'; ctx.fillRect(932,100,348,584);
  drawMap(ctx,state,952,142,308,292);
  drawObjectives(ctx,state,952,508,308);
  drawHud(ctx,state);
  if(state.toastT>0 && state.toast){
    ctx.save(); ctx.font='800 21px system-ui'; ctx.textAlign='center';
    const w=ctx.measureText(state.toast).width+44;
    ctx.fillStyle='rgba(11,32,30,0.92)'; roundRect(ctx,466-w/2,622,w,42,21); ctx.fill();
    ctx.strokeStyle='#f5c542'; ctx.lineWidth=2; ctx.stroke();
    ctx.fillStyle='#fff7dd'; ctx.fillText(state.toast,466,650); ctx.restore();
  }
  if(state.screen==='clear') drawClear(ctx,state);
  if(state.screen==='dead') overlay(ctx,'The light went out','Press Enter to try the maze again');
  if(state.screen==='title') drawTitle(ctx,state);
  if(state.paused) overlay(ctx,'Paused','Press P to keep walking');
}
function wallSeg(ctx,state,c,dir,px,py,seen){
  if(!c.walls[dir]) return;
  const B=state.level.biomeDef, t=13;
  let x,y,w,h;
  if(dir===0){x=px(c.x)-t/2;y=py(c.y)-t/2;w=CELL+t;h=t;}
  if(dir===2){x=px(c.x)-t/2;y=py(c.y+1)-t/2;w=CELL+t;h=t;}
  if(dir===3){x=px(c.x)-t/2;y=py(c.y)-t/2;w=t;h=CELL+t;}
  if(dir===1){x=px(c.x+1)-t/2;y=py(c.y)-t/2;w=t;h=CELL+t;}
  ctx.fillStyle=seen?B.wall:'#1b3a4a';
  roundRect(ctx,x,y,w,h,6); ctx.fill();
  ctx.fillStyle=seen?B.wallTop:'#2c5a70';
  if(w>h) roundRect(ctx,x,y,w,5,3); else roundRect(ctx,x,y,5,h,3);
  ctx.fill();
}
function drawExit(ctx,state,px,py){
  const ex=px(state.exit.x+0.5), ey=py(state.exit.y+0.5);
  const pulse=1+Math.sin(state.time*4)*0.06;
  const beam=ctx.createLinearGradient(ex,ey-190,ex,ey);
  beam.addColorStop(0,'rgba(245,197,66,0)'); beam.addColorStop(1,'rgba(245,197,66,0.5)');
  ctx.fillStyle=beam;
  ctx.beginPath();ctx.moveTo(ex-14,ey);ctx.lineTo(ex,ey-200);ctx.lineTo(ex+14,ey);ctx.closePath();ctx.fill();
  ctx.save(); ctx.translate(ex,ey); ctx.scale(pulse,pulse);
  ctx.fillStyle='#7a4d00'; roundRect(ctx,-21,-26,42,52,18); ctx.fill();
  ctx.fillStyle='#f5c542'; roundRect(ctx,-16,-21,32,47,14); ctx.fill();
  ctx.fillStyle='#fff3c4'; roundRect(ctx,-10,-15,20,41,10); ctx.fill();
  ctx.fillStyle='#7a4d00'; ctx.beginPath();ctx.arc(8,4,4,0,7);ctx.fill();
  ctx.restore();
  ctx.save(); ctx.font='900 24px system-ui'; ctx.textAlign='center';
  ctx.fillStyle='#0b201e'; roundRect(ctx,ex-46,ey-78,92,38,19); ctx.fill();
  ctx.strokeStyle='#f5c542'; ctx.lineWidth=3; ctx.stroke();
  ctx.fillStyle='#f5c542'; ctx.fillText('EXIT ➜',ex,ey-51);
  ctx.restore();
}
function drawDoor(ctx,state,d,px,py){
  const kind=KEY_KINDS.find(q=>q.id===d.kind);
  const x=px(d.x+0.5), y=py(d.y+0.5);
  ctx.fillStyle=kind.color; roundRect(ctx,x-20,y-23,40,46,8); ctx.fill();
  ctx.strokeStyle='#0b201e'; ctx.lineWidth=3; ctx.stroke();
  ctx.fillStyle='rgba(255,255,255,0.45)';
  for(let i=-1;i<=1;i++) ctx.fillRect(x+i*12-2,y-19,4,38);
  ctx.fillStyle='#0b201e'; ctx.beginPath();ctx.arc(x,y,8,0,7);ctx.fill();
  ctx.fillStyle='#f5c542'; ctx.beginPath();ctx.arc(x,y-30,9,Math.PI,0);ctx.fill();
  ctx.fillRect(x-2,y-22,4,5);
}
export function star(ctx,x,y,r,fill,ring){
  ctx.save();ctx.translate(x,y);ctx.beginPath();
  for(let i=0;i<8;i++){const a=i*Math.PI/4, rr=i%2?r*0.42:r;
    i?ctx.lineTo(Math.cos(a)*rr,Math.sin(a)*rr):ctx.moveTo(Math.cos(a)*rr,Math.sin(a)*rr);}
  ctx.closePath();ctx.fillStyle=fill;ctx.fill();
  ctx.strokeStyle=ring;ctx.lineWidth=2;ctx.stroke();ctx.restore();
}
function drawHero(ctx,x,y,state){
  ctx.save();ctx.translate(x,y);ctx.scale(1.28,1.28);ctx.translate(-x,-y);
  const bob=Math.sin(state.time*7)*2.5;
  ctx.save();ctx.translate(x,y+bob);
  ctx.fillStyle='rgba(0,0,0,0.25)';ctx.beginPath();ctx.ellipse(0,27,20,7,0,0,7);ctx.fill();
  // Cloak
  ctx.fillStyle='#e4572e';ctx.beginPath();
  ctx.moveTo(0,-30);ctx.quadraticCurveTo(24,-8,19,26);ctx.quadraticCurveTo(0,34,-19,26);
  ctx.quadraticCurveTo(-24,-8,0,-30);ctx.fill();
  // Flame hood + face
  ctx.fillStyle='#ffb703';ctx.beginPath();
  ctx.moveTo(0,-42);ctx.quadraticCurveTo(17,-20,13,-4);ctx.quadraticCurveTo(0,4,-13,-4);
  ctx.quadraticCurveTo(-17,-20,0,-42);ctx.fill();
  ctx.fillStyle='#fff3d6';ctx.beginPath();ctx.arc(0,-11,12.5,0,7);ctx.fill();
  ctx.fillStyle='#263238';
  ctx.beginPath();ctx.arc(-4.5,-12,2.2,0,7);ctx.arc(4.5,-12,2.2,0,7);ctx.fill();
  ctx.strokeStyle='#263238';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,-7,4.5,0.15*Math.PI,0.85*Math.PI);ctx.stroke();
  // Lantern in hand
  ctx.strokeStyle='#7a4d00';ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(15,8);ctx.lineTo(27,2);ctx.stroke();
  ctx.fillStyle='#f5c542';roundRect(ctx,20,-2,15,19,4);ctx.fill();
  ctx.strokeStyle='#7a4d00';ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle='#fff7dd';ctx.beginPath();ctx.arc(27.5,7.5,4.5,0,7);ctx.fill();
  ctx.restore();ctx.restore();
}
function drawKing(ctx,x,y,time){
  ctx.save();ctx.translate(x,y);ctx.scale(1.22,1.22);ctx.translate(-x,-y);
  const bob=Math.sin(time*5)*2;
  ctx.save();ctx.translate(x,y+bob);
  ctx.fillStyle='rgba(0,0,0,0.3)';ctx.beginPath();ctx.ellipse(0,38,26,8,0,0,7);ctx.fill();
  ctx.fillStyle='#2b1230';ctx.beginPath();
  ctx.moveTo(0,-34);ctx.quadraticCurveTo(30,-14,26,36);ctx.quadraticCurveTo(0,46,-26,36);
  ctx.quadraticCurveTo(-30,-14,0,-34);ctx.fill();
  ctx.strokeStyle='#e11d48';ctx.lineWidth=3;ctx.stroke();
  ctx.fillStyle='#f8e8ee';ctx.beginPath();ctx.ellipse(0,-20,15,18,0,0,7);ctx.fill();
  ctx.fillStyle='#e11d48';
  ctx.beginPath();ctx.arc(-5.5,-23,3,0,7);ctx.arc(5.5,-23,3,0,7);ctx.fill();
  ctx.strokeStyle='#7f1d3a';ctx.lineWidth=2.5;
  ctx.beginPath();ctx.moveTo(-6,-9);ctx.quadraticCurveTo(0,-14,6,-9);ctx.stroke();
  // Crown
  ctx.fillStyle='#f5c542';ctx.beginPath();
  ctx.moveTo(-15,-34);ctx.lineTo(-15,-48);ctx.lineTo(-7,-38);ctx.lineTo(0,-52);
  ctx.lineTo(7,-38);ctx.lineTo(15,-48);ctx.lineTo(15,-34);ctx.closePath();ctx.fill();
  ctx.strokeStyle='#7a4d00';ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle='#e11d48';ctx.beginPath();ctx.arc(0,8,6,0,7);ctx.fill();
  ctx.restore();ctx.restore();
  label(ctx,x,y+68,'THE KING','#e11d48');
}
function drawHunter(ctx,hu,x,y,time){
  ctx.save();ctx.translate(x,y+Math.sin(time*6+hu.kind)*2);
  ctx.fillStyle='rgba(0,0,0,0.25)';ctx.beginPath();ctx.ellipse(0,24,17,6,0,0,7);ctx.fill();
  ctx.fillStyle=hu.flash>0?'#fb7185':'#4c2a6e';ctx.beginPath();
  ctx.moveTo(0,-28);ctx.quadraticCurveTo(20,-16,17,22);
  ctx.lineTo(9,14);ctx.lineTo(0,24);ctx.lineTo(-9,14);ctx.lineTo(-17,22);
  ctx.quadraticCurveTo(-20,-16,0,-28);ctx.fill();
  ctx.fillStyle='#ff4d6d';
  ctx.beginPath();ctx.arc(-5,-12,3,0,7);ctx.arc(5,-12,3,0,7);ctx.fill();
  ctx.restore();
  label(ctx,x,y+42,hu.name,'#4c2a6e');
}
function label(ctx,x,y,text,bg){
  ctx.save();ctx.font='800 15px system-ui';ctx.textAlign='center';
  const w=ctx.measureText(text).width+18;
  ctx.fillStyle=bg;roundRect(ctx,x-w/2,y-16,w,23,11);ctx.fill();
  ctx.fillStyle='#fff';ctx.fillText(text,x,y);ctx.restore();
}
function overlay(ctx,title,sub){
  ctx.save();ctx.fillStyle='rgba(8,25,23,0.72)';ctx.fillRect(0,100,932,584);
  ctx.textAlign='center';ctx.fillStyle='#fff7dd';
  ctx.font='900 54px Georgia,serif';ctx.fillText(title,466,380);
  ctx.font='700 22px system-ui';ctx.fillStyle='#fde68a';ctx.fillText(sub,466,426);
  ctx.restore();
}
function drawTitle(ctx,state){
  overlay(ctx,'THREADKING','60 mazes · the King walks your golden thread');
  ctx.save();ctx.textAlign='center';ctx.fillStyle='#fff7dd';ctx.font='700 20px system-ui';
  ctx.fillText('Arrows / WASD move · Shift sprint · F flare −8s · C cut thread −15s',466,472);
  ctx.fillStyle='#f5c542';ctx.font='900 24px system-ui';
  ctx.fillText('Press Enter to enter Level '+state.level.n,466,516);ctx.restore();
}
function drawClear(ctx,state){
  ctx.save();
  ctx.fillStyle='rgba(8,25,23,0.55)';ctx.fillRect(0,100,932,584);
  ctx.fillStyle='#0d2422';roundRect(ctx,166,150,600,470,22);ctx.fill();
  ctx.strokeStyle='#f5c542';ctx.lineWidth=3;ctx.stroke();
  ctx.textAlign='center';ctx.fillStyle='#a7f3d0';
  ctx.font='900 52px Georgia,serif';ctx.fillText('Level '+state.level.n+' clear!',466,222);
  for(let i=0;i<3;i++)
    star(ctx,386+i*80,282,34,i<state.stars?'#f5c542':'#33524c','#7a4d00');
  ctx.font='800 20px system-ui';ctx.fillStyle='#9fd8c9';
  ctx.fillText('TIME          LIGHT LEFT          STEPS          SPARKS',466,356);
  ctx.font='900 36px system-ui';ctx.fillStyle='#fff7dd';
  ctx.fillText(`${state.clearTime}        ${state.clearLight}        ${state.steps}        ${state.sparksGot}/${state.sparksTotal}`,466,398);
  ctx.fillStyle='#f5c542';ctx.font='900 30px system-ui';
  ctx.fillText('SCORE '+state.score,466,448);
  // Campaign strip: 60 levels, biomes colour-banded.
  ctx.font='800 15px system-ui';ctx.fillStyle='#9fd8c9';
  ctx.fillText('CAMPAIGN — 60 LEVELS · 5 BIOMES',466,486);
  const cols=['#57c9a3','#63b3ed','#ed8936','#68d391','#9f7aea'];
  for(let i=0;i<60;i++){
    const x=216+(i%20)*26, y=500+Math.floor(i/20)*26;
    ctx.fillStyle=i<state.level.n?cols[Math.floor(i/12)]:'#1d3a36';
    roundRect(ctx,x,y,20,20,5);ctx.fill();
    if(i===state.level.n-1){ctx.strokeStyle='#fff';ctx.lineWidth=2.5;ctx.stroke();}
  }
  ctx.fillStyle='#fde68a';ctx.font='900 21px system-ui';
  ctx.fillText('Press Enter for Level '+(state.level.n+1)+' — '+state.nextBiome,466,604);
  ctx.restore();
}
