// input.js — keyboard, mouse and touch steering.
export function bindInput(state, actions){
  const keys={};
  addEventListener('keydown',e=>{
    keys[e.key.toLowerCase()]=true;
    if(e.key==='f'||e.key==='F') actions.flare();
    if(e.key==='c'||e.key==='C') actions.cut();
    if(e.key==='p'||e.key==='P') actions.pause();
    if(e.key==='r'||e.key==='R') actions.restart();
    if(e.key==='Enter'||e.key===' ') actions.confirm();
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
  });
  addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false;});
  const cv=document.getElementById('game');
  const point=e=>{
    const r=cv.getBoundingClientRect();
    const t=e.touches?e.touches[0]:e;
    state.pointer={x:(t.clientX-r.left)/r.width*1280, y:(t.clientY-r.top)/r.height*720};
  };
  cv.addEventListener('pointerdown',e=>{point(e);state.pointerDown=true;actions.tap(state.pointer);});
  cv.addEventListener('pointermove',e=>{if(state.pointerDown)point(e);});
  addEventListener('pointerup',()=>{state.pointerDown=false;state.pointer=null;});
  return keys;
}
export function moveVector(keys,state){
  let x=0,y=0;
  if(keys['arrowleft']||keys['a'])x-=1;
  if(keys['arrowright']||keys['d'])x+=1;
  if(keys['arrowup']||keys['w'])y-=1;
  if(keys['arrowdown']||keys['s'])y+=1;
  if(!x&&!y&&state.pointerDown&&state.pointer&&state.screenToCell){
    const c=state.screenToCell(state.pointer.x,state.pointer.y);
    const dx=c.x-state.player.x, dy=c.y-state.player.y;
    if(Math.hypot(dx,dy)>0.25){x=dx;y=dy;}
  }
  const d=Math.hypot(x,y)||1;
  return {x:x/d,y:y/d,moving:!!(x||y),sprint:!!keys['shift']};
}
