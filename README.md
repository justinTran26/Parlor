# Parlor

Browser games for a group of friends. Open a table, share the four-character room code, and play. No accounts.

## Games

| Game | Players | What it is |
| --- | --- | --- |
| President | 3–6 | Climbing ranks with a standard deck |
| Codeword | 4–8 | Two teams, one-word clues on a 25-word board |
| Poker | 2–8 | Texas hold’em with table chips only, no real money |
| Imposter | 3–8 | Everyone knows the word except one player |
| Ultimate | 2 | Tic-tac-toe played on nine boards at once |
| Solitaire | 1 | Klondike |

Short on players? Bots can fill the empty seats.

Rummy, Council, and Cascade are in the code but parked off the menu. Codeword, Imposter, Council, and Cascade are original takes on familiar party styles. They do not use another publisher’s name or card art.

## Run it locally

You need Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The game server listens on port `8787`.

The dev server accepts connections from other devices on your network, so only run it on a network you trust.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the web app and game server together |
| `npm test` | Runs the game rule tests |
| `npm run typecheck` | Checks the TypeScript types |
| `npm run build` | Builds the web app into `dist` |
| `npm start` | Runs the game server, which also serves `dist` on port `8787` |

## How it works

- `src/client` is the React app.
- `src/server` runs the tables, bots, and WebSocket connections.
- `src/shared` holds the game rules and the messages both sides use.

The server holds every deck and sends each player only what they are allowed to see. Rooms live in memory, so restarting the server ends any game in progress. Refreshing the page takes you back to your seat.

## Not built yet

- Accounts, so a player is more than a name on one device.
- Stats for games played and how they turned out.
- Game settings, such as blinds, score targets, and house rules.
