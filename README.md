# Parlor

Browser games for a group of friends. Pick a game, send the invite link or read out the four-character room code, and play. No accounts and nothing to install for the people you invite.

- **Six games**, from a solo round of solitaire to an eight-player poker table.
- **Bots** for the empty seats, so you can start without a full group.
- **Table chat** in every room.
- **Your seat is kept** if you refresh the page or your connection drops briefly.
- **Hidden cards stay hidden.** The server only sends your browser another player’s cards when the game reveals them, such as at a poker showdown.

## Games

| Game | Players | What it is |
| --- | --- | --- |
| President | 3–6 | Get rid of your cards first. Last place gives up its best cards next hand. |
| Codeword | 4–8 | Two teams, one-word clues, and a 25-word board with one word to avoid. |
| Poker | 2–8 | No-limit Texas hold’em with 1,000 table chips each. No real money. |
| Imposter | 3–8 | Everyone knows the word except one player, who has to blend in. |
| Ultimate | 2 | Tic-tac-toe on nine boards, where your move picks your opponent’s board. |
| Solitaire | 1 | Klondike, turning one card at a time. |

The rules for each game are in the app, under **How to play**, before the cards are dealt.

Codeword and Imposter are original takes on familiar party styles. They do not use another publisher’s name or card art.

Rummy, Council, and Cascade are also in the code, but they are off the menu for now.

## How to play with friends

1. Enter a name and pick a game.
2. Choose the number of seats and **Friends**, then **Open the table**. Choose **Bots** instead to start right away against the computer.
3. Press **Invite** to copy a link to the table, or share the room code.
4. Press **Deal** once every seat is taken. **Add a bot** fills a seat nobody is using.

Nobody can join after a game starts, and the table closes if a player leaves partway through. The bots play simple moves and are there to fill seats, not to be tough opponents.

## Run it locally

You need Node.js 22.12 or newer.

```bash
git clone https://github.com/justinTran26/Parlor.git
cd Parlor
npm install
npm run dev
```

Open `http://localhost:5173`. The game server listens on port `8787`.

To play with someone on the same network, open the app at your computer’s network address instead of `localhost`, so the invite link works for them too. The dev server accepts connections from other devices, so only run it on a network you trust.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the web app and game server together |
| `npm test` | Runs the game rule and room tests |
| `npm run typecheck` | Checks the TypeScript types |
| `npm run build` | Builds the web app into `dist` |
| `npm start` | Runs the game server, which also serves `dist` on port `8787` |

## Hosting it

Run `npm run build`, then `npm start`. One Node process serves both the app and the games. Set `PORT` to use a port other than `8787`.

The repo also has a Vercel setup in `api/ws.ts` and `vercel.json`. Rooms live in the memory of a single server process, so if a host runs more than one copy, players on different copies cannot see each other’s tables.

## How it works

Parlor is written in TypeScript, with React and Vite in the browser and Node.js with WebSockets on the server.

| Path | What is there |
| --- | --- |
| `src/client` | The React app |
| `src/server` | Tables, bots, and WebSocket connections |
| `src/shared` | Game rules and the messages both sides use |
| `api` | The entry point for Vercel |

The server holds every deck and checks every move. After each one, it sends each player a view with only what they are allowed to see.

There is no database. Restarting the server ends any game in progress.

## Not built yet

- Accounts, so a player is more than a name on one device.
- Stats for games played and how they turned out.
- Game settings, such as blinds, score targets, and house rules.
