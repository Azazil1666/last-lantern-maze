// main.js — LAST LANTERN: the integrator. Owns the game state and the one loop,
// and wires the single-job modules together: config (tuning), levels (the sixty),
// maze-gen (the labyrinth), thread (golden thread + Hollow King), hunters (the
// court), render (the painted world), hud (the counted run), map (fills as you
// go), input (keys + clicks) and audio (synthesised, no assets).
//
// Coordinate convention inside this file: continuous floats in cell units, cell
// (x, y) occupies [x, x+1) x [y, y+1), so a cell centre is (x + 0.5, y + 0.5).
// thread.js and hunters.js share that convention. render.js and map.js draw a
// position p at centre (p.x, p.y) in cell-index space (integer = cell centre),
// so buildState() shifts every continuous position by -0.5 before handing it
// over; pickups and doors are stored as integer cells, which is what those two
// modules already expect.
//
// The run: reach the gold exit before your light dies. Light is vision and
// life — the radius shrinks as the timer falls. The King walks your recorded
// thread toward you. Sparks in dead ends pay light back, key-doors shortcut
// but ring bells that pull hunters, flare reveals the map for 8s of light,
// cutting the thread loses the King for 15s and costs you your map home.
// 60 levels, 5 biomes, 4 hunters, 3 key colours, endless seeds (?seed=, ?level=).
//
// ?shot=cover|ember|map|clear stages a deterministic mid-run state by actually
// simulating the walk (trail, explored map, steps, King placement), then paints
// that state with the game's own renderer. No compositing, ever.
import { COUNT_STRIP, KEYS, TUNING } from './config.js';
import { TOTAL_LEVELS, levelDef, lightForSolution, scoreFor, starsFor } from './levels.js';
import { bfsDistances, bfsPath, generateMaze, mulberry32, pickSpread } from './maze-gen.js';
import { King, Trail, kingDanger } from './thread.js';
import { createHunter, hunterCaught, stepHunter } from './hunters.js';
import { drawWorld } from './render.js';
import { drawHud } from './hud.js';
import { drawMap } from './map.js';
import { Input } from './input.js';
import { LanternAudio } from './audio.js';

const W = TUNING.field.width; // 1280
const H = TUNING.field.height; // 720
const CELL = 64; // px per cell: ~20x11 cells on canvas, ~16x9 clear of HUD + map
const MAP_RECT = { x: 1004, y: 112, w: 252, h: 300 }; // map.js default panel
const PLAYER_SCREEN = { x: 470, y: 392 }; // where the flame sits: clear of strip + map
const EXPLORE_RADIUS = 2.2; // cells of map revealed around the flame

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const levelParam = Number.parseInt(params.get('level') ?? '', 10);
const baseSeed = Number.isInteger(seedParam) ? seedParam >>> 0 : null;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new LanternAudio();
const input = new Input();

let shiftHeld = false;
let lastAnnounced = '';

function announce(text) {
  if (!statusEl || text === lastAnnounced) return;
  lastAnnounced = text;
  statusEl.textContent = text;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function keyName(id) {
  const found = KEYS.find((k) => k.id === id);
  return found ? `${found.name} ${found.symbol}` : id;
}

// ---------------------------------------------------------------------------
// Level construction: maze, light budget, sparks, keys, doors, bells, hunters.
// ---------------------------------------------------------------------------

function seedForLevel(level, startLevel) {
  if (baseSeed === null) return undefined; // campaign seed inside levelDef
  // The first level played uses the shared seed exactly; later levels vary it
  // so an endless-seed run is not the same labyrinth at five sizes.
  return (baseSeed + Math.max(0, level - startLevel) * 7919) >>> 0;
}

function buildLevel(level, startLevel) {
  const def = levelDef(level, seedForLevel(level, startLevel));
  const maze = generateMaze(def.w, def.h, mulberry32(def.seed));
  const rng = mulberry32((def.seed ^ 0x9e3779b9) >>> 0);
  const dist = bfsDistances(maze, maze.start);
  const solution = maze.solution;
  const lightTotal = lightForSolution(def, solution.length);

  // Key-doors sit ON the solution (a real shortcut gate, never a decoration);
  // each key waits in a dead end reachable before its door, so the level is
  // always solvable in order. A brass bell hangs just before each door: open
  // the door and it rings, and bell-seekers come running.
  const doors = [];
  const pickups = [];
  const usedCells = new Set();
  def.keyColours.forEach((colour, i) => {
    const fraction = def.keyColours.length === 1 ? 0.55 : 0.42 + i * 0.18;
    let idx = clamp(Math.round(solution.length * fraction), 4, solution.length - 3);
    while (usedCells.has(`${solution[idx].x},${solution[idx].y}`) && idx < solution.length - 3) idx++;
    const doorCell = solution[idx];
    usedCells.add(`${doorCell.x},${doorCell.y}`);
    doors.push({ x: doorCell.x, y: doorCell.y, colour, open: false, solutionIndex: idx });
    const bellCell = solution[Math.max(0, idx - 2)];
    pickups.push({ kind: 'bell', x: bellCell.x, y: bellCell.y, colour, taken: false });
    const doorDist = dist[doorCell.y * maze.w + doorCell.x];
    const candidates = maze.deadEnds
      .filter((c) => !usedCells.has(`${c.x},${c.y}`))
      .map((c) => ({ c, d: dist[c.y * maze.w + c.x] }))
      .filter(({ d }) => d > 3 && d < doorDist - 4)
      .sort((a, b) => Math.abs(a.d - doorDist * 0.55) - Math.abs(b.d - doorDist * 0.55));
    const keyCell = candidates.length ? candidates[0].c : maze.deadEnds[0];
    if (keyCell) {
      usedCells.add(`${keyCell.x},${keyCell.y}`);
      pickups.push({ kind: 'key', x: keyCell.x, y: keyCell.y, colour, taken: false });
    }
  });

  // Sparks live in dead ends: the detour is the decision, the spark pays for it.
  const sparkCells = pickSpread(
    maze.deadEnds.filter((c) => !usedCells.has(`${c.x},${c.y}`)),
    def.sparks,
    rng,
    4,
  );
  for (const c of sparkCells) pickups.push({ kind: 'spark', x: c.x, y: c.y, taken: false });

  // Hunters spawn far from the start, spread out, in dead ends where possible.
  const farEnds = maze.deadEnds.filter(
    (c) => dist[c.y * maze.w + c.x] > solution.length * 0.35,
  );
  const spawns = pickSpread(farEnds.length ? farEnds : maze.deadEnds, def.hunterTypes.length, rng, 6);
  const hunters = def.hunterTypes.map((type, i) => {
    const spawn = spawns[i] || solution[Math.floor(solution.length * (0.6 + i * 0.1))] || maze.exit;
    return createHunter(type, maze, mulberry32((def.seed + 1013 * (i + 1)) >>> 0), spawn);
  });

  const firstStep = solution[1] || maze.exit;
  return {
    def,
    maze,
    phase: 'title', // title | play | clear | caught | dark
    paused: false,
    now: 0,
    elapsed: 0,
    player: {
      pos: { x: maze.start.x + 0.5, y: maze.start.y + 0.5 },
      dir: { x: Math.sign(firstStep.x - maze.start.x) || 1, y: Math.sign(firstStep.y - maze.start.y) },
      moving: false,
      cell: { x: maze.start.x, y: maze.start.y },
    },
    trail: new Trail(),
    king: new King(TUNING.king.cutSetbackCells + 2, TUNING.king.startDelaySeconds),
    hunters,
    pickups,
    doors,
    explored: new Set(),
    steps: 0,
    sparksGot: 0,
    sparksTotal: sparkCells.length,
    keysHeld: [],
    keysUsed: 0,
    bellsRung: 0,
    lightTotal,
    secondsLeft: lightTotal,
    flareUntil: -Infinity,
    bellRing: null,
    hunterCooldown: 0,
    lockedMessageAt: -Infinity,
    message: '',
    messageUntil: -Infinity,
    stars: 0,
    score: 0,
    clickTarget: null,
    cameraOverride: null,
  };
}

// ---------------------------------------------------------------------------
// Small state helpers
// ---------------------------------------------------------------------------

function lightRadius(game) {
  const fraction = clamp(game.secondsLeft / Math.max(1, game.lightTotal), 0, 1);
  const { maxRadiusCells, minRadiusCells } = TUNING.light;
  // Square-root falloff: the light visibly shrinks all run, but the last ten
  // seconds still show a readable corridor instead of a pinhole.
  return minRadiusCells + (maxRadiusCells - minRadiusCells) * Math.sqrt(fraction);
}

function setMessage(game, text, seconds = 3.5) {
  game.message = text;
  game.messageUntil = game.now + seconds;
  announce(text);
}

function revealAround(game, pos, radius = EXPLORE_RADIUS) {
  const cx = Math.floor(pos.x);
  const cy = Math.floor(pos.y);
  const r = Math.ceil(radius);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= game.maze.w || y >= game.maze.h) continue;
      if (Math.hypot(x + 0.5 - pos.x, y + 0.5 - pos.y) <= radius) {
        game.explored.add(`${x},${y}`);
      }
    }
  }
}

function saveProgress(level, stars) {
  try {
    const raw = window.localStorage.getItem(TUNING.storageKey);
    const prev = raw ? JSON.parse(raw) : {};
    window.localStorage.setItem(
      TUNING.storageKey,
      JSON.stringify({ level: Math.max(prev.level || 1, level), stars: (prev.stars || 0) + stars }),
    );
  } catch {
    // Storage can be off (private windows): progress then lasts this visit only.
  }
}

function savedLevel() {
  try {
    const raw = window.localStorage.getItem(TUNING.storageKey);
    const parsed = raw ? JSON.parse(raw) : null;
    return clamp(Math.round(parsed?.level) || 1, 1, TOTAL_LEVELS);
  } catch {
    return 1;
  }
}

// ---------------------------------------------------------------------------
// Movement with wall collision. Walls are line segments on cell edges; after
// moving, the flame (a circle) is pushed out of any segment it overlaps, which
// gives clean sliding along walls and around corners. Closed key-doors are
// solid squares. Hunters and the King never collide with the player this way:
// their touch is priced in light, his is the end of the run.
// ---------------------------------------------------------------------------

function wallSegments(game, pos) {
  const { maze } = game;
  const cx = Math.floor(pos.x);
  const cy = Math.floor(pos.y);
  const segments = [];
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      if (x < 0 || y < 0 || x >= maze.w || y >= maze.h) continue;
      const bits = maze.walls[y * maze.w + x];
      if (bits & 1) segments.push([x, y, x + 1, y]); // N
      if (bits & 2) segments.push([x + 1, y, x + 1, y + 1]); // E
      if (bits & 4) segments.push([x, y + 1, x + 1, y + 1]); // S
      if (bits & 8) segments.push([x, y, x, y + 1]); // W
    }
  }
  return segments;
}

function resolveCollisions(game) {
  const pos = game.player.pos;
  const r = TUNING.player.radius;
  for (let pass = 0; pass < 3; pass++) {
    for (const [x1, y1, x2, y2] of wallSegments(game, pos)) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len2 = dx * dx + dy * dy || 1;
      const t = clamp(((pos.x - x1) * dx + (pos.y - y1) * dy) / len2, 0, 1);
      const nearX = x1 + dx * t;
      const nearY = y1 + dy * t;
      const ox = pos.x - nearX;
      const oy = pos.y - nearY;
      const d = Math.hypot(ox, oy);
      if (d > 0 && d < r) {
        pos.x = nearX + (ox / d) * r;
        pos.y = nearY + (oy / d) * r;
      } else if (d === 0) {
        pos.y += r;
      }
    }
    for (const door of game.doors) {
      if (door.open) continue;
      const nearX = clamp(pos.x, door.x, door.x + 1);
      const nearY = clamp(pos.y, door.y, door.y + 1);
      const ox = pos.x - nearX;
      const oy = pos.y - nearY;
      const d = Math.hypot(ox, oy);
      if (d > 0 && d < r) {
        pos.x = nearX + (ox / d) * r;
        pos.y = nearY + (oy / d) * r;
      } else if (d === 0) {
        // Centre inside the door square (should not happen): leave by the
        // nearest edge.
        const exits = [
          [pos.x - door.x, -1, 0],
          [door.x + 1 - pos.x, 1, 0],
          [pos.y - door.y, 0, -1],
          [door.y + 1 - pos.y, 0, 1],
        ].sort((a, b) => a[0] - b[0]);
        pos.x += exits[0][1] * (exits[0][0] + r);
        pos.y += exits[0][2] * (exits[0][0] + r);
      }
    }
  }
  pos.x = clamp(pos.x, r, game.maze.w - r);
  pos.y = clamp(pos.y, r, game.maze.h - r);
}

// ---------------------------------------------------------------------------
// Priced choices and pickups
// ---------------------------------------------------------------------------

function doFlare(game) {
  if (game.phase !== 'play' || game.paused) return;
  const cost = TUNING.light.flareCostSeconds;
  if (game.secondsLeft <= cost) {
    setMessage(game, `Not enough light to flare (−${cost}s)`);
    return;
  }
  game.secondsLeft -= cost;
  game.flareUntil = game.now + TUNING.light.flareRevealSeconds;
  // The flare burns the whole labyrinth onto your map and shows the hunters.
  for (let y = 0; y < game.maze.h; y++) {
    for (let x = 0; x < game.maze.w; x++) game.explored.add(`${x},${y}`);
  }
  audio.flare();
  setMessage(game, `Flare! Whole map revealed, hunters shown (−${cost}s light)`);
}

function doCut(game) {
  if (game.phase !== 'play' || game.paused) return;
  const cost = TUNING.light.cutCostSeconds;
  if (game.secondsLeft <= cost) {
    setMessage(game, `Not enough light to cut the thread (−${cost}s)`);
    return;
  }
  game.secondsLeft -= cost;
  const lost = game.trail.cut();
  game.king.reset(TUNING.king.cutSetbackCells, 1.5);
  // You lose the map home: only the ground around your flame stays drawn.
  const keep = new Set();
  const cx = Math.floor(game.player.pos.x);
  const cy = Math.floor(game.player.pos.y);
  for (const key of game.explored) {
    const [x, y] = key.split(',').map(Number);
    if (Math.hypot(x - cx, y - cy) <= 3.5) keep.add(key);
  }
  game.explored = keep;
  revealAround(game, game.player.pos);
  game.trail.record(game.player.pos.x, game.player.pos.y, game.now);
  audio.cut();
  setMessage(game, `Thread cut — ${Math.round(lost)}m of gold gone. The King loses you (−${cost}s)`);
}

function collectPickups(game) {
  const pos = game.player.pos;
  for (const item of game.pickups) {
    if (item.taken || item.kind === 'bell') continue;
    if (Math.hypot(item.x + 0.5 - pos.x, item.y + 0.5 - pos.y) > 0.55) continue;
    item.taken = true;
    if (item.kind === 'spark') {
      game.sparksGot++;
      game.secondsLeft += TUNING.light.sparkBonusSeconds;
      audio.spark();
      setMessage(game, `Spark! +${TUNING.light.sparkBonusSeconds}s of light`, 2.2);
    } else if (item.kind === 'key') {
      game.keysHeld.push(item.colour);
      audio.key();
      setMessage(game, `${keyName(item.colour)} taken — its door will ring a bell`, 3);
    }
  }
}

function tryDoors(game) {
  const pos = game.player.pos;
  for (const door of game.doors) {
    if (door.open) continue;
    const nearX = clamp(pos.x, door.x, door.x + 1);
    const nearY = clamp(pos.y, door.y, door.y + 1);
    if (Math.hypot(pos.x - nearX, pos.y - nearY) > 0.5) continue;
    const heldAt = game.keysHeld.indexOf(door.colour);
    if (heldAt === -1) {
      if (game.now - game.lockedMessageAt > 3) {
        game.lockedMessageAt = game.now;
        setMessage(game, `Locked gate — needs the ${keyName(door.colour)}`, 2.5);
      }
      continue;
    }
    game.keysHeld.splice(heldAt, 1);
    game.keysUsed++;
    door.open = true;
    game.bellsRung++;
    game.bellRing = { x: door.x + 0.5, y: door.y + 0.5, t: game.now };
    audio.door();
    audio.bell();
    setMessage(game, 'Gate open — the bell rings. Hunters heard that.', 3.5);
  }
}

// ---------------------------------------------------------------------------
// The simulation step
// ---------------------------------------------------------------------------

function endRun(game, phase) {
  game.phase = phase;
  game.player.moving = false;
  if (phase === 'clear') {
    game.stars = starsFor({
      cleared: true,
      lightLeft: game.secondsLeft,
      lightSeconds: game.lightTotal,
      steps: game.steps,
      parSteps: game.maze.solution.length,
    });
    game.score = scoreFor({
      cleared: true,
      sparksCollected: game.sparksGot,
      keysUsed: game.keysUsed,
      bellsRung: game.bellsRung,
      lightLeft: game.secondsLeft,
    });
    audio.clear();
    saveProgress(Math.min(TOTAL_LEVELS, game.def.n + 1), game.stars);
    announce(`Level clear. ${game.stars} stars. Press Enter for the next level.`);
  } else if (phase === 'caught') {
    audio.caught();
    announce('The King caught your thread. Press R to try again.');
  } else if (phase === 'dark') {
    audio.caught();
    announce('Your light went out. Press R to try again.');
  }
}

function stepGame(game, dt) {
  if (game.phase !== 'play' || game.paused) return;
  game.elapsed += dt;
  const pos = game.player.pos;

  // Steering: held keys win; otherwise walk toward the clicked point.
  let move = input.dir();
  if (move) game.clickTarget = null;
  if (!move && game.clickTarget) {
    const dx = game.clickTarget.x - pos.x;
    const dy = game.clickTarget.y - pos.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.18 || game.now > game.clickTarget.until) game.clickTarget = null;
    else move = { x: dx / d, y: dy / d };
  }
  const sprinting = shiftHeld && move;
  game.player.moving = Boolean(move);
  if (move) {
    game.player.dir = { x: move.x, y: move.y };
    const speed = TUNING.player.speed * (sprinting ? TUNING.player.sprintMultiplier : 1);
    pos.x += move.x * speed * dt;
    pos.y += move.y * speed * dt;
    resolveCollisions(game);
    audio.step();
  }

  // Counted run: a step is entering a new cell.
  const cell = { x: Math.floor(pos.x), y: Math.floor(pos.y) };
  if (cell.x !== game.player.cell.x || cell.y !== game.player.cell.y) {
    game.player.cell = cell;
    game.steps++;
  }
  revealAround(game, pos);
  game.trail.record(pos.x, pos.y, game.now);
  collectPickups(game);
  tryDoors(game);

  // Light: vision and life, burning faster while sprinting.
  game.secondsLeft -= dt * (1 + (sprinting ? TUNING.player.sprintLightCost : 0));

  // The King walks your thread; the court hunts its own way.
  const kingSpeed = TUNING.king.speedCells + game.def.biomeIndex * TUNING.king.speedPerBiome;
  game.king.update(game.trail, pos, dt, kingSpeed);
  audio.kingNear(kingDanger(game.king));
  if (game.bellRing && game.now - game.bellRing.t > 8) game.bellRing = null;
  for (const hunter of game.hunters) {
    stepHunter(
      hunter,
      { maze: game.maze, player: pos, trail: game.trail, bellRing: game.bellRing, now: game.now },
      dt,
    );
  }
  game.hunterCooldown = Math.max(0, game.hunterCooldown - dt);
  if (game.hunterCooldown === 0) {
    for (const hunter of game.hunters) {
      if (!hunterCaught(hunter, pos)) continue;
      game.secondsLeft -= TUNING.light.hunterTouchCostSeconds;
      game.hunterCooldown = TUNING.light.hunterTouchCooldownSeconds;
      hunter.waitTimer = Math.max(hunter.waitTimer, 1.2);
      audio.cut();
      setMessage(
        game,
        `${hunter.name} touched your flame — −${TUNING.light.hunterTouchCostSeconds}s of light`,
        3,
      );
      break;
    }
  }

  // The exit first: reaching it on your last breath still counts.
  const exit = game.maze.exit;
  if (Math.hypot(exit.x + 0.5 - pos.x, exit.y + 0.5 - pos.y) < 0.5) {
    endRun(game, 'clear');
  } else if (game.king.caught) {
    endRun(game, 'caught');
  } else if (game.secondsLeft <= 0) {
    game.secondsLeft = 0;
    endRun(game, 'dark');
  }
}

// ---------------------------------------------------------------------------
// Camera and the render state. Screen position of a continuous point p is
// (p - camera) * CELL, because render.js centres integer cell coordinates.
// ---------------------------------------------------------------------------

function cameraFor(game) {
  if (game.cameraOverride) return game.cameraOverride;
  const pos = game.player.pos;
  const viewW = W / CELL;
  const viewH = H / CELL;
  // Follow the flame at its clear-of-HUD-and-map screen spot, allowing a few
  // cells of painted ink beyond the maze edge rather than pinning the flame
  // under the map panel on small mazes.
  return {
    x: clamp(pos.x - PLAYER_SCREEN.x / CELL, -5, Math.max(-5, game.maze.w + 5 - viewW)),
    y: clamp(pos.y - PLAYER_SCREEN.y / CELL, -4, Math.max(-4, game.maze.h + 4 - viewH)),
    cell: CELL,
  };
}

// Frame a staged shot: keep the player clear of the HUD strip and map panel,
// and pull the named points (King, exit, door, hunter) into the frame where
// geometry allows. Player constraints win; targets are best-effort.
function frameCamera(game, targets) {
  const pos = game.player.pos;
  const solveAxis = (playerCoord, targetCoords, playerRange, targetRange, bias) => {
    let lo = playerCoord - playerRange[1] / CELL;
    let hi = playerCoord - playerRange[0] / CELL;
    for (const t of targetCoords) {
      const tLo = t - targetRange[1] / CELL;
      const tHi = t - targetRange[0] / CELL;
      if (Math.max(lo, tLo) <= Math.min(hi, tHi)) {
        lo = Math.max(lo, tLo);
        hi = Math.min(hi, tHi);
      }
    }
    return lo + (hi - lo) * bias;
  };
  return {
    // Bias x toward the low end: the flame sits right-of-centre and the maze
    // fills the frame instead of trailing off into ink at the east edge.
    x: solveAxis(pos.x, targets.map((t) => t.x), [200, 880], [40, 980], 0.15),
    y: solveAxis(pos.y, targets.map((t) => t.y), [190, 580], [125, 665], 0.5),
    cell: CELL,
  };
}

function shifted(p) {
  return { x: p.x - 0.5, y: p.y - 0.5 };
}

function buildState(game) {
  // The drawn thread is sampled when very long; the King's trail stays exact.
  const points = game.trail.points;
  const stride = Math.max(1, Math.ceil(points.length / 2500));
  const drawnTrail = [];
  for (let i = 0; i < points.length; i += stride) drawnTrail.push(shifted(points[i]));
  if (points.length && (points.length - 1) % stride !== 0) {
    drawnTrail.push(shifted(points[points.length - 1]));
  }
  return {
    maze: game.maze,
    biome: game.def.biome,
    now: game.now,
    phase: game.phase,
    level: game.def.n,
    seed: game.def.seed,
    steps: game.steps,
    sparks: { got: game.sparksGot, total: game.sparksTotal },
    keysHeld: game.keysHeld.slice(),
    light: { secondsLeft: Math.max(0, game.secondsLeft), radiusCells: lightRadius(game) },
    king: {
      pos: shifted(game.king.pos),
      active: game.king.active,
      distanceBehind: game.king.distanceBehind,
    },
    player: { ...shifted(game.player.pos), dir: game.player.dir, moving: game.player.moving },
    hunters: game.hunters.map((h) => ({ ...h, pos: shifted(h.pos) })),
    trail: { points: drawnTrail },
    explored: game.explored,
    pickups: game.pickups,
    doors: game.doors,
    exitOpen: true,
    flareUntil: game.flareUntil,
    message: game.paused
      ? 'Paused — press P to resume'
      : game.now < game.messageUntil
        ? game.message
        : '',
    stars: game.stars,
    timeElapsed: game.elapsed,
    countStrip: COUNT_STRIP,
  };
}

function draw(game) {
  const state = buildState(game);
  drawWorld(ctx, state, cameraFor(game));
  drawHud(ctx, state, W, H);
  // Map last: it sits clear of the HUD strip, and stays bright beside the
  // title/clear panels instead of being dimmed under their overlay.
  drawMap(ctx, state, MAP_RECT);
}

// ---------------------------------------------------------------------------
// Shot staging: simulate a real walk along the solution, with honest wrong
// turns into dead ends (that is where the steps, thread branches and filled
// map come from), then place the King on the thread behind the flame.
// ---------------------------------------------------------------------------

function walkCells(game, cells) {
  // Walk centre-to-centre through a cell list, recording thread, explored map,
  // steps and pickups exactly as play does.
  for (let i = 1; i < cells.length; i++) {
    const from = { x: cells[i - 1].x + 0.5, y: cells[i - 1].y + 0.5 };
    const to = { x: cells[i].x + 0.5, y: cells[i].y + 0.5 };
    const segments = 10;
    for (let s = 1; s <= segments; s++) {
      game.player.pos = {
        x: from.x + ((to.x - from.x) * s) / segments,
        y: from.y + ((to.y - from.y) * s) / segments,
      };
      game.now += 1 / (segments * TUNING.player.speed);
      game.elapsed += 1 / (segments * TUNING.player.speed);
      game.trail.record(game.player.pos.x, game.player.pos.y, game.now);
      revealAround(game, game.player.pos);
    }
    game.player.dir = { x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) };
    const cell = { x: cells[i].x, y: cells[i].y };
    if (cell.x !== game.player.cell.x || cell.y !== game.player.cell.y) {
      game.player.cell = cell;
      game.steps++;
    }
    collectPickups(game);
  }
  game.player.moving = true;
}

function simulateWalk(game, finalIndex, targetSteps) {
  const solution = game.maze.solution;
  const final = clamp(finalIndex, 1, solution.length - 1);
  game.trail.record(game.player.pos.x, game.player.pos.y, 0);
  revealAround(game, game.player.pos);
  const visitedDeadEnds = new Set();
  let i = 0;
  while (i < final) {
    // A wrong turn, while there is still thread to spare: detour to a nearby
    // dead end and back, until the counted run reaches the staged length.
    // Never in the last stretch, so the King stays on the solution thread.
    const remainingSolution = final - i;
    if (game.steps + remainingSolution < targetSteps && i < final - 14 && i > 4) {
      let best = null;
      for (const end of game.maze.deadEnds) {
        const key = `${end.x},${end.y}`;
        if (visitedDeadEnds.has(key)) continue;
        const path = bfsPath(game.maze, solution[i], end);
        if (path.length < 4 || path.length > 11) continue;
        // Prefer detours that do not overshoot the staged step count.
        const gain = (path.length - 1) * 2;
        const overshoot = Math.max(0, game.steps + remainingSolution + gain - targetSteps);
        if (!best || overshoot < best.overshoot) best = { end, path, overshoot };
      }
      if (best) {
        visitedDeadEnds.add(`${best.end.x},${best.end.y}`);
        walkCells(game, best.path);
        walkCells(game, best.path.slice().reverse());
        continue;
      }
    }
    walkCells(game, [solution[i], solution[i + 1]]);
    i++;
  }
}

function placeKingBehind(game, metres) {
  const king = game.king;
  king.active = true;
  king.caught = false;
  king.graceLeft = 0;
  king.delay = metres;
  king.distance = Math.max(0, game.trail.length - metres);
  king.distanceBehind = metres;
  const at = game.trail.pointAtDistance(king.distance);
  if (at) king.pos = at;
}

function placeHunter(game, index, cell) {
  const hunter = game.hunters[index];
  if (!hunter || !cell) return;
  hunter.pos = { x: cell.x + 0.5, y: cell.y + 0.5 };
  hunter.cell = { x: cell.x, y: cell.y };
  hunter.targetCell = null;
  hunter.path = [];
}

function stageShot(name) {
  if (name === 'ember') {
    // Ember Mines: key-door, its bell and a hunter in frame, ember palette.
    const game = buildLevel(31, 31);
    const door = game.doors[0];
    const doorIndex = door ? door.solutionIndex : Math.floor(game.maze.solution.length * 0.5);
    simulateWalk(game, Math.max(8, doorIndex - 4), 196);
    // The verdigris key was earned on the way; its gate is still shut ahead.
    if (door && !game.keysHeld.includes(door.colour)) {
      const keyPickup = game.pickups.find((p) => p.kind === 'key' && p.colour === door.colour);
      if (keyPickup) keyPickup.taken = true;
      game.keysHeld.push(door.colour);
    }
    game.phase = 'play';
    game.secondsLeft = 47;
    placeKingBehind(game, 11);
    const ahead = game.maze.solution[Math.min(game.maze.solution.length - 1, doorIndex + 5)];
    placeHunter(game, 1, ahead); // the Bellwraith, past its own bell
    setMessage(game, 'Verdigris gate ahead — opening it rings the bell', 999);
    game.cameraOverride = frameCamera(game, [
      { x: door.x + 0.5, y: door.y + 0.5 },
      { x: ahead.x + 0.5, y: ahead.y + 0.5 },
      game.king.pos,
    ]);
    return game;
  }

  if (name === 'map') {
    // Flare moment: whole map revealed, hunters shown, King close, timer red.
    const game = buildLevel(7, 7);
    simulateWalk(game, Math.floor(game.maze.solution.length * 0.66), 164);
    game.phase = 'play';
    game.secondsLeft = 7;
    game.flareUntil = game.now + TUNING.light.flareRevealSeconds;
    for (let y = 0; y < game.maze.h; y++) {
      for (let x = 0; x < game.maze.w; x++) game.explored.add(`${x},${y}`);
    }
    placeKingBehind(game, 4);
    const ahead = game.maze.solution[
      Math.min(game.maze.solution.length - 1, Math.floor(game.maze.solution.length * 0.66) + 9)
    ];
    placeHunter(game, 0, ahead);
    setMessage(game, 'Flare! Whole map revealed, hunters shown (−8s light)', 999);
    game.cameraOverride = frameCamera(game, [game.king.pos, { x: ahead.x + 0.5, y: ahead.y + 0.5 }]);
    return game;
  }

  if (name === 'clear') {
    // The finish that lands: stars, time, steps over the maze just beaten.
    const game = buildLevel(7, 7);
    simulateWalk(game, game.maze.solution.length - 1, 168);
    game.secondsLeft = 24;
    placeKingBehind(game, 9);
    endRun(game, 'clear');
    game.message = '';
    game.messageUntil = -Infinity;
    // Frame the beaten maze around the clear panel, not just the exit cell.
    game.cameraOverride = { x: 0, y: 6.2, cell: CELL };
    return game;
  }

  // cover (default): mid-crisis. Light dying, King 6m behind on the thread,
  // counted run past two hundred steps, map part-filled, gold exit in frame.
  const game = buildLevel(7, 7);
  simulateWalk(game, Math.floor(game.maze.solution.length * 0.78), 212);
  game.phase = 'play';
  game.secondsLeft = 9;
  placeKingBehind(game, 6);
  const ahead = game.maze.solution[
    Math.min(game.maze.solution.length - 1, Math.floor(game.maze.solution.length * 0.78) + 9)
  ];
  placeHunter(game, 0, ahead);
  game.message = '';
  game.messageUntil = -Infinity;
  game.cameraOverride = frameCamera(game, [
    game.king.pos,
    { x: game.maze.exit.x + 0.5, y: game.maze.exit.y + 0.5 },
  ]);
  return game;
}

// ---------------------------------------------------------------------------
// Boot: shot mode paints one staged state; play mode runs the loop.
// ---------------------------------------------------------------------------

if (shotName) {
  const game = stageShot(shotName);
  // A fixed, flattering instant: pulses mid-swell, timer in its red phase.
  game.now = 10.35;
  if (game.flareUntil > 0) game.flareUntil = game.now + 2.5;
  if (game.message) game.messageUntil = game.now + 999;
  draw(game);
  window.__shotReady = true;
  // Keep repainting the same staged state so a screenshot taken at any moment
  // after load sees the identical frame.
  const repaint = () => {
    draw(game);
    requestAnimationFrame(repaint);
  };
  requestAnimationFrame(repaint);
} else {
  const startLevel = Number.isInteger(levelParam)
    ? clamp(levelParam, 1, TOTAL_LEVELS)
    : baseSeed !== null
      ? 1
      : savedLevel();
  let level = startLevel;
  let game = buildLevel(level, startLevel);
  revealAround(game, game.player.pos);
  game.trail.record(game.player.pos.x, game.player.pos.y, 0);
  announce('Last Lantern. Press Enter or click to light the lantern.');

  function loadLevel(next) {
    level = next;
    game = buildLevel(level, startLevel);
    game.phase = 'play';
    revealAround(game, game.player.pos);
    game.trail.record(game.player.pos.x, game.player.pos.y, 0);
    setMessage(game, `${game.def.title} — ${game.def.biome.epithet}. Reach the gold exit.`, 4);
  }

  function confirm() {
    audio.unlock();
    if (game.phase === 'title') {
      game.phase = 'play';
      setMessage(game, `${game.def.title} — reach the gold exit before your light dies.`, 4);
    } else if (game.phase === 'clear') {
      const wasFinal = level >= TOTAL_LEVELS;
      loadLevel(wasFinal ? TOTAL_LEVELS : level + 1);
      if (wasFinal) {
        setMessage(game, 'Endless seeds — the Throne again, a new labyrinth.', 4);
      }
    } else if (game.phase === 'caught' || game.phase === 'dark') {
      loadLevel(level);
    } else if (game.paused) {
      game.paused = false;
    }
  }

  input.attach(canvas, {
    onAction(action) {
      audio.unlock();
      if (action === 'flare') doFlare(game);
      else if (action === 'cut') doCut(game);
      else if (action === 'mute') {
        audio.setMuted(!audio.muted);
        setMessage(game, audio.muted ? 'Sound off (M)' : 'Sound on (M)', 1.8);
      } else if (action === 'pause') {
        if (game.phase === 'play') {
          game.paused = !game.paused;
          announce(game.paused ? 'Paused.' : 'Playing.');
        }
      } else if (action === 'restart') {
        if (game.phase !== 'title') loadLevel(level);
      } else if (action === 'confirm') {
        confirm();
      }
    },
    onClick(x, y) {
      audio.unlock();
      if (game.phase !== 'play') {
        confirm();
        return;
      }
      if (game.paused) return;
      // Click-to-move: walk toward the clicked point in the maze.
      const camera = cameraFor(game);
      game.clickTarget = {
        x: camera.x + x / CELL,
        y: camera.y + y / CELL,
        until: game.now + 3,
      };
    },
    onKey() {
      audio.unlock();
    },
  });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') shiftHeld = true;
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') shiftHeld = false;
  });
  window.addEventListener('blur', () => {
    shiftHeld = false;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.phase === 'play') game.paused = true;
  });

  canvas.focus();
  let last = performance.now();
  let accumulator = 0;
  const STEP = TUNING.step;
  function frame(nowMs) {
    requestAnimationFrame(frame);
    const frameDt = Math.min(0.25, Math.max(0, (nowMs - last) / 1000));
    last = nowMs;
    if (!game.paused) {
      game.now += frameDt;
      accumulator += frameDt;
      let guard = 0;
      while (accumulator >= STEP && guard < 15) {
        stepGame(game, STEP);
        accumulator -= STEP;
        guard++;
      }
      if (guard >= 15) accumulator = 0;
    } else {
      accumulator = 0;
    }
    draw(game);
  }
  requestAnimationFrame(frame);
}
