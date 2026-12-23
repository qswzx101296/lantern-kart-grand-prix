[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/qswzx101296/lantern-kart-grand-prix/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/qswzx101296/lantern-kart-grand-prix/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

# Lantern Kart Grand Prix

An original top-down kart racer set at a night-market festival. Eight karts
line up on the grid of a lantern-lit circuit; you start 8th and have three
laps to fight through the pack and cross the chequered line first.

## How to play

- **W A S D / arrow keys** — accelerate, steer, brake/reverse.
- **Hold the mouse** — steer toward the pointer with the throttle open.
- **SPACE / E / right-click** — use the item you are holding.
- **R** — restart the race. **M** — mute. **Enter** — start.

Drive through the golden gift boxes scattered on the track to pick up an item:

- 🔥 **Lantern Boost** — a burst of speed with a flame trail.
- 🫧 **Bubble Shield** — six seconds of protection from soap slicks.
- 🧼 **Soap Slick** — drop it behind you; rivals who hit it spin out.

Watch the big HUD: lap counter, race position, clock, held item, speedometer,
a progress bar with every kart on it, and a live minimap. Off-road grass is
slow, the kerbs are not your friend, and the seven AI rivals (Miso, Pico,
Juniper, Cobalt, Pepper, Willow and Biscuit) will use their own items against
you. Finish all three laps to see the results board, your total time and your
best lap, then race again.

All art is drawn in code on a Canvas 2D surface and every sound (engine,
countdown, pickups, boosts, spins, finish fanfare) is synthesized with
WebAudio — no assets, no downloads, no network.

## Run it

Static files, no build step:

```sh
node serve.ts        # then open http://localhost:8080
```

or serve `game/` with any static HTTP server and open `game/index.html`.

Hand in the entry (copies `game/` + `screenshots/` to `/output` and writes
`dossier.json`; outside the grader use `MAKEFUN_OUTPUT_DIR`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see [LICENSE](LICENSE).
