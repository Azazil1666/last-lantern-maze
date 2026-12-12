// hud.js — the counted run, readable at a glance and in a downscaled screenshot:
// level + biome, the light timer, how far behind the Hollow King is, steps, sparks,
// keys held, the two priced choices ([FLARE -8s] / [CUT THREAD -15s]) as real
// 52px-tall buttons, the count strip, a message line, and the title / clear /
// caught / dark overlays. Cream on ink-teal throughout (PALETTE: ~15:1, past AA);
// sentence-case labels, huge tabular numbers, nothing below 15px at 1280 wide.
//
// Contract: drawHud(ctx, state, W=1280, H=720). HUD_BUTTONS holds the live button
// rects in canvas coordinates (refreshed every draw) so input.js / the integrator
// can hit-test clicks; each entry is { id, action, x, y, w, h, label, cost, key }.
import { COUNT_STRIP, FONTS, PALETTE, TUNING } from './config.js';
import { drawKey, keyStyle } from './render.js';

const TOP_H = 96; // top stat strip
const BOTTOM_H = 36; // count strip
const BTN_W = 186;
const BTN_H = 52; // tap target: past the 48px accessibility floor

/** Live button rects, in canvas coordinates. Mutated in place by drawHud. */
export const HUD_BUTTONS = [
  { id: 'flare', action: 'flare', x: 0, y: 0, w: BTN_W, h: BTN_H, label: 'Flare', cost: TUNING.light.flareCostSeconds, key: 'F' },
  { id: 'cut', action: 'cut', x: 0, y: 0, w: BTN_W, h: BTN_H, label: 'Cut thread', cost: TUNING.light.cutCostSeconds, key: 'C' },
];

/** Button rects for a given canvas size (also refreshes HUD_BUTTONS). */
export function hudButtons(W = 1280, H = 720) {
  const y = (TOP_H - BTN_H) / 2;
  HUD_BUTTONS[0].x = W - 16 - BTN_W * 2 - 12;
  HUD_BUTTONS[0].y = y;
  HUD_BUTTONS[1].x = W - 16 - BTN_W;
  HUD_BUTTONS[1].y = y;
  void H;
  return HUD_BUTTONS;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function statBlock(ctx, x, label, value, valueColour, sub) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 15px ${FONTS.hud}`;
  ctx.fillText(label, x, 30);
  ctx.fillStyle = valueColour;
  ctx.font = `800 38px ${FONTS.hud}`;
  ctx.fillText(value, x, 72);
  if (sub) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 15px ${FONTS.hud}`;
    ctx.fillText(sub, x, 90);
  }
  return ctx.measureText(value).width;
}

export function drawHud(ctx, state, W = 1280, H = 720) {
  const now = typeof state.now === 'number' ? state.now : 0;
  try {
    ctx.fontVariantNumeric = 'tabular-nums';
  } catch {
    // Older canvas: numbers still render, just not tabular.
  }

  // --- top strip ---
  ctx.fillStyle = 'rgba(10,20,17,0.94)';
  ctx.fillRect(0, 0, W, TOP_H);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(0, TOP_H - 3, W, 3);

  const biomeName = (state.biome && state.biome.name) || '';
  // Level + biome: the "where am I" block.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 15px ${FONTS.hud}`;
  ctx.fillText('Level', 18, 30);
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `800 38px ${FONTS.hud}`;
  ctx.fillText(String(state.level ?? 1), 18, 72);
  ctx.fillStyle = PALETTE.gold;
  // Fit long biome names ("The Hollow Throne") inside the level block so they
  // never collide with the Light stat beside it.
  let biomeSize = 17;
  ctx.font = `700 ${biomeSize}px ${FONTS.hud}`;
  while (biomeSize > 13 && ctx.measureText(biomeName).width > 138) {
    biomeSize -= 1;
    ctx.font = `700 ${biomeSize}px ${FONTS.hud}`;
  }
  ctx.fillText(biomeName, 18, 91);

  // Light timer: red and pulsing under the warning threshold.
  const secondsLeft = state.light ? state.light.secondsLeft : 0;
  const low = secondsLeft <= TUNING.light.lowWarningSeconds && state.phase === 'play';
  const timerColour = low ? (Math.sin(now * 8) > 0 ? '#ff6b5e' : PALETTE.danger) : PALETTE.cream;
  statBlock(ctx, 168, 'Light left', formatClock(secondsLeft), timerColour, low ? 'Find sparks or exit' : 'Light is life');

  // The rival counter: how far behind the King walks your thread.
  const behind = state.king ? state.king.distanceBehind : null;
  const kingActive = state.king && state.king.active !== false && behind !== null && behind !== undefined;
  const kingText = kingActive ? `${Math.max(0, Math.round(behind))}m` : '—';
  const kingDanger = kingActive && behind <= TUNING.king.warnDistanceCells;
  statBlock(
    ctx,
    322,
    'King behind you',
    kingText,
    kingDanger ? '#ff6b5e' : PALETTE.danger,
    kingActive ? (kingDanger ? 'He is close!' : 'On your thread') : 'Not yet awake',
  );

  statBlock(ctx, 512, 'Steps', String(state.steps ?? 0), PALETTE.cream, 'Counted run');
  const sparks = state.sparks || { got: 0, total: 0 };
  statBlock(ctx, 622, 'Sparks', `${sparks.got ?? 0}/${sparks.total ?? 0}`, PALETTE.gold, `+${TUNING.light.sparkBonusSeconds}s light each`);

  // Keys held: glyph + shape symbol per key, or an honest "none".
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 15px ${FONTS.hud}`;
  ctx.textAlign = 'left';
  ctx.fillText('Keys', 742, 30);
  const held = state.keysHeld || [];
  if (held.length === 0) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 20px ${FONTS.hud}`;
    ctx.fillText('none', 742, 66);
  } else {
    held.slice(0, 3).forEach((key, i) => {
      const style = keyStyle(typeof key === 'string' ? key : key.colour || key.color || key.id);
      const kx = 758 + i * 44;
      drawKey(ctx, kx, 56, 17, style.color);
      if (style.symbol) {
        ctx.fillStyle = style.color;
        ctx.font = `800 17px ${FONTS.hud}`;
        ctx.textAlign = 'center';
        ctx.fillText(style.symbol, kx + 14, 40);
        ctx.textAlign = 'left';
      }
    });
  }

  // --- priced choice buttons: the cost is on the button, always ---
  const buttons = hudButtons(W, H);
  for (const btn of buttons) drawButton(ctx, btn, state, now);

  // --- bottom count strip: the scope of the game, on every frame ---
  ctx.fillStyle = 'rgba(10,20,17,0.94)';
  ctx.fillRect(0, H - BOTTOM_H, W, BOTTOM_H);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(0, H - BOTTOM_H, W, 2);
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `800 19px ${FONTS.hud}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.countStrip || COUNT_STRIP, W / 2, H - BOTTOM_H / 2 + 1);
  // seed, small at the right end of the strip (shareable runs)
  if (state.seed !== undefined && state.seed !== null) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 15px ${FONTS.hud}`;
    ctx.textAlign = 'right';
    ctx.fillText(`Seed ${state.seed}`, W - 14, H - BOTTOM_H / 2 + 1);
  }

  // --- message line: one sentence, pill-backed so it survives any floor ---
  if (state.message) {
    ctx.font = `700 20px ${FONTS.hud}`;
    const tw = ctx.measureText(state.message).width;
    const w = Math.min(W - 40, tw + 44);
    const x = (W - w) / 2;
    const y = H - BOTTOM_H - 56;
    ctx.fillStyle = 'rgba(10,20,17,0.92)';
    roundRect(ctx, x, y, w, 44, 22);
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = PALETTE.cream;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.message, W / 2, y + 23);
  }

  // --- phase overlays ---
  if (state.phase === 'title') drawTitle(ctx, state, W, H, now);
  else if (state.phase === 'clear') drawClear(ctx, state, W, H);
  else if (state.phase === 'caught') drawEnd(ctx, state, W, H, 'The King caught your thread', 'He walks the path you walked. Cut the thread, or outrun your own trail.');
  else if (state.phase === 'dark') drawEnd(ctx, state, W, H, 'Your light went out', 'Sparks in dead ends buy light. Wrong turns spend it. Choose the detour on purpose.');
}

function drawButton(ctx, btn, state, now) {
  const secondsLeft = state.light ? state.light.secondsLeft : 0;
  const affordable = secondsLeft > btn.cost;
  const flared = btn.id === 'flare' && typeof state.flareUntil === 'number' && now < state.flareUntil;
  ctx.fillStyle = flared ? '#5a3d08' : affordable ? '#1d2f27' : '#241a1a';
  roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 14);
  ctx.fill();
  ctx.strokeStyle = flared ? PALETTE.goldBright : affordable ? PALETTE.gold : '#8a5a52';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Label over price, price in gold so the cost is the thing you see. Two lines
  // keep "Cut thread / −15s light" clear of the key chip at any font rendering.
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = affordable ? PALETTE.cream : PALETTE.muted;
  ctx.font = `800 20px ${FONTS.hud}`;
  const label = btn.id === 'flare' ? 'Flare' : 'Cut thread';
  ctx.fillText(label, btn.x + 16, btn.y + 17);
  ctx.fillStyle = affordable ? PALETTE.gold : PALETTE.danger;
  ctx.font = `800 18px ${FONTS.hud}`;
  ctx.fillText(`−${btn.cost}s light`, btn.x + 16, btn.y + 39);
  // key hint chip
  const chipW = 34;
  const chipX = btn.x + btn.w - chipW - 10;
  const chipY = btn.y + (btn.h - 30) / 2;
  ctx.fillStyle = 'rgba(255,243,214,0.14)';
  roundRect(ctx, chipX, chipY, chipW, 30, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,243,214,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `800 17px ${FONTS.hud}`;
  ctx.textAlign = 'center';
  ctx.fillText(btn.key, chipX + chipW / 2, chipY + 16);
}

function panel(ctx, W, H, w, h) {
  const x = (W - w) / 2;
  const y = (H - h) / 2;
  ctx.fillStyle = 'rgba(6,12,10,0.45)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(13,26,21,0.96)';
  roundRect(ctx, x, y, w, h, 22);
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 3;
  ctx.stroke();
  return { x, y, w, h };
}

function centred(ctx, text, x, y, font, colour) {
  ctx.font = font;
  ctx.fillStyle = colour;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function drawTitle(ctx, state, W, H, now) {
  const p = panel(ctx, W, H, 760, 430);
  const cx = W / 2;
  centred(ctx, 'LAST LANTERN', cx, p.y + 74, `800 64px ${FONTS.display}`, PALETTE.goldBright);
  centred(ctx, '60 mazes. One golden thread. The Hollow King behind you.', cx, p.y + 126, `600 21px ${FONTS.hud}`, PALETTE.cream);
  const lines = [
    'Reach the gold EXIT before your light runs out.',
    'The King walks your own thread toward you — watch the metres.',
    `Flare the map for −${TUNING.light.flareCostSeconds}s, or cut the thread for −${TUNING.light.cutCostSeconds}s and lose him.`,
    'Sparks in dead ends pay light back. Keys ring bells. Bells wake hunters.',
  ];
  lines.forEach((line, i) => {
    centred(ctx, line, cx, p.y + 178 + i * 34, `600 19px ${FONTS.hud}`, PALETTE.muted);
  });
  const pulse = 0.72 + Math.sin(now * 4) * 0.28;
  ctx.globalAlpha = pulse;
  centred(ctx, 'Press Enter or click to light the lantern', cx, p.y + 338, `800 24px ${FONTS.hud}`, PALETTE.gold);
  ctx.globalAlpha = 1;
  centred(ctx, 'Move WASD / arrows · F flare · C cut · M mute · P pause', cx, p.y + 382, `600 17px ${FONTS.hud}`, PALETTE.muted);
  void state;
}

function drawStars(ctx, cx, y, stars) {
  const total = 3;
  const earned = Math.max(0, Math.min(total, Math.round(stars || 0)));
  for (let i = 0; i < total; i++) {
    const x = cx + (i - 1) * 86;
    const r = 34;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const ang = (k / 10) * Math.PI * 2 - Math.PI / 2;
      const rad = k % 2 === 0 ? r : r * 0.45;
      const px = x + Math.cos(ang) * rad;
      const py = y + Math.sin(ang) * rad;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = i < earned ? PALETTE.gold : 'rgba(255,243,214,0.16)';
    ctx.fill();
    ctx.strokeStyle = i < earned ? PALETTE.goldBright : 'rgba(255,243,214,0.4)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
}

function drawClear(ctx, state, W, H) {
  const p = panel(ctx, W, H, 700, 440);
  const cx = W / 2;
  centred(ctx, 'Level clear', cx, p.y + 62, `800 54px ${FONTS.display}`, PALETTE.good);
  drawStars(ctx, cx, p.y + 138, state.stars);
  const elapsed = state.timeElapsed ?? state.elapsed ?? state.time ?? null;
  const lightLeft = state.light ? state.light.secondsLeft : null;
  const rows = [
    ['Time', elapsed !== null ? formatClock(elapsed) : '—'],
    ['Light left', lightLeft !== null ? formatClock(lightLeft) : '—'],
    ['Steps', String(state.steps ?? 0)],
    ['Sparks', `${(state.sparks && state.sparks.got) ?? 0}/${(state.sparks && state.sparks.total) ?? 0}`],
  ];
  rows.forEach(([label, value], i) => {
    const x = cx - 210 + (i % 2) * 240;
    const y = p.y + 216 + Math.floor(i / 2) * 74;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 16px ${FONTS.hud}`;
    ctx.fillText(label, x, y);
    ctx.fillStyle = PALETTE.cream;
    ctx.font = `800 34px ${FONTS.hud}`;
    ctx.fillText(value, x, y + 34);
  });
  const next = (state.level ?? 1) + 1;
  centred(ctx, `Press Enter for level ${next}`, cx, p.y + 392, `800 24px ${FONTS.hud}`, PALETTE.gold);
}

function drawEnd(ctx, state, W, H, title, advice) {
  const p = panel(ctx, W, H, 720, 360);
  const cx = W / 2;
  centred(ctx, title, cx, p.y + 76, `800 44px ${FONTS.display}`, PALETTE.danger);
  // wrap the advice by hand at a readable measure
  const words = advice.split(' ');
  const lines = [];
  let line = '';
  ctx.font = `600 20px ${FONTS.hud}`;
  for (const word of words) {
    if (ctx.measureText(`${line} ${word}`).width > 600 && line) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => centred(ctx, l, cx, p.y + 140 + i * 32, `600 20px ${FONTS.hud}`, PALETTE.cream));
  const statsY = p.y + 140 + lines.length * 32 + 34;
  centred(
    ctx,
    `Level ${state.level ?? 1} · Steps ${state.steps ?? 0} · Sparks ${(state.sparks && state.sparks.got) ?? 0}/${(state.sparks && state.sparks.total) ?? 0}`,
    cx,
    statsY,
    `700 20px ${FONTS.hud}`,
    PALETTE.muted,
  );
  centred(ctx, 'Press R or Enter to try again', cx, p.y + 312, `800 24px ${FONTS.hud}`, PALETTE.gold);
}
