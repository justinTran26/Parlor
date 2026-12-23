import type { GameAction, GameId, SeatInfo, Step } from '../actions'
import type { Rng } from '../cards'
import { applyCascade, cascadeChat, createCascade, viewCascade } from './cascade'
import { applyCouncil, councilChat, createCouncil, viewCouncil } from './council'
import { applyPoker, createPoker, pokerChat, viewPoker } from './poker'
import { applyPresident, createPresident, presidentChat, viewPresident } from './president'
import { applyRummy, createRummy, rummyChat, viewRummy } from './rummy'
import { applySignal, createSignal, signalChat, viewSignal } from './signal'
import { applyBlank, blankChat, createBlank, viewBlank } from './blank'
import { applyUltimate, createUltimate, ultimateChat, viewUltimate } from './ultimate'
import { applyTrivia, createTrivia, triviaChat, viewTrivia } from './trivia'
import { applySolitaire, createSolitaire, solitaireChat, viewSolitaire } from './solitaire'

/** Kept in the repo, off the menu, and refused when someone tries to open a table. */
export const PARKED: ReadonlySet<GameId> = new Set(['council', 'cascade', 'rummy'])

export interface GameModule {
  id: GameId
  name: string
  players: string
  blurb: string
  rules: string[]
  min: number
  max: number
  teams: boolean
  create: (seats: SeatInfo[], rng: Rng, options?: { category?: string; used?: string[]; chips?: number }) => unknown
  apply: (state: unknown, playerId: string, action: GameAction, rng: Rng) => Step<unknown>
  view: (state: unknown, playerId: string) => { kind: string }
  chat: (state: unknown, playerId: string) => { public: boolean; note?: string }
}

export const GAMES: GameModule[] = [
  {
    id: 'council',
    name: 'Council',
    players: '5–10',
    blurb: 'Hidden roles, a vote, and two kinds of policy.',
    rules: [
      'Most players are Citizens. A few are Insiders, and one is the Patron. Insiders know the Patron. The Patron does not know them.',
      'The Speaker nominates a Clerk. Everyone votes Aye or Nay. A tie fails. Three failures enact the top policy and clear the last government. The previous government sits out until nobody else can serve.',
      'Otherwise the Speaker sets one of three policies aside and the Clerk enacts one of the remaining two.',
      'The deck has six charters and eleven warrants. Five charters win for the civic side. Six warrants win for the inner circle. Seating the Patron as Clerk after three warrants also wins for the inner circle.',
      'The warrant track depends on the table size. A Speaker may peek at the deck, read a ledger, name the next Speaker, or dismiss a player. Dismissing the Patron wins for the civic side.',
    ],
    min: 5,
    max: 10,
    teams: false,
    create: createCouncil,
    apply: (state, playerId, action, rng) => applyCouncil(state as never, playerId, action, rng),
    view: (state, playerId) => viewCouncil(state as never, playerId),
    chat: (state, playerId) => councilChat(state as never, playerId),
  },
  {
    id: 'president',
    name: 'President',
    players: '3–6',
    blurb: 'Climbing ranks. Last place gives up the best cards.',
    rules: [
      'Jokers are highest, then twos, then aces, down to threes. Suits don’t matter.',
      'Lead one to four cards of one rank. Going around the table, each player gets one turn on the pile: match that count with a higher rank, or pass.',
      'Twos beat bigger sets: one 2 beats a pair, two 2s beat three of a kind, three 2s beat four.',
      'A joker, played on its own, wins the pile on the spot. It clears, and you lead the next one.',
      'Once everyone has had their turn, the pile clears and whoever played last leads the next one. If they just went out, the next player who still has cards leads.',
      'A series is three or more plays in a row on one pile, all the same size, each climbing by the same step: 3-4-5, 2-4-6, or 3-6-9, as singles, pairs, or bigger sets. Everyone who played in it then drops cards of their choice: one in a series of singles, two in pairs, and so on. Each play that carries it on (8 after 2-4-6) does the same for whoever made it.',
      'If two players go out on the same series, whoever played into it first finishes ahead. The last player holding cards always keeps one.',
      'The first hand has no roles. Whoever has the 3 of clubs starts, and can lead anything.',
      'The next round writes the roles beside the names that earned them: President, Vice President, Vice Asshole, and Asshole. Everyone else stays unlabeled.',
      'On that next hand, the Asshole’s two best cards go to the President, who chooses two cards to give back. With four or more, Vice Asshole and Vice President do the same with one card. The President leads.',
    ],
    min: 3,
    max: 6,
    teams: false,
    create: createPresident,
    apply: (state, playerId, action, rng) => applyPresident(state as never, playerId, action, rng),
    view: (state, playerId) => viewPresident(state as never, playerId),
    chat: () => presidentChat(),
  },
  {
    id: 'signal',
    name: 'Codeword',
    players: '4–8',
    blurb: 'One word for your team. Avoid the snare.',
    rules: [
      'Two teams, Red and Blue. Each team picks a lead. The lead can see which words belong to whom.',
      'The board has 25 words. The opening team has 9, the other has 8, seven are neutral, and one is the snare.',
      'The lead gives a single word and a number. The team may make that many guesses, plus one. Zero means they may keep going.',
      'Your own word scores. The other team’s word scores for them and ends your turn. A neutral word ends your turn. The snare loses the game. Make at least one guess before ending the turn.',
      'A clue can’t be a word on the board, another form of one, or a word built on one, such as snowfall for Snow.',
      'Clue-givers don’t guess, and can’t chat during the game.',
    ],
    min: 4,
    max: 8,
    teams: true,
    create: createSignal,
    apply: (state, playerId, action, rng) => applySignal(state as never, playerId, action, rng),
    view: (state, playerId) => viewSignal(state as never, playerId),
    chat: (state, playerId) => signalChat(state as never, playerId),
  },
  {
    id: 'cascade',
    name: 'Cascade',
    players: '2–8',
    blurb: 'Match color or symbol and empty your hand.',
    rules: [
      'Play a card that matches the color or the symbol on the pile. Prism and +4 can be played on anything.',
      'Halt skips the next player. Turn reverses the direction. +2 makes the next player draw two and miss a turn.',
      'Prism names the next color. +4 names a color and the next player draws four, or challenges.',
      'A challenge catches a +4 played while that player still held the current color. They draw four and you take a normal turn. A wrong challenge draws six.',
      'Press Last when you have one card left. If the next player acts first, you draw two. Empty your hand to score. A last card that makes someone draw still counts those cards. First to 200 wins.',
      'If the opening card reverses direction, the dealer leads. A skip or draw-two opening is played by the player it points to.',
    ],
    min: 2,
    max: 8,
    teams: false,
    create: createCascade,
    apply: (state, playerId, action, rng) => applyCascade(state as never, playerId, action, rng),
    view: (state, playerId) => viewCascade(state as never, playerId),
    chat: () => cascadeChat(),
  },
  {
    id: 'rummy',
    name: 'Rummy',
    players: '2–5',
    blurb: 'Draw, lay sets and runs, then discard.',
    rules: [
      'Draw from the stock or take the top discard. You cannot throw that same card straight back.',
      'A meld is three or four of one rank, or three or more in a row in one suit. Aces are high or low and do not wrap.',
      'You may lay melds and add onto melds already on the table. Then discard, unless that play emptied your hand.',
      'Go out by laying your last cards or discarding your last card. You score what everyone else is still holding. The deal passes left. First to 100 wins.',
    ],
    min: 2,
    max: 5,
    teams: false,
    create: createRummy,
    apply: (state, playerId, action, rng) => applyRummy(state as never, playerId, action, rng),
    view: (state, playerId) => viewRummy(state as never, playerId),
    chat: () => rummyChat(),
  },
  {
    id: 'poker',
    name: 'Poker',
    players: '2–8',
    blurb: 'Texas hold’em with table chips. Nothing to cash out.',
    rules: [
      'Everyone starts with the same stack, picked before the deal. Blinds start at 10 and 20, and go up whenever someone is knocked out, or every 15 minutes.',
      'Two hole cards, dealt clockwise from the seat left of the dealer. Then a flop, turn, and river. One card is burned before each of those streets. Bet, call, raise, or fold.',
      'Heads-up, the dealer posts the small blind and acts first. With three or more, the small blind is left of the dealer and the seat after the big blind acts first.',
      'The best five-card hand from your hole cards and the board takes the pot. Ties split it.',
      'Play continues until one player has all the chips. Players knocked out on the same hand finish in order of what they started it with.',
    ],
    min: 2,
    max: 8,
    teams: false,
    create: (seats, rng, options) => createPoker(seats, rng, undefined, options?.chips),
    apply: (state, playerId, action, rng) => applyPoker(state as never, playerId, action, rng),
    view: (state, playerId) => viewPoker(state as never, playerId),
    chat: () => pokerChat(),
  },
  {
    id: 'blank',
    name: 'Imposter',
    players: '3–8',
    blurb: 'One player never sees the word.',
    rules: [
      'Pick a category before the deal. The word is chosen at random from that list.',
      'Everyone sees the same word except one player, who is the Imposter.',
      'In turn, each player says a single related word, never the word itself or its plural. The Imposter has to blend in.',
      'Then everyone votes. Only a clear vote on the Imposter counts. A tie, or a vote on anyone else, starts another round of words. The word and the Imposter stay the same.',
      'When the Imposter is found, they get one guess at the word. Naming it wins the round, and a plural or another spelling counts. A wrong guess wins it for the table.',
    ],
    min: 3,
    max: 8,
    teams: false,
    create: createBlank,
    apply: (state, playerId, action, rng) => applyBlank(state as never, playerId, action, rng),
    view: (state, playerId) => viewBlank(state as never, playerId),
    chat: (state, playerId) => blankChat(state as never, playerId),
  },
  {
    id: 'ultimate',
    name: 'Ultimate',
    players: '2',
    blurb: 'Tic-tac-toe inside tic-tac-toe.',
    rules: [
      'Standard Ultimate Tic-Tac-Toe. The first player is X and may play in any cell. The second is O.',
      'The grid is nine tic-tac-toe boards. The cell you play sends the other player to that same board. They have to play there.',
      'If that board is already won or full, the next player may play in any open board. A won board stays closed.',
      'Three in a row claims a small board. Three claimed boards in a line wins. A full board with no line is a draw and belongs to neither player.',
    ],
    min: 2,
    max: 2,
    teams: false,
    create: createUltimate,
    apply: (state, playerId, action, rng) => applyUltimate(state as never, playerId, action, rng),
    view: (state, playerId) => viewUltimate(state as never, playerId),
    chat: () => ultimateChat(),
  },
  {
    id: 'trivia',
    name: 'Trivia',
    players: '2–8',
    blurb: 'Ten tough questions. Fast answers score more.',
    rules: [
      'Ten questions. Pick Hard or Expert, then play every topic or just the ones you want.',
      'Everyone answers at once. Tap one of the four answers within 15 seconds. You can’t change it.',
      'Faster is worth more. A right answer starts at 100 points for Hard and 200 for Expert, and falls to half as the clock runs down.',
      'The last question counts double.',
      'A wrong answer costs nothing, so guess if you don’t know.',
      'Tap Next when you’ve read the answer. It moves on by itself after 5 seconds.',
      'The most points after ten questions wins. Level at the top is a tie.',
    ],
    min: 2,
    max: 8,
    teams: false,
    create: createTrivia,
    apply: (state, playerId, action, rng) => applyTrivia(state as never, playerId, action, rng),
    view: (state, playerId) => viewTrivia(state as never, playerId),
    chat: (state) => triviaChat(state as never),
  },
  {
    id: 'solitaire',
    name: 'Solitaire',
    players: '1',
    blurb: 'Klondike. Turn one card at a time.',
    rules: [
      'Seven columns. The last card of each is face up. The rest of the deck is the stock.',
      'Turn one card from the stock onto the waste. When the stock is empty, turn the waste back over.',
      'On the table, build down in alternating colors. Only a king fills an empty column. A face-down card turns up when you uncover it.',
      'Aces start the four piles above. Build those up by suit. You win when every card is up there.',
    ],
    min: 1,
    max: 1,
    teams: false,
    create: createSolitaire,
    apply: (state, playerId, action, rng) => applySolitaire(state as never, playerId, action, rng),
    view: (state, playerId) => viewSolitaire(state as never, playerId),
    chat: () => solitaireChat(),
  },
]

export function listedGames(): GameModule[] {
  return GAMES.filter((game) => !PARKED.has(game.id))
}

export function gameById(id: GameId): GameModule {
  const game = GAMES.find((item) => item.id === id)
  if (!game) throw new Error(`Unknown game ${id}`)
  return game
}
