// hunters.js — the four hunter AIs of the Hollow King's court.
//
// Each hunter hunts differently, so the player learns four distinct threats
// across the 60 levels instead of one enemy in four colours:
//   patrol        — walks between dead ends, guarding the spark detours.
//   junction-lean — drifts to junctions near the player and waits there,
//                   leaning in the dark where routes cross.
//   trail-follow  — picks up the golden thread and follows it, a second
//                   pursuer on the player's own route.
//   bell-seeker   — slow and aimless until a key-door bell rings, then it
//                   rushes the bell. Shortcuts have a price; this is it.
//
// Movement is cell-to-cell along BFS paths (bfsPath from maze-gen.js),
// rendered as smooth continuous motion. Positions use the shared convention:
// cell (x, y) occupies [x, x+1) x [y, y+1), centre (x + 0.5, y + 0.5).
// All randomness flows through the rng handed to createHunter, so a level
// seed fully determines hunter behaviour.

import { bfsPath, neighbours } from './maze-gen.js';

export const HUNTER_TYPES = ['patrol', 'junction-lean', 'trail-follow', 'bell-seeker'];

// Static identity per type: name and colour for the renderer/HUD legend,
// base speed in cells/sec (player walks 4.6, sprints ~6.7 per config
// TUNING, so all are escapable alone and dangerous in combination; speeds
// mirror TUNING.hunters), and a one-line tell for the player.
export const HUNTER_INFO = {
  patrol: {
    name: 'The Warden',
    colour: '#7d8fb3', // slate blue
    speed: 2.2,
    tell: 'Walks the dead ends. Sparks are never unguarded.',
  },
  'junction-lean': {
    name: 'The Listener',
    colour: '#a678e8', // violet
    speed: 2.9,
    tell: 'Leans at junctions near you, waiting where routes cross.',
  },
  'trail-follow': {
    name: 'The Hound',
    colour: '#e8763a', // ember orange
    speed: 3.1,
    tell: 'Follows your golden thread. It knows where you have been.',
  },
  'bell-seeker': {
    name: 'The Bellwraith',
    colour: '#9fe8e0', // pale cyan
    speed: 2.0,
    rushSpeed: 3.6, // speed while rushing a rung bell
    tell: 'Slow — until a key-door bell rings. Then it comes.',
  },
};

const CATCH_RADIUS = 0.45; // cells, same as the King
const BELL_MEMORY_SEC = 7; // how long a bell ring stays interesting
const LEAN_WAIT_SEC = 2.4; // how long the Listener waits at a junction
const REPATH_SEC = 0.45; // min seconds between repaths for chasers

function cellOf(pos) {
  return { x: Math.floor(pos.x), y: Math.floor(pos.y) };
}

function centre(cell) {
  return { x: cell.x + 0.5, y: cell.y + 0.5 };
}

function sameCell(a, b) {
  return a && b && a.x === b.x && a.y === b.y;
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

// Create a hunter of the given type at spawn cell { x, y }.
// rng is a () => [0,1) function (mulberry32 from maze-gen.js); it is kept
// on the hunter so behaviour stays deterministic for the level seed.
export function createHunter(type, maze, rng, spawn) {
  const info = HUNTER_INFO[type];
  if (!info) throw new Error(`unknown hunter type: ${type}`);
  const start = spawn || maze.exit;
  return {
    type,
    name: info.name,
    colour: info.colour,
    speed: info.speed,
    rushSpeed: info.rushSpeed || info.speed,
    pos: centre(start), // continuous position, cell units
    cell: { x: start.x, y: start.y }, // cell currently occupied / leaving
    targetCell: null, // cell being walked toward
    path: [], // remaining cells to walk, nearest first
    angle: 0, // facing, radians, for the renderer
    state: 'patrolling', // patrolling | leaning | tracking | rushing | waiting
    rng,
    waitTimer: 0, // seconds left waiting (Listener at a junction)
    repathTimer: 0, // seconds until the next allowed repath
    goalCell: null, // current destination cell, to avoid redundant repaths
    lastBellAt: -Infinity, // ctx.now of the last bell this hunter answered
  };
}

// True when the hunter is close enough to catch the player.
export function hunterCaught(h, player) {
  return Math.hypot(h.pos.x - player.x, h.pos.y - player.y) < CATCH_RADIUS;
}

// --- goal selection, one function per behaviour ---------------------------

function randomDeadEnd(h, maze) {
  if (maze.deadEnds && maze.deadEnds.length) return pick(h.rng, maze.deadEnds);
  return { x: Math.floor(h.rng() * maze.w), y: Math.floor(h.rng() * maze.h) };
}

// Junctions (3+ open neighbours) within a radius of the player. The
// Listener prefers the near ones but not always the single nearest, so it
// feels like it is guessing your route rather than reading your mind.
function junctionNearPlayer(h, maze, player) {
  const pc = cellOf(player);
  const R = 9;
  const candidates = [];
  for (let y = Math.max(0, pc.y - R); y <= Math.min(maze.h - 1, pc.y + R); y++) {
    for (let x = Math.max(0, pc.x - R); x <= Math.min(maze.w - 1, pc.x + R); x++) {
      if (x === pc.x && y === pc.y) continue;
      if (neighbours(maze, x, y).length >= 3) {
        candidates.push({ x, y, dist: Math.abs(x - pc.x) + Math.abs(y - pc.y) });
      }
    }
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.dist - b.dist);
  const near = candidates.slice(0, Math.min(5, candidates.length));
  const chosen = pick(h.rng, near);
  return { x: chosen.x, y: chosen.y };
}

// The Hound aims at a point on the thread a few cells behind the player's
// head — close enough to pressure, never teleporting onto the player.
function trailGoal(h, ctx) {
  const trail = ctx.trail;
  if (!trail || trail.isEmpty || trail.length < 2) return null;
  const behind = 2.5 + h.rng() * 1.5;
  const p = trail.pointAtDistance(Math.max(0, trail.length - behind));
  return p ? cellOf(p) : null;
}

function chooseGoal(h, ctx) {
  const { maze, player, bellRing, now } = ctx;
  switch (h.type) {
    case 'patrol':
      h.state = 'patrolling';
      return randomDeadEnd(h, maze);
    case 'junction-lean': {
      const j = junctionNearPlayer(h, maze, player);
      h.state = 'leaning';
      // No junction in range (deep corridor country): drift toward the
      // player's neighbourhood and try again from there.
      return j || randomDeadEnd(h, maze);
    }
    case 'trail-follow': {
      const g = trailGoal(h, ctx);
      if (g) {
        h.state = 'tracking';
        return g;
      }
      h.state = 'patrolling'; // no thread yet: prowl the dead ends
      return randomDeadEnd(h, maze);
    }
    case 'bell-seeker': {
      if (bellRing && now - bellRing.t <= BELL_MEMORY_SEC) {
        h.state = 'rushing';
        h.lastBellAt = bellRing.t;
        return { x: Math.floor(bellRing.x), y: Math.floor(bellRing.y) };
      }
      h.state = 'patrolling';
      return randomDeadEnd(h, maze);
    }
    default:
      return randomDeadEnd(h, maze);
  }
}

// --- movement ---------------------------------------------------------------

// (Re)compute the BFS path from the hunter's current cell to a goal cell.
// The first path cell is the hunter's own cell, so it is dropped; the
// hunter then walks centre-to-centre through the rest.
function setPath(h, maze, goal) {
  h.goalCell = goal ? { x: goal.x, y: goal.y } : null;
  if (!goal || sameCell(h.cell, goal)) {
    h.path = [];
    h.targetCell = null;
    return;
  }
  const path = bfsPath(maze, h.cell, goal);
  if (!path || path.length < 2) {
    h.path = [];
    h.targetCell = null;
    return;
  }
  h.path = path.slice(1);
  h.targetCell = h.path[0];
}

// Advance one hunter by dt seconds.
// ctx = { maze, player: {x,y}, trail, bellRing: {x,y,t} | null, now }
export function stepHunter(h, ctx, dt) {
  if (!(dt > 0)) return h;
  const { maze, bellRing, now } = ctx;
  h.repathTimer -= dt;

  // A fresh bell interrupts whatever the Bellwraith was doing.
  const bellIsFresh =
    h.type === 'bell-seeker' &&
    bellRing &&
    now - bellRing.t <= BELL_MEMORY_SEC &&
    bellRing.t > h.lastBellAt;

  // Decide whether a new goal is needed: path finished, a bell just rang,
  // or (for the two chasers) the repath timer expired mid-hunt.
  const chaser = h.type === 'trail-follow' || h.type === 'bell-seeker';
  const needsGoal =
    bellIsFresh ||
    (!h.targetCell && h.waitTimer <= 0) ||
    (chaser && h.state !== 'patrolling' && h.repathTimer <= 0);

  if (needsGoal) {
    const goal = chooseGoal(h, ctx);
    // Avoid repathing to the cell we are already heading for.
    if (bellIsFresh || !sameCell(goal, h.goalCell) || !h.targetCell) {
      setPath(h, maze, goal);
    }
    h.repathTimer = REPATH_SEC;
    // The Listener, on reaching its junction, waits and leans.
    if (h.type === 'junction-lean' && !h.targetCell) {
      h.state = 'waiting';
      h.waitTimer = LEAN_WAIT_SEC;
    }
  }

  if (h.waitTimer > 0) {
    h.waitTimer -= dt;
    // Face down the corridor it expects the player from: toward the player.
    h.angle = Math.atan2(ctx.player.y - h.pos.y, ctx.player.x - h.pos.x);
    return h;
  }

  if (!h.targetCell) return h;

  const speed = h.state === 'rushing' ? h.rushSpeed : h.speed;
  let remaining = speed * dt;

  // Walk centre-to-centre; a large dt may cross several cells.
  while (remaining > 0 && h.targetCell) {
    const dest = centre(h.targetCell);
    const dx = dest.x - h.pos.x;
    const dy = dest.y - h.pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= remaining) {
      h.pos = dest;
      h.cell = { x: h.targetCell.x, y: h.targetCell.y };
      h.path.shift();
      h.targetCell = h.path.length ? h.path[0] : null;
      remaining -= dist;
      if (!h.targetCell && h.type === 'junction-lean') {
        h.state = 'waiting';
        h.waitTimer = LEAN_WAIT_SEC;
      }
    } else {
      h.pos = {
        x: h.pos.x + (dx / dist) * remaining,
        y: h.pos.y + (dy / dist) * remaining,
      };
      h.angle = Math.atan2(dy, dx);
      remaining = 0;
    }
  }
  return h;
}
