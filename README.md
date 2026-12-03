[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Hong47-cyber/hong47-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Hong47-cyber/hong47-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

# SENJA GP — Sunset Circuit

A top-down 2D racing game: 3 laps around a sunset coast circuit against five
AI rivals. Brake early for the hairpins, drift the S-curve, and mind the sand —
off the asphalt you are slow and dusty.

## How to play

- **↑ / W** — gas, **↓ / S** — brake / reverse, **← → / A D** — steer
- **Space** — handbrake / drift, **P** — pause, **M** — mute
- **Enter / Space / click** — start, restart
- 3 laps, 6 racers, live position, lap times, best lap, minimap.
- Checkpoints stop corner-cutting: a lap only counts when you pass them all.

## Run it

```sh
node serve.ts   # then open http://localhost:8080
```

No build step, no network: the game is static files (canvas 2D, WebAudio synth)
and plays fully offline in a desktop browser.

## Screenshots

`shots.json` lists the four staged shots: `1-play.jpg` (the cover — mid-race
in a corner), `2-start.jpg` (title + grid), `3-drift.jpg` (handbrake slide),
`4-finish.jpg` (results panel). Each is a real render of the game's own code
via `?shot=…&seed=7`.
