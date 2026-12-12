// LAST LANTERN — maze generation. Pure and deterministic: same seed, same labyrinth,
// in the browser, in Node tests, and in a screenshot shot mode. No DOM, no globals.
//
// A maze is a w×h grid of cells. `walls` is a Uint8Array of bitmasks, one per cell in
// row-major order (index = y*w + x); a set bit means that side of the cell is walled:
//   N = 1, E = 2, S = 4, W = 8
// Walls are always symmetric: if cell A has an east wall, its east neighbour has a west
// wall. Generation is a recursive backtracker (iterative, so 41×41 cannot overflow the
// stack) followed by "braiding": a few dead-end walls are knocked through so the maze has
// loops — a wrong turn can be recovered from, and hunters have more than one way to you.

/** Wall bits. A set bit is a wall on that side of the cell. */
export const WALL = { N: 1, E: 2, S: 4, W: 8 };

const DIRS = [
  { dx: 0, dy: -1, bit: WALL.N, opposite: WALL.S, name: 'N' },
  { dx: 1, dy: 0, bit: WALL.E, opposite: WALL.W, name: 'E' },
  { dx: 0, dy: 1, bit: WALL.S, opposite: WALL.N, name: 'S' },
  { dx: -1, dy: 0, bit: WALL.W, opposite: WALL.E, name: 'W' },
];

/**
 * mulberry32: a tiny, fast, seedable PRNG. Returns a function producing floats in [0, 1).
 * The same seed always produces the same stream, which is what makes seeds shareable.
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Row-major index of cell (x, y) in a maze of width w. */
export function cellIndex(w, x, y) {
  return y * w + x;
}

/** True when cell (x, y) has a wall on the given side ('N' | 'E' | 'S' | 'W'). */
export function hasWall(maze, x, y, side) {
  if (x < 0 || y < 0 || x >= maze.w || y >= maze.h) return true;
  return (maze.walls[cellIndex(maze.w, x, y)] & WALL[side]) !== 0;
}

/**
 * The open neighbours of a cell: every adjacent cell reachable without crossing a wall.
 * Returns [{x, y, dir}] where dir is the direction travelled ('N' | 'E' | 'S' | 'W').
 */
export function neighbours(maze, x, y) {
  const out = [];
  if (x < 0 || y < 0 || x >= maze.w || y >= maze.h) return out;
  const mask = maze.walls[cellIndex(maze.w, x, y)];
  for (const d of DIRS) {
    if (mask & d.bit) continue;
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= maze.w || ny >= maze.h) continue;
    out.push({ x: nx, y: ny, dir: d.name });
  }
  return out;
}

/**
 * Breadth-first shortest path from `from` to `to` (both {x, y}), inclusive of both ends.
 * Returns [] when no path exists. Also used by hunters and by the King's trail replay.
 */
export function bfsPath(maze, from, to) {
  const { w, h } = maze;
  const start = cellIndex(w, from.x, from.y);
  const goal = cellIndex(w, to.x, to.y);
  if (start === goal) return [{ x: from.x, y: from.y }];
  const prev = new Int32Array(w * h).fill(-1);
  const seen = new Uint8Array(w * h);
  const queue = [start];
  seen[start] = 1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    for (const n of neighbours(maze, cx, cy)) {
      const ni = cellIndex(w, n.x, n.y);
      if (seen[ni]) continue;
      seen[ni] = 1;
      prev[ni] = cur;
      if (ni === goal) {
        const path = [];
        for (let at = goal; at !== -1; at = prev[at]) {
          path.push({ x: at % w, y: (at / w) | 0 });
        }
        return path.reverse();
      }
      queue.push(ni);
    }
  }
  return [];
}

/** BFS distance field from one cell: Int32Array of step counts, -1 where unreachable. */
export function bfsDistances(maze, from) {
  const { w, h } = maze;
  const dist = new Int32Array(w * h).fill(-1);
  const start = cellIndex(w, from.x, from.y);
  dist[start] = 0;
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    for (const n of neighbours(maze, cx, cy)) {
      const ni = cellIndex(w, n.x, n.y);
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[cur] + 1;
      queue.push(ni);
    }
  }
  return dist;
}

function popcount4(n) {
  let c = 0;
  for (let b = 1; b <= 8; b <<= 1) if (n & b) c++;
  return c;
}

/**
 * Generate a maze. `rng` is a function returning floats in [0, 1) — pass mulberry32(seed)
 * for a shareable, reproducible labyrinth. Options:
 *   braid — fraction of dead ends to open into loops (default 0.14; 0 = perfect maze)
 * Returns { w, h, walls, start, exit, solution, deadEnds } where start is the bottom-left
 * cell, exit is the cell farthest from start by BFS (the longest honest walk the maze can
 * offer), solution is the BFS shortest path start→exit, and deadEnds lists the remaining
 * dead-end cells (spark and key placement lives there) excluding start and exit.
 */
export function generateMaze(w, h, rng, options = {}) {
  const braid = options.braid ?? 0.14;
  const walls = new Uint8Array(w * h).fill(15); // every side walled
  const visited = new Uint8Array(w * h);
  const start = { x: 0, y: h - 1 };

  // Iterative recursive backtracker from the start cell.
  const stack = [cellIndex(w, start.x, start.y)];
  visited[stack[0]] = 1;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    const optionsHere = [];
    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (!visited[cellIndex(w, nx, ny)]) optionsHere.push(d);
    }
    if (optionsHere.length === 0) {
      stack.pop();
      continue;
    }
    const d = optionsHere[(rng() * optionsHere.length) | 0];
    const nx = cx + d.dx;
    const ny = cy + d.dy;
    walls[cur] &= ~d.bit;
    walls[cellIndex(w, nx, ny)] &= ~d.opposite;
    visited[cellIndex(w, nx, ny)] = 1;
    stack.push(cellIndex(w, nx, ny));
  }

  const maze = { w, h, walls, start, exit: null, solution: [], deadEnds: [] };

  // Braid: knock through one wall of a fraction of dead ends, creating loops. Prefer
  // walls facing another corridor (not the outer boundary) so loops stay inside.
  if (braid > 0) {
    const ends = collectDeadEnds(maze);
    for (const end of ends) {
      if (rng() >= braid) continue;
      const mask = walls[cellIndex(w, end.x, end.y)];
      const candidates = DIRS.filter((d) => {
        if (!(mask & d.bit)) return false;
        const nx = end.x + d.dx;
        const ny = end.y + d.dy;
        return nx >= 0 && ny >= 0 && nx < w && ny < h;
      });
      if (candidates.length === 0) continue;
      const d = candidates[(rng() * candidates.length) | 0];
      walls[cellIndex(w, end.x, end.y)] &= ~d.bit;
      walls[cellIndex(w, end.x + d.dx, end.y + d.dy)] &= ~d.opposite;
    }
  }

  // Exit: the farthest cell from start by BFS distance. Ties break toward the top-right
  // (larger x, smaller y) so the golden thread tends to snake diagonally across the frame.
  const dist = bfsDistances(maze, start);
  let best = cellIndex(w, start.x, start.y);
  for (let i = 0; i < w * h; i++) {
    if (dist[i] < 0) continue;
    const bx = best % w;
    const by = (best / w) | 0;
    const ix = i % w;
    const iy = (i / w) | 0;
    if (
      dist[i] > dist[best] ||
      (dist[i] === dist[best] && (ix > bx || (ix === bx && iy < by)))
    ) {
      best = i;
    }
  }
  maze.exit = { x: best % w, y: (best / w) | 0 };
  maze.solution = bfsPath(maze, start, maze.exit);
  maze.deadEnds = collectDeadEnds(maze).filter(
    (c) =>
      !(c.x === start.x && c.y === start.y) &&
      !(c.x === maze.exit.x && c.y === maze.exit.y),
  );
  return maze;
}

function collectDeadEnds(maze) {
  const ends = [];
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      // Three walls = one way out = a dead end.
      if (popcount4(maze.walls[cellIndex(maze.w, x, y)]) === 3) ends.push({ x, y });
    }
  }
  return ends;
}

/**
 * Pick `count` cells from a candidate list (typically maze.deadEnds) using rng, spread
 * apart where possible: candidates are shuffled, then taken greedily with a minimum
 * Manhattan separation that relaxes if the maze is too small to satisfy it.
 */
export function pickSpread(cells, count, rng, minSeparation = 4) {
  const pool = cells.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0;
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = [];
  for (let sep = minSeparation; sep >= 0 && picked.length < count; sep--) {
    for (const cell of pool) {
      if (picked.length >= count) break;
      if (picked.some((p) => p.x === cell.x && p.y === cell.y)) continue;
      if (picked.every((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) >= sep)) {
        picked.push({ x: cell.x, y: cell.y });
      }
    }
  }
  return picked;
}
