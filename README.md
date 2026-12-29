# MicroDuckventure

A calm exploration game in your browser: pilot a small robot duck from the sea floor to the moons.

## ▶ [Play it](https://remifabre-microduckventure.static.hf.space/)

On a phone or a computer. Nothing to install, no account, no ads, nothing sent anywhere.

![The sea floor, the boat, the sky over the home island, and the black hole](docs/media/tour.jpg)

You find webbed feet, a boat, wings and a jetpack, collect gems, meet creatures and wander. A side room lets you pet
the duck and paint it. The whole game is one HTML file, and your progress stays in your browser.

## Controls

- **Computer**: arrows or WASD steer, Shift goes fast (press it again for a faster gear), Space jumps or stops,
  1 to 5 change vehicle, C takes a postcard, Escape pauses.
- **Phone**: one thumb anywhere steers, BOOST goes fast, the small button jumps or stops, the arrows beside the
  vehicle's name change vehicle.

## Ideas and player versions

Have an idea? [Write it in an issue](../../issues/new/choose), in any language. Ideas can become **player
versions**: separate copies of the game with their own link, credited to their author, that never change the main
game. The best ones can be merged into it. (The agent that builds versions is not switched on yet: ideas wait in the
issues until it is.)

Want to write code? Read [AGENTS.md](AGENTS.md), then open a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Run it yourself

```bash
npm install
npm run build    # dist/index.html: the whole game in one file
npm run dev      # dist/dev.html: readable, with test hooks in window.DV
npm run check    # the quick check every pull request must pass (first: npx playwright install)
```

<details>
<summary>Where things are in the code</summary>

`src/main.js` the game loop · `src/core/` rendering helpers, input, audio, music, saves · `src/game/` player,
vehicles, gems, quest, creatures, rings, storm · `src/world/` terrain, sea, sky, land, space · `src/duck/` the duck ·
`src/petting/` the side room · `src/template.html` the page and its first screen · `tools/` build and tests.

</details>

<details>
<summary>About the history</summary>

The history starts with the game's first file, on 27 December 2026; the game was called Duckventure until
29 December. It was rebuilt from the recorded edits and from the copies of the source kept at each build, so some
commits gather several changes. Since 29 December each change is committed as it is made.

</details>

## Credits and licence

- The duck is the Microduck robot by Pollen Robotics, made from its real meshes in
  [pollen-robotics/microduck_rl](https://github.com/pollen-robotics/microduck_rl) (Apache License 2.0). The licence
  gives no right to the names "Microduck" or "Pollen Robotics".
- The sea is based on [Abyssal Garden](https://github.com/Noniv/abyssal-garden) by Noniv (MIT License).
- [three.js](https://threejs.org) (MIT License).
- Everything else: MIT ([LICENSE](LICENSE)). Full notices: [NOTICE.md](NOTICE.md).
