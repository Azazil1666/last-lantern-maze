// thread.js — the golden thread: recorded trail, King replay, cut mechanic.
export class Thread {
  constructor(){ this.points=[]; this.kingIndex=0; this.cut=false; }
  record(x,y){
    const last=this.points[this.points.length-1];
    if(!last || Math.hypot(x-last.x,y-last.y)>0.08) this.points.push({x,y});
  }
  // King advances along the recorded trail, faster than v1 and accelerating.
  advance(dt, speed){
    if(this.cut) return;
    this.kingIndex = Math.min(this.points.length-1, this.kingIndex + speed*dt*8);
  }
  kingPos(){
    if(!this.points.length) return null;
    const i=Math.floor(this.kingIndex), f=this.kingIndex-i;
    const a=this.points[i], b=this.points[Math.min(this.points.length-1,i+1)];
    return {x:a.x+(b.x-a.x)*f, y:a.y+(b.y-a.y)*f};
  }
  distanceBehind(player){
    const k=this.kingPos(); if(!k) return 99;
    return Math.max(0, Math.round(Math.hypot(player.x-k.x, player.y-k.y)));
  }
  cutThread(player){
    this.cut=true;
    this.points=[{x:player.x,y:player.y}];
    this.kingIndex=0;
    setTimeout(()=>{this.cut=false;}, 6000); // King re-acquires after 6s
  }
}
