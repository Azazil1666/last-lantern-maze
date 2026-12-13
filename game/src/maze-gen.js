// maze-gen.js — seeded recursive-backtracker maze, braiding and BFS routing.
import { mulberry } from './config.js';
export function generateMaze(cols, rows, seed){
  const rnd = mulberry(seed);
  const cells = [];
  for(let y=0;y<rows;y++){ cells.push([]); for(let x=0;x<cols;x++)
    cells[y].push({x,y,walls:[true,true,true,true],seen:false}); }
  const stack=[cells[0][0]]; cells[0][0].seen=true;
  const D=[[0,-1,0],[1,0,1],[0,1,2],[-1,0,3]];
  while(stack.length){
    const c=stack[stack.length-1];
    const opts=D.filter(([dx,dy])=>{const nx=c.x+dx,ny=c.y+dy;
      return nx>=0&&ny>=0&&nx<cols&&ny<rows&&!cells[ny][nx].seen;});
    if(!opts.length){stack.pop();continue;}
    const [dx,dy,dir]=opts[Math.floor(rnd()*opts.length)];
    const n=cells[c.y+dy][c.x+dx];
    c.walls[dir]=false; n.walls[(dir+2)%4]=false; n.seen=true; stack.push(n);
  }
  // Braid: knock extra walls so routes loop and wrong turns have escapes.
  for(let i=0;i<cols*rows/7;i++){
    const x=Math.floor(rnd()*cols), y=Math.floor(rnd()*rows), dir=Math.floor(rnd()*4);
    const [dx,dy]=D[dir], nx=x+dx, ny=y+dy;
    if(nx<0||ny<0||nx>=cols||ny>=rows) continue;
    cells[y][x].walls[dir]=false; cells[ny][nx].walls[(dir+2)%4]=false;
  }
  return cells;
}
export function neighbours(cells,c,blocked){
  const D=[[0,-1,0],[1,0,1],[0,1,2],[-1,0,3]], out=[];
  for(const [dx,dy,dir] of D){
    if(c.walls[dir]) continue;
    const nx=c.x+dx, ny=c.y+dy;
    if(ny<0||ny>=cells.length||nx<0||nx>=cells[0].length) continue;
    if(blocked && blocked(nx,ny,c.x,c.y)) continue;
    out.push(cells[ny][nx]);
  }
  return out;
}
export function bfsPath(cells,start,goal,blocked){
  const key=c=>c.x+','+c.y, prev=new Map(), q=[start]; prev.set(key(start),null);
  while(q.length){
    const c=q.shift();
    if(c.x===goal.x&&c.y===goal.y){
      const path=[]; let cur=c;
      while(cur){path.unshift(cur);cur=prev.get(key(cur));}
      return path;
    }
    for(const n of neighbours(cells,c,blocked))
      if(!prev.has(key(n))){prev.set(key(n),c);q.push(n);}
  }
  return null;
}
export function farthestCell(cells,start,blocked){
  const key=c=>c.x+','+c.y, dist=new Map([[key(start),0]]), q=[start]; let best=start;
  while(q.length){const c=q.shift();
    for(const n of neighbours(cells,c,blocked))
      if(!dist.has(key(n))){dist.set(key(n),dist.get(key(c))+1);q.push(n);
        if(dist.get(key(n))>dist.get(key(best)))best=n;}}
  return best;
}
export function deadEnds(cells){
  const out=[];
  for(const row of cells) for(const c of row)
    if(c.walls.filter(w=>!w).length===1) out.push(c);
  return out;
}
