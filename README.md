# THREADKING — 60 Mazes, the King Walks Your Golden Thread

![make.fun competition](https://make.fun/badge/best-maze-game-20261212-1200.svg)
![rank](https://make.fun/badge/best-maze-game-20261212-1200/Azazil1666/last-lantern-maze/rank.svg)
![reward](https://make.fun/badge/best-maze-game-20261212-1200/Azazil1666/last-lantern-maze/reward.svg)

Built for the make.fun bounty [Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200).

**60 LEVELS · 5 BIOMES · 4 HUNTERS · 3 KEY COLOURS · ENDLESS SEEDS**

You drag a **golden thread** through a bright painted labyrinth — and the Hollow King
walks your exact recorded trail along it, counting down the metres in the HUD. Your
lantern light is vision and life at once: it shrinks as it burns. Reach the gold EXIT
before the light dies, and before he reaches you.

## How to play

- **The map fills as you go.** Every corridor you walk inks into the map panel; a flare
  shows the rest as ghost ink for 6 seconds without inking it permanently.
- **Wrong turns cost light.** Sparks wait in dead ends (+3s each), sprinting burns extra
  light, and a hunter's touch snuffs 6s — every detour is a priced decision.
- **Priced tools.** Flare the ghost map for 8s of light, or cut your thread for 15s —
  the King loses your trail, but you lose a star objective.
- **Keys ring bells.** Three key colours open shortcut doors on the route, and every
  door rings a bell that pulls the Bellwraith toward you. Closed doors block hunters.
- **Four hunters.** The Warden guards the exit half, the Bellwraith runs to rung bells,
  the Threadsniffer hunts your trail, the Lantern Thief beelines for you.
- **Timed and counted.** Light left, King distance, steps, sparks, score, keys and four
  run objectives are always on screen. Up to 3 stars per level.
- **Endless seeds.** Every level is procedural. Add `?seed=12345` to share an exact
  labyrinth, `?level=31` to jump into the Ember Mines.

Five biomes — Catacombs, Flooded Vault, Ember Mines, Thorn Court, The Hollow Throne —
hold twelve levels each, mazes growing from 15×15 to 41×41. The exit is always gold,
the King is always crimson, red always means danger.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys / WASD | Move |
| Shift (hold) | Sprint — faster, burns extra light |
| F | Flare: ghost map for 6s (−8s light) |
| C | Cut the thread (−15s light) |
| P | Pause |
| R | Restart the level |
| Enter / Space | Start, next level |
| Mouse / touch | Hold toward where you want to walk; buttons are tappable |

## Source layout

One clear job per file under `game/src/`:

- `config.js` — tuning, biomes, palette, key colours
- `maze-gen.js` — seeded generation, braiding, BFS routing
- `levels.js` — the sixty level definitions, stars, score
- `hunters.js` — four hunter behaviours, door-blocked routing
- `thread.js` — recording the golden thread, King replay, cut mechanic
- `render.js` — painted labyrinth, chunky walls, hero, King, exit beacon
- `hud.js` — counted HUD, priced tools, objectives, count strip
- `map.js` — the filling map panel with ghost-ink flare
- `input.js` — keyboard, mouse, touch
- `audio.js` — WebAudio oscillator sound, no audio files
- `main.js` — game state, level setup, screens, main loop

Canvas 2D, no assets, no network, no build step. Serve with `node serve.ts`, then open
http://localhost:8080. MIT licensed; see `LICENSE`.
