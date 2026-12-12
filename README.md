# LAST LANTERN — 60 Mazes, One Thread, the King Behind You

![make.fun competition](https://make.fun/badge/best-maze-game-20261212-1200.svg)
![rank](https://make.fun/badge/best-maze-game-20261212-1200/Azazil1666/last-lantern-maze/rank.svg)
![reward](https://make.fun/badge/best-maze-game-20261212-1200/Azazil1666/last-lantern-maze/reward.svg)

Built for the make.fun bounty [Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200).

**60 LEVELS · 5 BIOMES · 4 HUNTERS · 3 KEY COLOURS · ENDLESS SEEDS**

You are a flame-child dragging a golden thread through a dark, painted labyrinth. Your
lantern light is both your vision and your life: it shrinks as it burns, and when it dies,
so does the run. Behind you, the Hollow King walks your exact recorded trail along your own
thread, counting down the metres in the HUD. Reach the gold exit door before your light runs
out — and before he reaches you.

## How to play

- **Explore and the map fills.** The map panel draws every corridor you have walked, so the
  labyrinth becomes known exactly as fast as you dare to learn it.
- **Wrong turns cost light.** Sparks wait in dead ends (+3s of light each), so every detour
  is a priced decision: is that dead end worth the burn?
- **Priced tools.** Flare the whole map for 8 seconds of light, or cut your thread for 15 —
  the King loses your trail, but you lose your map home.
- **Keys ring bells.** Three key colours (verdigris ●, lapis ◆, rose ▲) open shortcut doors,
  and every door rings a bell that pulls hunters toward you.
- **Four hunters.** Patrols walk fixed beats, junction-leaners wait at crossings,
  trail-followers smell your thread, and bell-seekers run to any rung bell. A hunter's
  touch snuffs 6 seconds of light instead of ending the run.
- **Timed and counted.** Every run shows light remaining, steps, sparks, level and the
  King's distance. Finish with light to spare or walk a clean line to earn up to 3 stars
  per level.
- **Endless seeds.** Every level is procedural from its seed. Add `?seed=12345` to replay or
  share an exact labyrinth, and `?level=31` to jump into the Ember Mines.

The five biomes — Catacombs, Flooded Vault, Ember Mines, Thorn Court and The Hollow Throne —
hold twelve levels each, with mazes growing from 15×15 to 41×41 cells. The exit is always
gold, the King is always crimson, and red on screen always means danger.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys / WASD | Move |
| Shift (hold) | Sprint — faster, but burns extra light |
| F | Flare: reveal the whole map (−8s light) |
| C | Cut the thread: the King loses your trail (−15s light) |
| M | Toggle the map panel |
| P | Pause |
| R | Restart the level |
| Enter / Space | Confirm, start, next level |
| Mouse / touch | Click or tap toward where you want to walk; buttons are tappable |

## Scope

- 60 campaign levels across 5 biomes, 12 levels each, mazes from 15×15 to 41×41
- 4 hunter behaviours, 3 key colours with shape coding, sparks, bells and key-doors
- A filling map, a shrinking light radius, a golden thread and a King who replays it
- Stars and score per level, progress kept in the browser, endless shareable seeds
- Canvas 2D, no assets, no network, no build step — open `game/index.html` via a static
  server (`node serve.ts`, then http://localhost:8080)

## Source layout

One clear job per file under `game/src/`:

- `config.js` — tuning, palette, biomes, key colours
- `maze-gen.js` — seeded generation (recursive backtracker + braiding), BFS paths
- `levels.js` — the sixty level definitions, stars and score
- `hunters.js` — the four hunter behaviours and the Hollow King
- `thread.js` — recording and replaying the golden thread
- `render.js` — painting the labyrinth, light mask and characters
- `hud.js` — timer, counters, priced buttons, count strip
- `map.js` — the filling map panel
- `input.js` — keyboard, mouse and touch
- `audio.js` — WebAudio oscillator sound, no audio files
- `main.js` — game state, screens and the main loop

MIT licensed; see `LICENSE`.
