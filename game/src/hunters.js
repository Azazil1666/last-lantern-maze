// hunters.js — four hunter behaviours; closed key-doors block their routes.
import { bfsPath, neighbours } from './maze-gen.js';
import { HUNTER_KINDS } from './config.js';
export class Hunter {
  constructor(kind, cell){ this.kind=kind; this.name=HUNTER_KINDS[kind%4];
    this.x=cell.x+0.5; this.y=cell.y+0.5; this.path=[]; this.t=Math.random()*2; this.flash=0; }
  cell(cells){ return cells[Math.floor(this.y)][Math.floor(this.x)]; }
  update(dt, state){
    this.t-=dt; this.flash=Math.max(0,this.flash-dt);
    const cells=state.cells;
    // Closed doors are walls to hunters (v1 let them slip through).
    const blocked=(nx,ny,fx,fy)=>state.doorBetween(fx,fy,nx,ny)?.open===false;
    if(this.t<=0){
      this.t=0.9;
      let goal=null;
      const pc=cells[Math.floor(state.player.y)][Math.floor(state.player.x)];
      if(this.kind%4===0){ // Warden: patrols toward the exit half
        goal = state.exit;
      } else if(this.kind%4===1){ // Bellwraith: runs to the last rung bell
        goal = state.lastBell || pc;
      } else if(this.kind%4===2){ // Threadsniffer: hunts the player's trail
        const pts=state.thread.points;
        const p=pts[Math.max(0,pts.length-14)];
        goal = p?cells[Math.floor(p.y)][Math.floor(p.x)]:pc;
      } else { // Lantern Thief: beelines for the player
        goal = pc;
      }
      const path=bfsPath(cells,this.cell(cells),goal,blocked);
      if(path&&path.length>1) this.path=path.slice(1,7);
      else { const ns=neighbours(cells,this.cell(cells),blocked);
             if(ns.length) this.path=[ns[Math.floor(Math.random()*ns.length)]]; }
    }
    const speed = 1.15 + state.level.n*0.012;
    if(this.path.length){
      const t=this.path[0], tx=t.x+0.5, ty=t.y+0.5;
      const dx=tx-this.x, dy=ty-this.y, d=Math.hypot(dx,dy);
      if(d<0.06) this.path.shift();
      else { this.x+=dx/d*speed*dt; this.y+=dy/d*speed*dt; }
    }
    if(Math.hypot(this.x-state.player.x,this.y-state.player.y)<0.55 && state.hurtCd<=0){
      state.hurtCd=1.6; this.flash=0.5;
      state.lightLeft=Math.max(0,state.lightLeft-6);
      state.toast=`${this.name} snuffed 6s of light!`;
      state.toastT=2.2;
    }
  }
}
