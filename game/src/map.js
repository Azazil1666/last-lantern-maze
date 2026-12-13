// map.js — the filling map panel: explored corridors ink in as you walk.
export function drawMap(ctx, state, x, y, w, h){
  const cells=state.cells, cols=cells[0].length, rows=cells.length;
  const cw=w/cols, ch=h/rows;
  ctx.save();
  ctx.fillStyle='#0d2422'; roundRect(ctx,x-6,y-34,w+12,h+66,14); ctx.fill();
  ctx.strokeStyle='#f5c542'; ctx.lineWidth=2.5; ctx.stroke();
  ctx.fillStyle='#fff7dd'; ctx.font='800 17px system-ui'; ctx.textAlign='left';
  ctx.fillText('MAP FILLS AS YOU GO', x, y-12);
  ctx.fillStyle='#f5c542'; ctx.textAlign='right'; ctx.font='900 24px system-ui';
  ctx.fillText(Math.round(state.mapPct*100)+'%', x+w, y-11);
  ctx.fillStyle='#123a36'; ctx.fillRect(x,y,w,h);
  const ghost = state.flareT>0;
  for(let cy=0;cy<rows;cy++) for(let cx=0;cx<cols;cx++){
    const seen=state.explored[cy][cx];
    if(!seen && !ghost) continue;
    const c=cells[cy][cx];
    ctx.fillStyle = seen ? '#f2dfae' : 'rgba(126,224,255,0.55)'; // flare = ghost ink, not permanent
    ctx.fillRect(x+cx*cw+0.5, y+cy*ch+0.5, cw-1, ch-1);
    ctx.strokeStyle = seen ? '#14532d' : 'rgba(126,224,255,0.9)';
    ctx.lineWidth=Math.max(1.6,cw*0.30); ctx.beginPath();
    if(c.walls[0]){ctx.moveTo(x+cx*cw,y+cy*ch);ctx.lineTo(x+(cx+1)*cw,y+cy*ch);}
    if(c.walls[3]){ctx.moveTo(x+cx*cw,y+cy*ch);ctx.lineTo(x+cx*cw,y+(cy+1)*ch);}
    if(c.walls[1]){ctx.moveTo(x+(cx+1)*cw,y+cy*ch);ctx.lineTo(x+(cx+1)*cw,y+(cy+1)*ch);}
    if(c.walls[2]){ctx.moveTo(x+cx*cw,y+(cy+1)*ch);ctx.lineTo(x+(cx+1)*cw,y+(cy+1)*ch);}
    ctx.stroke();
  }
  // Exit, King, hunters, you — always findable.
  dot(ctx,x+(state.exit.x+0.5)*cw,y+(state.exit.y+0.5)*ch,6,'#f5c542','#7a4d00');
  const k=state.thread.kingPos();
  if(k) dot(ctx,x+k.x*cw,y+k.y*ch,5.5,'#e11d48','#fff');
  for(const hu of state.hunters) dot(ctx,x+hu.x*cw,y+hu.y*ch,4,'#8b5cf6','#fff');
  dot(ctx,x+state.player.x*cw,y+state.player.y*ch,6,'#ffffff','#b45309');
  ctx.font='700 14px system-ui'; ctx.textAlign='left';
  const ly=y+h+24;
  legend(ctx,x,ly,'#ffffff','You'); legend(ctx,x+62,ly,'#e11d48','King');
  legend(ctx,x+132,ly,'#f5c542','Exit'); legend(ctx,x+196,ly,'#8b5cf6','Hunters');
  ctx.restore();
}
function dot(ctx,x,y,r,fill,ring){
  ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fillStyle=fill;ctx.fill();
  ctx.lineWidth=2;ctx.strokeStyle=ring;ctx.stroke();
}
function legend(ctx,x,y,color,label){
  dot(ctx,x+6,y-5,5,color,'#0d2422');
  ctx.fillStyle='#fff7dd';ctx.fillText(label,x+16,y);
}
export function roundRect(ctx,x,y,w,h,r){
  ctx.beginPath();
  ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
}
