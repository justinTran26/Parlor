# Parlor

Card and party games for a group of friends, played in the browser. Send a link, take a seat, and bots fill the empty chairs. No accounts and nothing to install.

**Play it at [www.playparlor.xyz](https://www.playparlor.xyz).**

![Parlor. Pull up a chair.](public/og.png)

![Four phone screens: the list of games, a right answer in Trivia, a President hand, and a poker flop.](docs/screens.jpg)

## Games

| Game | Players | What it is |
| --- | --- | --- |
| President | 3–6 | Get rid of your cards first. Last place gives up its best cards next hand. |
| Codeword | 4–8 | Two teams, one-word clues, and a 25-word board with one word to avoid. |
| Poker | 2–8 | Texas hold’em with table chips and rising blinds. No real money. |
| Imposter | 3–8 | Everyone knows the word except one player, who has to blend in. |
| Trivia | 2–8 | Ten or twenty questions, four answers each, Hard or Expert. The faster you’re right, the more it’s worth. |
| Ultimate | 2 | Tic-tac-toe on nine boards, where your move picks your opponent’s board. |
| Solitaire | 1 | Klondike, turning one card at a time. |

The rules for each game are in the app, under **How to play**.

Codeword and Imposter are original takes on familiar party styles. They do not use another publisher’s name or card art.

Trivia has 900 questions, 50 Hard and 50 Expert in each of nine topics: general, science, geography, history, movies, music, sports, food, and books. Play them all or pick the ones you want. A table doesn’t see a question twice until it has had them all.

Rummy, Council, and Cascade are also in the code, but they are off the menu for now.

## Ways to play

- **Friends.** Open a table and send the invite link or the four-character code. Fill any spare seats with bots.
- **Just me.** Bots take the other seats and the game starts right away.
- **One phone.** Imposter and Ultimate can be passed around on a single phone.

### One table for the evening

You need one table and one link, however many games you play.

- **Going back.** The back arrow takes you to the lobby and keeps your seat. "Back to it" returns you to the table. If the others are waiting on you, a bot plays your seat after a minute until you return.
- **Changing the game.** Whoever opened the table can switch it to another game from the waiting room, the restart button, or the end of a game. Everyone moves over with the same code. If they are gone for more than a minute, the next person can do it.
- **Coming late.** The invite link works mid-game. A late friend takes over from a bot, or waits for the next deal if there isn't one.
- **Leaving.** "Leave" gives up your seat. Open the link again with the same name to get it back while a bot is still playing it.
- **Empty seats.** Start with whoever is there, or fill the seats with bots.
- **Reactions.** Send a face or a short line over your seat without typing. They stay closed wherever they could give an answer away.
- **Keeping score.** The table counts everyone’s wins from one game to the next, whichever games you play.

If you refresh or lose your connection, your seat is held. The page notices a dead connection by itself and reconnects, and a move you made in the meantime is sent again. After a minute away mid-game a bot plays your seat until you are back.

## Make it yours

Settings has seven color palettes, light and dark mode, sound effects, music, volume, animation speed, and bot speed. Every sound and song is made in the browser, and the music picks up as a game gets close. On an iPhone, Parlor can also be added to the Home Screen from Safari. Your choices and recent results stay on your device.

## Run it locally

You need Node.js 22.12 or newer.

```bash
git clone https://github.com/justinTran26/Parlor.git
cd Parlor
npm install
npm run dev
```

Open `http://localhost:5173`. The game server listens on port `8787`.

You do not need a database to play locally. Without Redis settings, tables are kept in memory and end when the server restarts.

The dev server accepts connections from other devices on your network, so only run it on a network you trust.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the web app and game server together |
| `npm test` | Runs the rule, bot, and multiplayer tests, including thousands of simulated games |
| `npm run typecheck` | Checks the TypeScript types |
| `npm run build` | Builds the web app into `dist` and regenerates `api/ws.js` |
| `npm start` | Runs the game server, which also serves `dist` on port `8787` |

## Hosting it

**On Vercel.** Connect an Upstash Redis database so every copy of the server can find the same tables. Parlor reads either pair of settings:

- `KV_REST_API_URL` and `KV_REST_API_TOKEN`
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`

Upstash's free plan stops at 500,000 commands a month. A busy table uses roughly 10,000 an hour, and one left open uses under 1,000.

Vercel runs `api/ws.js`, which is generated from `src/server`. Run `npm run build` and commit that file whenever the server or the game rules change.

**Anywhere else.** Run `npm run build`, then `npm start`. One Node process serves both the app and the games, and Redis is optional. Set `PORT` to use a port other than `8787`.

## How it works

Parlor is written in TypeScript, with React and Vite in the browser and Node.js with WebSockets on the server.

| Path | What is there |
| --- | --- |
| `src/client` | The React app |
| `src/server` | Tables, bots, storage, and WebSocket connections |
| `src/shared` | Game rules and the messages both sides use |
| `src/server/trivia-questions.ts` | Trivia’s questions, one a line, each with the Wikipedia page behind it. They stay on the server, so the answers are never in the page. |
| `api` | The generated server file for Vercel |
| `scripts` | The script that generates it |

At an online table, the server holds every deck and checks every move. It sends each player only what they are allowed to see. With Redis connected, a table is kept for three days after the last thing that happened at it.

The server also limits message size, message speed, and wrong table codes per visitor, so one person can't spoil the games for everyone else.

## Not built yet

- Accounts, so a player is more than a name on one device.
- Stats that follow you between devices.
- More game settings, such as score targets and house rules.
