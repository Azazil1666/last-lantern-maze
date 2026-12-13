// hud.js — huge counted HUD, priced tools, objectives and count strip.
import { COUNT_STRIP, KEY_KINDS } from './config.js';
import { roundRect } from './map.js';
export function drawHud(ctx, state){
  const L=state.level;
  ctx.save();
  ctx.fillStyle='#0b201e'; ctx.fillRect(0,0,1280,96);
  ctx.fillStyle='#f5c542'; ctx.fillRect(0,96,1280,4);
  ctx.textAlign='left';
  ctx.fillStyle='#fff7dd'; ctx.font='900 29px Georgia,serif';
  ctx.fillText('THREADKING', 18, 42);
  ctx.fillStyle='#f5c542'; ctx.font='800 16px system-ui';
  ctx.fillText(`LEVEL ${L.n}/60 · ${L.biomeDef.name.toUpperCase()}`, 18, 70);
  const kingD=state.thread.distanceBehind(state.player);
  const cells=[
    ['LIGHT LEFT', fmtTime(state.lightLeft), state.lightLeft<15?'#fb7185':'#ffffff', 'light is life'],
    ['KING BEHIND', kingD+'m', kingD<=6?'#fb7185':'#fda4af', kingD<=6?'HE IS CLOSE!':'on your thread'],
    ['STEPS', String(state.steps), '#ffffff','counted run'],
    ['SPARKS', `${state.sparksGot}/${state.sparksTotal}`, '#fde68a','+3s light each'],
    ['SCORE', String(state.score), '#a7f3d0','stars + speed'],
  ];
  let x=258;
  for(const [label,val,color,sub] of cells){
    ctx.fillStyle='#9fd8c9'; ctx.font='800 13px system-ui'; ctx.fillText(label,x,26);
    ctx.fillStyle=color; ctx.font='900 40px system-ui'; ctx.fillText(val,x,66);
    ctx.fillStyle='#cfe8dd'; ctx.font='600 13px system-ui'; ctx.fillText(sub,x,88);
    x+= label==='KING BEHIND'?132: label==='LIGHT LEFT'?120:98;
  }
  // Keys held, shape-coded.
  ctx.fillStyle='#9fd8c9'; ctx.font='800 13px system-ui'; ctx.fillText('KEYS',x,26);
  KEY_KINDS.forEach((k,i)=>{
    const held=state.keysHeld.includes(k.id);
    ctx.globalAlpha=held?1:0.28;
    drawKey(ctx,x+14+i*30,52,11,k);
    ctx.globalAlpha=1;
  });
  // Priced tools.
  tool(ctx,1006,14,122,68,'FLARE','−8s light','F','#7c4a03');
  tool(ctx,1138,14,132,68,'CUT','−15s light','C','#5b2333');
  // Bottom count strip.
  ctx.fillStyle='#0b201e'; ctx.fillRect(0,684,1280,36);
  ctx.fillStyle='#f5c542'; ctx.fillRect(0,684,1280,3);
  ctx.fillStyle='#fff7dd'; ctx.font='900 21px system-ui'; ctx.textAlign='center';
  ctx.fillText(COUNT_STRIP, 640, 709);
  ctx.font='700 14px system-ui'; ctx.textAlign='right'; ctx.fillStyle='#9fd8c9';
  ctx.fillText('seed '+state.seed, 1266, 708);
  ctx.restore();
}
function tool(ctx,x,y,w,h,name,cost,key,bg){
  ctx.fillStyle=bg; roundRect(ctx,x,y,w,h,12); ctx.fill();
  ctx.strokeStyle='#f5c542'; ctx.lineWidth=2; ctx.stroke();
  ctx.fillStyle='#fff7dd'; ctx.font='900 17px system-ui'; ctx.textAlign='left';
  ctx.fillText(name,x+12,y+27);
  ctx.fillStyle='#fde68a'; ctx.font='800 16px system-ui'; ctx.fillText(cost,x+12,y+52);
  ctx.fillStyle='#0b201e'; roundRect(ctx,x+w-34,y+18,24,30,6); ctx.fill();
  ctx.fillStyle='#fff'; ctx.font='900 17px system-ui'; ctx.textAlign='center';
  ctx.fillText(key,x+w-22,y+40); ctx.textAlign='left';
}
export function drawKey(ctx,x,y,r,kind){
  ctx.save(); ctx.strokeStyle=kind.color; ctx.fillStyle=kind.color; ctx.lineWidth=4;
  ctx.beginPath(); ctx.arc(x-r*0.4,y,r*0.55,0,7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+r*1.1,y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x+r*0.7,y); ctx.lineTo(x+r*0.7,y+r*0.5);
  ctx.moveTo(x+r*1.1,y); ctx.lineTo(x+r*1.1,y+r*0.6); ctx.stroke();
  ctx.restore();
}
export function fmtTime(s){
  s=Math.max(0,Math.ceil(s));
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}
export function drawObjectives(ctx,state,x,y,w){
  ctx.save();
  ctx.fillStyle='#0d2422'; roundRect(ctx,x,y,w,148,14); ctx.fill();
  ctx.strokeStyle='#2e7d6b'; ctx.lineWidth=2; ctx.stroke();
  ctx.fillStyle='#f5c542'; ctx.font='900 17px system-ui'; ctx.textAlign='left';
  ctx.fillText('RUN OBJECTIVES',x+14,y+28);
  const rows=[
    [state.reachedExit,'Reach the gold EXIT'],
    [state.sparksGot>=3,`Gather sparks  ${state.sparksGot}/${state.sparksTotal}`],
    [!state.cutUsed,'Never cut the thread'],
    [state.lightLeft>=20,'Finish with 0:20 light'],
  ];
  ctx.font='700 16px system-ui';
  rows.forEach(([done,label],i)=>{
    const ry=y+56+i*24;
    ctx.fillStyle=done?'#34d399':'#123a36';
    roundRect(ctx,x+14,ry-15,18,18,5); ctx.fill();
    if(done){ctx.fillStyle='#06251f';ctx.font='900 14px system-ui';ctx.fillText('✓',x+18,ry);}
    ctx.fillStyle=done?'#a7f3d0':'#fff7dd'; ctx.font='700 16px system-ui';
    ctx.fillText(label,x+42,ry);
  });
  ctx.restore();
}
