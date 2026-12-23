# What Parlor has to do

A small multiplayer card table. One room code, friends in a browser, no accounts. The [README](../README.md) covers how to play, run, and host it.

## Games

- **President.** 3–6 players. Climbing ranks with a standard deck and jokers.
- **Codeword.** 4–8 players, two teams. One-word clues on a 25-word board.
- **Poker.** 2–8 players. Texas hold’em with table chips, 1,000 each unless the table picks another amount. No buy-in and no cash-out.
- **Imposter.** 3–8 players. Everyone has the word except one.
- **Trivia.** 2–8 players. Ten multiple-choice questions, 15 seconds each. The table picks Hard or Expert, and its topics. A right answer is worth up to 100 points for Hard and 200 for Expert, falling to half as the clock runs down, and the last question counts double. Nobody waits for a bot: the answer comes up as soon as every person is in, and the next question as soon as they have all read it.
- **Ultimate.** 2 players. Tic-tac-toe on nine boards.
- **Solitaire.** 1 player. Klondike.

In the code but off the menu:

- **Council.** 5–10 players. Hidden roles, a speaker and a clerk, charters and warrants.
- **Cascade.** 2–8 players. Match color or symbol.
- **Rummy.** 2–5 players. Sets, runs, and a race to 100.

Branded card games are not included. In the code, Codeword is called `signal` and Imposter is called `blank`.

## Table

- The server holds every deck. A player’s view never includes someone else’s hidden cards, role, or map.
- Tables are kept in Redis for three days after the last thing that happened at them. Without Redis they live in memory, and a restart ends them.
- Refreshing the page, or going back to the lobby, keeps the same seat.
- One table lasts the evening. The host can switch it to another game on the same code.
- Codeword’s clue-givers cannot chat during the game, so a clue stays one word.
