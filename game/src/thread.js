// thread.js — the golden thread and the Hollow King who walks it.
//
// LAST LANTERN's core mechanic: the flame-child drags a golden thread
// through the maze, recording every step as a continuous path. The Hollow
// King enters at the thread's start and walks the player's exact recorded
// trail toward them. He never pathfinds and never shortcuts — your own
// route is the thing hunting you. Cutting the thread (a priced choice in
// the HUD) makes him lose the trail entirely, at the cost of your map home.
//
// Coordinate convention (shared with hunters.js): positions are continuous
// floats in cell units. Cell (x, y) occupies [x, x+1) x [y, y+1), so a cell
// centre is (x + 0.5, y + 0.5). Distances are in cells; the HUD calls one
// cell "1m".

// ---------------------------------------------------------------------------
// Trail — the recorded golden thread.
// ---------------------------------------------------------------------------

const MIN_STEP = 0.04; // cells; moves smaller than this are not recorded
const MAX_POINTS = 24000; // beyond this, older points are decimated (below)

export class Trail {
  constructor() {
    // Each point: { x, y, t, d } where d is the cumulative path length in
    // cells from the trail's start to this point. d is non-decreasing, which
    // is what makes pointAtDistance() a binary search instead of a scan.
    this.points = [];
    this.cutCount = 0; // how many times the player has cut the thread
  }

  // Total path length in cells (0 when empty).
  get length() {
    const pts = this.points;
    return pts.length ? pts[pts.length - 1].d : 0;
  }

  get isEmpty() {
    return this.points.length === 0;
  }

  // The most recent recorded point, or null. Read-only: do not mutate.
  get head() {
    const pts = this.points;
    return pts.length ? pts[pts.length - 1] : null;
  }

  // Record the player's continuous position at time t (seconds).
  // Tiny moves are deduplicated so a 60fps game loop does not flood the
  // trail with thousands of near-identical points; the head point's time is
  // still refreshed so "when was the player last here" stays honest.
  record(x, y, t) {
    const pts = this.points;
    const last = pts[pts.length - 1];
    if (!last) {
      pts.push({ x, y, t, d: 0 });
      return;
    }
    const dx = x - last.x;
    const dy = y - last.y;
    const step = Math.hypot(dx, dy);
    if (step < MIN_STEP) {
      last.t = t;
      return;
    }
    pts.push({ x, y, t, d: last.d + step });
    if (pts.length > MAX_POINTS) this._decimate();
  }

  // A long run records tens of thousands of points. Halve the older half
  // by dropping every other point: retained points keep their cumulative
  // d, so length and pointAtDistance() stay exact and only the drawn
  // thread's oldest curves get slightly straighter. The recent thread —
  // the part the King is about to walk — keeps full resolution.
  _decimate() {
    const pts = this.points;
    const half = pts.length >> 1;
    const kept = [];
    for (let i = 0; i < half; i += 2) kept.push(pts[i]);
    for (let i = half; i < pts.length; i++) kept.push(pts[i]);
    this.points = kept;
  }

  // Interpolated position at path distance d cells from the trail's start.
  // Clamps to the trail's ends. Returns null for an empty trail.
  pointAtDistance(d) {
    const pts = this.points;
    if (!pts.length) return null;
    if (d <= 0) return { x: pts[0].x, y: pts[0].y };
    const total = pts[pts.length - 1].d;
    if (d >= total) {
      const head = pts[pts.length - 1];
      return { x: head.x, y: head.y };
    }
    // Binary search: first point with point.d >= d.
    let lo = 0;
    let hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].d < d) lo = mid + 1;
      else hi = mid;
    }
    const b = pts[lo];
    const a = pts[lo - 1];
    const span = b.d - a.d;
    const f = span > 0 ? (d - a.d) / span : 0;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  // Cut the thread: the King loses the trail, the player loses the way home.
  // Returns the length of thread destroyed, in cells (for HUD/score text).
  cut() {
    const lost = this.length;
    this.points.length = 0;
    this.cutCount += 1;
    return lost;
  }

  // Snapshot for drawing: the live points array (read-only — the renderer
  // must not mutate it) plus the total length. Returned by reference on
  // purpose: copying tens of thousands of points every frame is waste.
  snapshot() {
    return { points: this.points, length: this.length };
  }
}

// ---------------------------------------------------------------------------
// King — walks the recorded trail toward the player.
//
// The King is modelled as a distance along the trail, not a free position:
// he can only ever be somewhere the player has already been. He aims for
// (trail.length - delay) and advances toward it at most speedCellsPerSec,
// so a sprinting player genuinely opens the gap and a dawdling one watches
// it close. The delay itself shrinks slowly over time, and much faster
// while the player idles — standing still is how the King catches you.
// ---------------------------------------------------------------------------

const DELAY_SHRINK_PER_SEC = 0.02; // baseline: the King always gains
const IDLE_SHRINK_PER_SEC = 0.35; // extra shrink while the player idles
const IDLE_SPEED = 0.12; // cells/sec below which the player counts as idle
// The delay may shrink all the way to zero: a player who stands still long
// enough must actually be reached, not stared at from a polite distance.
// (A floor here once made idling uncatchable — caught by the test harness.)
const MIN_DELAY = 0;
const CATCH_RADIUS = 0.45; // cells; closer than this and he has you

export class King {
  // delayCells: how far behind the player's trail-head the King starts,
  // measured along the thread. Bigger mazes / later levels pass smaller.
  // graceSeconds: opening grace before he starts walking at all
  // (config TUNING.king.startDelaySeconds); not restored by a thread cut.
  constructor(delayCells = 14, graceSeconds = 0) {
    this.baseDelay = delayCells;
    this.delay = delayCells; // current delay; shrinks over the run
    this.graceLeft = graceSeconds;
    this.pos = { x: 0, y: 0 }; // continuous position, cell units
    this.distance = 0; // King's own distance along the trail, in cells
    this.distanceBehind = delayCells; // cells of thread between King and player
    this.active = false; // true once he has entered the maze
    this.caught = false; // true once he reaches the player
    this.idleTime = 0; // seconds the player has been (near-)stationary
    this._lastPlayerPos = null;
  }

  // Advance the King. Call once per frame.
  //   trail             — the player's Trail
  //   playerPos         — { x, y } continuous player position
  //   dt                — seconds since last frame
  //   speedCellsPerSec  — the King's maximum walking speed along the thread
  update(trail, playerPos, dt, speedCellsPerSec) {
    if (this.caught) return;
    if (!(dt > 0)) dt = 0;

    // The thread was cut (or a fresh level started): the King loses the
    // trail completely and must re-enter from the new thread's start with
    // a fresh delay. This is what the player paid light-seconds for.
    if (trail.isEmpty || trail.length < this.distance) {
      this.active = false;
      this.distance = 0;
      this.delay = this.baseDelay;
      this.distanceBehind = this.baseDelay;
      this.idleTime = 0;
      this._lastPlayerPos = { x: playerPos.x, y: playerPos.y };
      const start = trail.head;
      if (start) this.pos = { x: start.x, y: start.y };
      return;
    }

    // Is the player idling? Idling is what lets the King close in.
    if (this._lastPlayerPos && dt > 0) {
      const moved = Math.hypot(
        playerPos.x - this._lastPlayerPos.x,
        playerPos.y - this._lastPlayerPos.y,
      );
      if (moved / dt < IDLE_SPEED) this.idleTime += dt;
      else this.idleTime = 0;
    }
    this._lastPlayerPos = { x: playerPos.x, y: playerPos.y };

    // The delay shrinks: slowly always, fast while the player stands still.
    const shrink =
      DELAY_SHRINK_PER_SEC + (this.idleTime > 0 ? IDLE_SHRINK_PER_SEC : 0);
    this.delay = Math.max(MIN_DELAY, this.delay - shrink * dt);

    // Opening grace: he has not started walking yet, whatever the thread
    // looks like. The delay does not shrink during grace either — the
    // shrink above is undone by simply not counting these seconds.
    if (this.graceLeft > 0) {
      this.graceLeft -= dt;
      this.delay = Math.min(this.baseDelay, this.delay + shrink * dt);
      this.active = false;
      const start = trail.points[0];
      this.pos = { x: start.x, y: start.y };
      this.distanceBehind = trail.length;
      return;
    }

    // He enters once the thread is longer than the delay: until then he is
    // still outside the maze, waiting at the thread's start.
    const target = trail.length - this.delay;
    if (target < 0) {
      this.active = false;
      const start = trail.points[0];
      this.pos = { x: start.x, y: start.y };
      this.distanceBehind = trail.length; // all of the thread is still his to walk
      return;
    }
    this.active = true;

    // Walk toward the target distance, capped at his walking speed. If the
    // player sprints, the target runs away faster than he can follow and
    // the gap honestly grows; if the player backtracks toward him, the
    // target comes to meet him and he does not need to move at all.
    // Note: target never decreases while the thread is intact (the trail
    // only grows and the delay only shrinks), so the King never needs to
    // retreat. A player backtracking along the thread walks toward him
    // physically, and the proximity catch below handles that meeting.
    const maxStep = speedCellsPerSec * dt;
    if (this.distance < target) {
      this.distance = Math.min(target, this.distance + maxStep);
    }

    const here = trail.pointAtDistance(this.distance);
    if (here) this.pos = here;
    this.distanceBehind = Math.max(0, trail.length - this.distance);

    // Caught: physical proximity, not thread distance — looping back past
    // him in a corridor is just as fatal as letting him walk up the thread.
    const gap = Math.hypot(playerPos.x - this.pos.x, playerPos.y - this.pos.y);
    if (gap < CATCH_RADIUS) this.caught = true;
  }

  // Full reset for a new level (optionally with a new starting delay).
  reset(delayCells = this.baseDelay, graceSeconds = 0) {
    this.baseDelay = delayCells;
    this.delay = delayCells;
    this.graceLeft = graceSeconds;
    this.pos = { x: 0, y: 0 };
    this.distance = 0;
    this.distanceBehind = delayCells;
    this.active = false;
    this.caught = false;
    this.idleTime = 0;
    this._lastPlayerPos = null;
  }
}

// Danger 0..1 for audio heartbeat / HUD colour: 0 = far or not yet entered,
// 1 = on top of the player. Ramps up inside 12 cells of thread.
export function kingDanger(king) {
  if (king.caught) return 1;
  if (!king.active) return 0;
  const d = king.distanceBehind;
  if (d >= 12) return 0;
  return Math.min(1, Math.max(0, 1 - d / 12));
}

// HUD label, e.g. "KING 6m BEHIND". One cell of thread reads as one metre.
export function kingStateLabel(king) {
  if (king.caught) return 'THE KING HAS YOU';
  if (!king.active) return 'THE KING STIRS…';
  const m = Math.max(0, Math.round(king.distanceBehind));
  if (m <= 2) return 'KING CLOSE!';
  return `KING ${m}m BEHIND`;
}
