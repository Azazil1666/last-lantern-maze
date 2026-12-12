// input.js — keyboard + mouse for LAST LANTERN. Held keys steer (WASD / arrows,
// most-recent direction wins so corners feel instant), one-shot keys fire actions
// (F flare, C cut thread, M mute, P pause, Enter/Space confirm, R restart), and
// pointer presses hit-test the HUD buttons before falling through to click-to-move.
//
// Contract:
//   const input = new Input();
//   input.attach(canvas, { onAction(name), onClick(x, y) });  // x,y in 1280x720 space
//   input.dir()        -> { x, y, name } | null   current steering direction
//   input.held         -> Set of held direction names ('up'|'down'|'left'|'right')
//   input.pressed      -> Set of one-shot names since last consumePressed()
//   input.detach()     -> remove every listener
//   dirFromKeys(held)  -> same shape as dir(), from any Set/array of names or keys
// Headless-safe: attach() with no canvas / no DOM returns false and does nothing.
import { HUD_BUTTONS } from './hud.js';

const KEY_DIRS = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};

const KEY_ACTIONS = {
  KeyF: 'flare',
  KeyC: 'cut',
  KeyM: 'mute',
  KeyP: 'pause',
  Escape: 'pause',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  Space: 'confirm',
  KeyR: 'restart',
};

const DIR_VECTORS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/**
 * Steering direction from a set of held names ('up'…) or raw key codes ('KeyW'…).
 * Later entries win on conflict, so the newest press steers. Returns null if idle.
 */
export function dirFromKeys(held) {
  if (!held) return null;
  let winner = null;
  for (const entry of held) {
    const name = DIR_VECTORS[entry] ? entry : KEY_DIRS[entry];
    if (name) winner = name;
  }
  if (!winner) return null;
  const v = DIR_VECTORS[winner];
  return { x: v.x, y: v.y, name: winner };
}

export class Input {
  constructor() {
    this.held = new Set(); // direction names, insertion order = press order
    this.pressed = new Set(); // one-shot action/direction names awaiting consume
    this.canvas = null;
    this.callbacks = {};
    this._detachFns = [];
  }

  /** Current steering direction {x,y,name} or null. */
  dir() {
    return dirFromKeys(this.held);
  }

  isDown(name) {
    return this.held.has(name);
  }

  /** Drain one-shot presses (actions + direction taps) since the last call. */
  consumePressed() {
    const out = new Set(this.pressed);
    this.pressed.clear();
    return out;
  }

  attach(canvas, callbacks = {}) {
    if (!canvas || typeof canvas.addEventListener !== 'function') return false;
    if (typeof window === 'undefined') return false;
    this.detach();
    this.canvas = canvas;
    this.callbacks = callbacks || {};

    const on = (target, type, fn, options) => {
      target.addEventListener(type, fn, options);
      this._detachFns.push(() => target.removeEventListener(type, fn, options));
    };

    const keyOf = (event) => event.code || event.key;

    on(window, 'keydown', (event) => {
      const code = keyOf(event);
      const dirName = KEY_DIRS[code];
      const action = KEY_ACTIONS[code];
      // Arrows and Space scroll the page; in a game they never should.
      if (dirName || code === 'Space') event.preventDefault();
      if (event.repeat) return;
      if (dirName) {
        // Re-insert so the newest direction wins in dirFromKeys order.
        this.held.delete(dirName);
        this.held.add(dirName);
        this.pressed.add(dirName);
      }
      if (action) {
        this.pressed.add(action);
        if (this.callbacks.onAction) this.callbacks.onAction(action, event);
      }
      if (this.callbacks.onKey) this.callbacks.onKey(code, event);
    });

    on(window, 'keyup', (event) => {
      const dirName = KEY_DIRS[keyOf(event)];
      if (dirName) {
        event.preventDefault();
        this.held.delete(dirName);
      }
    });

    // Losing focus mid-hold must not leave the flame running into a wall.
    on(window, 'blur', () => this.held.clear());
    if (typeof document !== 'undefined') {
      on(document, 'visibilitychange', () => {
        if (document.hidden) this.held.clear();
      });
    }

    on(canvas, 'pointerdown', (event) => {
      const pos = this._toCanvas(event);
      if (!pos) return;
      event.preventDefault();
      const btn = HUD_BUTTONS.find(
        (b) => pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h,
      );
      if (btn) {
        this.pressed.add(btn.action);
        if (this.callbacks.onAction) this.callbacks.onAction(btn.action, event);
        return;
      }
      if (this.callbacks.onClick) this.callbacks.onClick(pos.x, pos.y, event);
    });

    // Right-click is not a move order; keep the menu out of the maze.
    on(canvas, 'contextmenu', (event) => event.preventDefault());

    return true;
  }

  /** Client coordinates -> internal 1280x720 canvas coordinates. */
  _toCanvas(event) {
    const canvas = this.canvas;
    if (!canvas || typeof canvas.getBoundingClientRect !== 'function') return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const internalW = canvas.width || 1280;
    const internalH = canvas.height || 720;
    return {
      x: ((event.clientX - rect.left) / rect.width) * internalW,
      y: ((event.clientY - rect.top) / rect.height) * internalH,
    };
  }

  detach() {
    for (const fn of this._detachFns) fn();
    this._detachFns = [];
    this.held.clear();
    this.canvas = null;
  }

  /** Alias for detach(), for integrators that expect a destroy(). */
  destroy() {
    this.detach();
  }
}

export default Input;
