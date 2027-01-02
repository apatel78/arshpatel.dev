# arshpatel.dev

The portfolio of Arsh Patel, a software engineer working in C++ and full-stack web development: [arshpatel.dev](https://arshpatel.dev)

It has the usual pages, and a pixel town to walk around with **Fourth & Arsh**, a first-person football game, in its stadium.

[![The town, with the stadium at the top](public/play/town.png)](https://arshpatel.dev/play)

## How it's built

Next.js, React, TypeScript and Tailwind, with PostgreSQL for the leaderboard. The game uses a plain 2D canvas and Web Audio, with no game engine.

| Where | What |
| --- | --- |
| `app/` | Pages and the leaderboard's API |
| `components/` | The site's pages, header and contact form |
| `components/play/` | The town and the football screens: input, camera and drawing |
| `lib/game/` | The football rules. Nothing here knows about React, and nearly all of it runs without a browser |
| `lib/content.ts` | Every word about projects and jobs, read by both the pages and the town |
| `db/` | The database tables |

Start with `lib/game/quick-play.ts` for the flow of a game, `live-play.ts` for a single play, and `playcall.ts` for how a fair defense gets picked.

## Decisions worth knowing about

- **Rules apart from the screen.** Tests and simulated players run the same code as the game, so difficulty is measured instead of guessed.
- **Work spread over frames.** Finding a fair defense is slow, so it's a generator that gets about 2 ms of each frame.
- **Seeded luck.** Each play has its own random numbers, so any play can be repeated exactly.
- **Scores worked out on the server.** The browser sends plays with a signed ticket, never a score. The server checks that the run is believable. It can't prove that it was really played.

There's more in [the case study](https://arshpatel.dev/projects/fourth-and-arsh).

## Running it

Needs Node 22.

```sh
npm install
npm run dev
```

Without a database, scores are kept in memory. To keep them, set `DATABASE_URL` and run the files in `db/`.

```sh
npm test
npm run lint
npm run build
npx tsc --noEmit
```
