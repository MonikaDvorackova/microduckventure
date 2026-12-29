# MicroDuckventure

## ▶ [Play it in your browser](https://remifabre-microduckventure.static.hf.space/)

A calm exploration game. You pilot a small robot duck from the sea floor to the moons: you find webbed feet, a boat,
wings and a jetpack, collect gems, meet creatures and wander. A side room lets you pet the duck and paint it.

![The boat leaving the Earth at escape speed](docs/media/escape-speed.jpg)

Nothing to install, no account, no ads, nothing sent anywhere: the whole game is one HTML file and your progress
stays in your browser. It works on a phone and on a computer.

## Controls

- Computer: arrows or WASD steer, Shift goes fast, Space jumps or stops, 1 to 5 change vehicle, Escape pauses.
- Phone: one thumb anywhere steers, the orange button boosts, the small button jumps or stops.

## Run it yourself

```bash
npm install
npm run build        # -> dist/index.html, the whole game in one file: open it in a browser
npm run dev          # -> dist/dev.html, readable, with test hooks in window.DV
npm run check        # the quick check every change must pass (needs: npx playwright install)
```

## Ideas and versions made by players

Have an idea? [Write it in an issue](../../issues/new/choose), in any language. Ideas can become **player versions**:
separate playable copies of the game with their own link, credited to their author, that never change the main game.
The ones people love can be merged into it. (The agent that builds versions is not switched on yet: ideas wait in the
issues until it is.)

Want to write code? Read [AGENTS.md](AGENTS.md) first, then open a pull request. Every pull request runs
`npm run check`. Contributions are under the MIT licence ([CONTRIBUTING.md](CONTRIBUTING.md)).

## Where things are

`src/main.js` the game loop · `src/core/` rendering helpers, input, audio, music, saves · `src/game/` player,
vehicles, gems, quest, creatures, rings, storm · `src/world/` terrain, sea, sky, land, space · `src/duck/` the duck ·
`src/petting/` the side room · `src/template.html` the page and its first screen · `tools/` build and tests.

The history goes back to the game's first file, on 27 December 2026 (the game was called Duckventure until 29 December).
It was rebuilt from the recorded edits and from the copies of the source kept at each build, so some commits gather
several changes made between two builds. From 29 December on, each change is committed as it is made.

## Credits and licence

- The duck is the Microduck robot by Pollen Robotics: its real meshes, from
  [pollen-robotics/microduck_rl](https://github.com/pollen-robotics/microduck_rl) (Apache License 2.0), merged per body
  and decimated for the web. Nothing about the robot is generated. The licence grants no right to the names
  "Microduck" or "Pollen Robotics".
- The sea is based on [Abyssal Garden](https://github.com/Noniv/abyssal-garden) by Noniv (MIT License).
- [three.js](https://threejs.org) (MIT License).
- Everything else: MIT ([LICENSE](LICENSE)). Full notices: [NOTICE.md](NOTICE.md).
