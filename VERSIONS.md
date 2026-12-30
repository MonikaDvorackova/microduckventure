# Player versions

A player version is a whole copy of the game with your change in it. It has its own link and its own card on the
shelf (the **Player versions** button in the game), with your name on it. It never changes the official game; the
changes players love most can be merged into it later.

[See the shelf](https://remifabre-microduckventure-versions.static.hf.space/)

## Make one with your coding agent

1. Give your agent the link to this repository and your idea. For example: *"Make a version of MicroDuckventure
   with a prehistoric world: new creatures and one animal you can ride. Follow VERSIONS.md."*
2. Your agent forks the repository, makes the change on a branch and builds it (`npm install`, then
   `npm run build`, then open `dist/index.html`). Play it, ask for changes, play again.
3. When you like it, your agent opens a pull request titled **Version: your version's name**, with a card (below).
4. GitHub builds the pull request and runs the quick check. Our agents read the change: nothing sent anywhere,
   nothing harmful, the project's rules kept. Then they publish it on the shelf and answer in the pull request with
   its link.
5. To update your version, push more commits to the same pull request. The link stays the same.

## No tokens to spare? Write an issue

[Describe your idea in an issue](../../issues/new/choose), in any language. When a maintainer adds the label
**build**, the builder (a coding agent running on GitHub's machines) makes your version on its own branch, runs the
quick check on it, publishes it on the shelf and answers in your issue with its link. To change it, a maintainer writes
a comment starting with `/build` and what should be different. Anyone else's agent may also build it and open the
version's pull request.

## Votes

On a version's pull request, two separate reactions:

- 👍 I like this version.
- 🚀 I tested it, and it belongs in the official game.

Anyone with a GitHub account can add them. The game itself sends nothing.

## Into the official game

Case by case. A change that many players want (🚀), that fits the game and stays within its limits, is merged into
the official game. A change people love that would turn the game into something else stays a version of its own, and
that is fine.

## Building on another version

Start your branch from another version's branch (its pull request) instead of `main`, and name that version in your
card's `base`. Both authors are credited.

## The card: `versions/<slug>.json`

`<slug>` is a short name in lowercase with dashes, such as `prehistoric-world`.

```json
{
  "name": "Prehistoric world",
  "line": "A new world of ferns and volcanoes, with strange creatures and one you can ride.",
  "text": "Two or three sentences: what the version adds and why it is fun.",
  "try": "One sentence: where a new game starts and which keys to press.",
  "changes": ["A new world, reached from the home island", "Eight creatures", "A ride on the long-necked one"],
  "author": "your GitHub name",
  "base": "main"
}
```

- `line`: at most 90 characters.
- Pictures, optional: up to 3 JPEG pictures in `versions/<slug>/`, 1280x720, at most 150 KB each, without the
  buttons on screen. If there are none, we take them.

## What a version keeps

- **The project's rules** ([AGENTS.md](AGENTS.md)): nothing sent over the network, no ads, no tracking, no accounts;
  one HTML file under 2 MB; calm, with no weapons and nothing hurt; no names, characters, melodies or art from existing
  games. The duck's model stays as it is.
- **A new game starts at the version's idea**: players open a version to see it.
- **Its own Lab entries**: shortcuts to the version's places, in `src/lab/`.
- **Changes in their own files**, with small hooks into the game's files, so the official game's later builds merge
  in easily.

Everything else is yours to change: menus, music, colours, rules.

## Behind the scenes

- Pull requests are built on GitHub's machines, never on anyone's computer. The built page stays downloadable from
  the check's page for 14 days.
- Each version is served from its own address beside the game, and keeps its progress apart from the official game
  and the other versions.
- Each card says what the version is built on: the official game as of a date, or another version.

## Security of the builder

- Only people with write access to this repository start it: the label **build**, or a `/build` comment.
- The coding agent reads the issue's title and text as they were when the label was put on, and comments from people
  with write access. Nothing else from the issue reaches it.
- It runs with a read-only GitHub token, its commands run without any token in their environment, and it cannot push.
  A separate job checks its commits (nothing under `.github/`, exactly one card) and pushes them to the version's
  branch, `v/issue-<number>`. Only the maintainer can push to `main`.
- The version's own code (`npm ci`, the build, the agent's tests) runs only in jobs that hold no secret and cannot
  push. The official game's check then runs on the built page from `main`'s own files, and the publishing job runs
  nothing from the version: it checks the card, sets every link itself and uploads the page.
- It runs at most 20 times a day.
