import type { GameAction } from '../shared/actions'
import { cardKey, SUITS, type Card } from '../shared/cards'
import type { BlankView } from '../shared/games/blank'
import { cascadePlayable, type CascadeView } from '../shared/games/cascade'
import type { CouncilView } from '../shared/games/council'
import type { PokerView } from '../shared/games/poker'
import type { PresidentView } from '../shared/games/president'
import { meldKind, type RummyView } from '../shared/games/rummy'
import { clueClash, type SignalView } from '../shared/games/signal'
import { triviaClock, type Level, type TriviaState, type TriviaView } from '../shared/games/trivia'
import type { Mark, UltimateView } from '../shared/games/ultimate'

import { cluesFor } from '../shared/games/imposter-clues'
import { IMPOSTER_CATEGORIES } from '../shared/games/imposter-words'
import { bestOf } from '../shared/games/pokerScore'
import { SPOKEN, wordsFor } from './associations'
import { THEMES } from './themes'

function pickOne<T>(items: readonly T[]): T | undefined {
  return items[Math.floor(Math.random() * items.length)]
}

function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[other]] = [copy[other], copy[index]]
  }
  return copy
}

/** Whether a clue points at a board word: the clue's theme, or a word it brings to mind. */
function matches(clue: string, text: string) {
  const word = text.toLowerCase()
  return THEMES[clue]?.includes(word) ?? wordsFor(clue).has(word)
}

/** Whether a bot guesser would think of any covered word on hearing this clue. */
export function clueReaches(tiles: { text: string; revealed: boolean }[], clue: string) {
  const word = clue.trim().toLowerCase()
  return tiles.some((tile) => !tile.revealed && matches(word, tile.text))
}

function rankValue(rank: number) {
  if (rank === 16) return 16
  return rank === 2 ? 15 : rank
}

function president(view: PresidentView): GameAction | null {
  if (view.between) return { type: 'continue' }
  if (view.giving) {
    const lowest = [...view.yourHand].sort((a, b) => rankValue(a.rank) - rankValue(b.rank))
    return { type: 'play', cards: lowest.slice(0, view.giveCount).map(cardKey) }
  }
  // A series: drop the lowest cards it asks for.
  if (view.dropCount > 0) {
    const lowest = [...view.yourHand].sort((a, b) => rankValue(a.rank) - rankValue(b.rank))
    return { type: 'drop', cards: lowest.slice(0, view.dropCount).map(cardKey) }
  }
  if (!view.canPlay) return view.canPass ? { type: 'pass' } : null
  const need = view.trick?.cards.length ?? null
  const top = view.trick ? rankValue(view.trick.cards[0].rank) : -1
  // Jokers are kept back: they only come out when nothing else beats the pile.
  const joker = view.yourHand.find((card) => card.rank === 16)
  const groups = new Map<number, Card[]>()
  for (const card of view.yourHand) {
    if (card.rank === 16) continue
    const value = rankValue(card.rank)
    groups.set(value, [...(groups.get(value) ?? []), card])
  }
  const plays = [...groups.entries()]
    .filter(([value, cards]) => value > top && (need === null || cards.length >= need))
    .sort((a, b) => a[0] - b[0])
  const chosen = plays[0]
  if (chosen) {
    // Leading, a bot gets rid of the whole set, as a person would. Twos go one at a time.
    const count = need ?? (chosen[0] < 15 ? chosen[1].length : 1)
    return { type: 'play', cards: chosen[1].slice(0, count).map(cardKey) }
  }
  // One fewer 2s beat a bigger set.
  const twos = groups.get(15) ?? []
  if (need && need >= 2 && top < 15 && twos.length >= need - 1) return { type: 'play', cards: twos.slice(0, need - 1).map(cardKey) }
  // A joker when nothing else beats the pile, or when it is all that is left to lead with.
  if (joker && (view.trick || groups.size === 0)) return { type: 'play', cards: [cardKey(joker)] }
  return view.canPass ? { type: 'pass' } : null
}

function cascade(view: CascadeView): GameAction | null {
  if (view.phase === 'done' || view.phase === 'match-over') return { type: 'continue' }
  if (view.canLast) return { type: 'last' }
  if (view.canColor) {
    const counts = { crimson: 0, amber: 0, green: 0, cobalt: 0 }
    for (const card of view.yourHand) if (card.color) counts[card.color] += 1
    const color = (Object.keys(counts) as (keyof typeof counts)[]).sort((a, b) => counts[b] - counts[a])[0]
    return { type: 'color', color }
  }
  if (view.canChallenge) return { type: 'accept' }
  if (view.canPlay) {
    const hand = view.drawnId ? view.yourHand.filter((card) => card.id === view.drawnId) : view.yourHand
    const playable = hand.filter((card) => {
      if (card.kind === 'prism4' && view.color && view.yourHand.some((other) => other.id !== card.id && other.color === view.color)) return false
      return cascadePlayable(card, view.color, view.discard)
    })
    playable.sort((a, b) => Number(a.kind !== 'number') - Number(b.kind !== 'number'))
    if (playable[0]) return { type: 'play', cards: [playable[0].id] }
  }
  if (view.canDraw) return { type: 'draw', from: 'stock' }
  if (view.canPass) return { type: 'pass' }
  return null
}

function rummy(view: RummyView): GameAction | null {
  if (view.phase === 'done' || view.phase === 'match-over') return { type: 'continue' }
  if (view.canDrawDiscard && view.discard && view.yourHand.filter((card) => card.rank === view.discard?.rank).length >= 2) {
    return { type: 'draw', from: 'discard' }
  }
  if (view.canDrawStock) return { type: 'draw', from: 'stock' }
  if (view.canDrawDiscard) return { type: 'draw', from: 'discard' }
  if (view.canMeld) {
    const byRank = new Map<number, Card[]>()
    for (const card of view.yourHand) byRank.set(card.rank, [...(byRank.get(card.rank) ?? []), card])
    for (const cards of byRank.values()) {
      const set = cards.slice(0, 4)
      if (meldKind(set)) return { type: 'meld', cards: set.map(cardKey) }
    }
    for (const suit of SUITS) {
      const suited = view.yourHand.filter((card) => card.suit === suit).sort((a, b) => a.rank - b.rank)
      for (let start = 0; start < suited.length - 2; start++) {
        const run = [suited[start]]
        for (let next = start + 1; next < suited.length; next++) {
          if (suited[next].rank === run[run.length - 1].rank + 1) run.push(suited[next])
          else if (suited[next].rank !== run[run.length - 1].rank) break
        }
        if (meldKind(run.slice(0, 3))) return { type: 'meld', cards: run.slice(0, 3).map(cardKey) }
      }
    }
    for (const meld of view.melds) {
      for (const card of view.yourHand) {
        if (meldKind([...meld.cards, card])) return { type: 'layoff', meldId: meld.id, cards: [cardKey(card)] }
      }
    }
  }
  if (view.canDiscard) {
    const choices = view.yourHand.filter((card) => cardKey(card) !== view.took)
    const card = [...(choices.length > 0 ? choices : view.yourHand)].sort((a, b) => b.rank - a.rank)[0]
    if (card) return { type: 'discard', card: cardKey(card) }
  }
  return null
}

/** Roughly how good a hand is, 0 to 1. Rough on purpose: it should play like a person, not a solver. */
function handStrength(hole: Card[], board: Card[]) {
  if (hole.length < 2) return 0
  if (board.length === 0) {
    const [high, low] = [...hole].map((card) => card.rank).sort((a, b) => b - a)
    if (high === low) return 0.5 + high / 30
    return (high + low) / 30 + (hole[0].suit === hole[1].suit ? 0.06 : 0) + (high - low <= 2 ? 0.04 : 0)
  }
  const made = bestOf([...hole, ...board])[0]
  // What the board makes by itself, everyone has.
  const shared = board.length >= 5 ? bestOf(board)[0] : 0
  const strength = [0.18, 0.45, 0.66, 0.78, 0.84, 0.88, 0.93, 0.97, 0.99][made] ?? 0.2
  return shared > 0 && made === shared ? Math.min(strength, 0.4) : strength
}

/**
 * How sure a bot wants to be before putting a hand's chips in, by the share of its stack it
 * would have risked. Small bets are about curiosity; a whole stack wants a hand to match.
 * Before the flop only big pairs and ace-king get there.
 */
function nerve(share: number, preflop: boolean) {
  if (share <= 0.1) return 0
  return preflop ? 0.55 + 0.43 * Math.min(1, share * 1.4) : 0.4 + 0.36 * Math.min(1, share * 1.3)
}

function poker(view: PokerView): GameAction | null {
  if (view.phase === 'complete' || view.phase === 'match-over') return { type: 'continue' }
  const { fold, check, call, raise } = view.legal
  const you = view.seats.find((seat) => seat.toAct)
  const stack = you?.chips ?? 0
  const spent = you?.committed ?? 0
  const preflop = view.board.length === 0
  // Each decision gets a little mood, and now and then a bluff. A bluff is a small bet, never a stack.
  const honest = handStrength(view.yourHole, view.board) + (Math.random() - 0.5) * 0.12
  const strength = Math.random() < 0.06 ? 0.85 : honest
  // The share of the hand's starting stack that is in once `more` goes in.
  const share = (more: number) => (more + spent) / Math.max(1, stack + spent)
  const brave = (more: number) => honest >= nerve(share(more), preflop)
  const street = raise ? raise.maxTo - stack : 0
  const size = () => {
    if (!raise) return null
    const aim = raise.minTo + Math.round((view.pot * (0.3 + Math.random() * 0.5)) / 10) * 10
    const to = Math.max(raise.minTo, Math.min(raise.maxTo, aim))
    if (brave(to - street)) return to
    return brave(raise.minTo - street) || share(raise.minTo - street) <= 0.12 ? raise.minTo : null
  }
  if (check) {
    const to = strength > 0.62 ? size() : null
    if (to !== null) return { type: 'raise', to }
    return { type: 'check' }
  }
  if (call !== null) {
    const to = strength > 0.84 && Math.random() < 0.7 ? size() : null
    if (to !== null) return { type: 'raise', to }
    const odds = call / Math.max(1, view.pot + call)
    if (call <= view.bb / 2 || (strength > odds + 0.12 && brave(call)) || (strength > odds + 0.12 && share(call) <= 0.1)) return { type: 'call' }
    if (fold) return { type: 'fold' }
    return { type: 'call' }
  }
  if (fold) return { type: 'fold' }
  return null
}

function council(view: CouncilView): GameAction | null {
  if (view.phase === 'over') return { type: 'continue' }
  if (view.canNominate) {
    const target = view.players.find((player) => player.eligible && !player.self) ?? view.players.find((player) => player.alive && !player.self)
    if (target) return { type: 'nominate', target: target.id }
  }
  if (view.canVote) return { type: 'ballot', vote: 'aye' }
  if (view.canPolicy && view.held && view.held.length > 0) {
    const prefer = view.you.role === 'citizen' ? 'charter' : 'warrant'
    if (view.phase === 'speaker') {
      const discard = view.held.findIndex((policy) => policy !== prefer)
      return { type: 'policy', index: discard >= 0 ? discard : 0 }
    }
    const enact = view.held.findIndex((policy) => policy === prefer)
    return { type: 'policy', index: enact >= 0 ? enact : 0 }
  }
  if (view.canConsent) return { type: 'consent', agree: false }
  if (view.canPick) {
    const target = view.players.find((player) => player.alive && !player.self)
    if (target) return { type: 'pick', target: target.id }
  }
  return null
}

/** Clues for when no theme touches the team's words: vague, but never a giveaway. */
const SPARE_CLUES = ['things', 'stuff', 'around', 'outside', 'everyday', 'common', 'ordinary', 'something', 'whatever', 'random']

function signal(view: SignalView): GameAction | null {
  if (view.phase === 'over') return { type: 'continue' }
  if (view.canClue) {
    // The lead sees every owner. Pick the theme that covers the most of its words and the
    // fewest of anyone else's, then say how many of its own words the theme covers. A clue
    // already given on this board, by either side, is never given again.
    const covered = view.tiles.filter((tile) => !tile.revealed)
    const said = new Set(view.history.map((clue) => clue.word))
    const open = (word: string) => !said.has(word) && !clueClash(view.tiles, word)
    let best = { word: '', count: 0, score: -Infinity }
    for (const [word, list] of Object.entries(THEMES)) {
      if (!open(word)) continue
      let own = 0
      let score = 0
      for (const tile of covered) {
        if (!list.includes(tile.text.toLowerCase())) continue
        if (tile.owner === view.yourTeam) own += 1
        score += tile.owner === view.yourTeam ? 3 : tile.owner === 'snare' ? -12 : tile.owner === 'neutral' ? -1 : -3
      }
      if (own > 0 && score > best.score) best = { word, count: Math.min(3, own), score }
    }
    if (best.word) return { type: 'clue', word: best.word, count: best.count }
    // No theme fits: a word that brings one of ours to mind, and nobody else's.
    const linked = shuffled(SPOKEN)
      .filter(([word]) => !THEMES[word] && open(word))
      .map(([word, tiles]) => ({ word, hits: covered.filter((tile) => tiles.has(tile.text.toLowerCase())) }))
      .filter(({ hits }) => hits.length > 0 && hits.every((tile) => tile.owner === view.yourTeam))
      .sort((a, b) => b.hits.length - a.hits.length)[0]
    if (linked) return { type: 'clue', word: linked.word, count: Math.min(3, linked.hits.length) }
    // Nothing fits well: take the theme that touches the most of our words, even at a risk.
    let loose = { word: '', own: 0 }
    for (const [word, list] of Object.entries(THEMES)) {
      if (!open(word)) continue
      const own = covered.filter((tile) => tile.owner === view.yourTeam && list.includes(tile.text.toLowerCase())).length
      if (own > loose.own) loose = { word, own }
    }
    const spare = loose.word || SPARE_CLUES.find(open) || Object.keys(THEMES).find(open) || 'stuff'
    return { type: 'clue', word: spare, count: 1 }
  }
  if (view.canGuess) {
    const covered = view.tiles.filter((tile) => !tile.revealed)
    const clue = view.clue
    const used = clue && clue.count > 0 ? clue.count + 1 - view.guessesLeft : 0
    const aimed = clue ? covered.filter((tile) => matches(clue.word, tile.text)) : []
    if (view.canEnd && (aimed.length === 0 || (clue && clue.count > 0 && used >= clue.count))) return { type: 'end-turn' }
    const pick = pickOne(aimed) ?? pickOne(covered)
    if (pick) return { type: 'guess', word: pick.id }
  }
  if (view.canEnd) return { type: 'end-turn' }
  return null
}

/** Things to say about anything in a category, for when the good words are gone. */
const VAGUE: Record<string, string[]> = {
  animals: ['creature', 'wildlife', 'nature', 'species', 'alive', 'documentary', 'outdoors', 'habitat', 'instinct', 'living'],
  food: ['tasty', 'yummy', 'delicious', 'hungry', 'meal', 'bite', 'flavor', 'menu', 'edible', 'plate'],
  jobs: ['career', 'paycheck', 'shift', 'skills', 'training', 'busy', 'hired', 'experience', 'professional', 'workday'],
  places: ['visit', 'travel', 'photos', 'postcard', 'somewhere', 'location', 'trip', 'explore', 'arrive', 'destination'],
  sports: ['compete', 'score', 'athlete', 'practice', 'winner', 'rules', 'sweat', 'talent', 'season', 'champion'],
}

function blank(view: BlankView): GameAction | null {
  if (view.phase === 'over') return null
  const category = IMPOSTER_CATEGORIES.find((item) => item.name === view.category)
  if (!category) return null
  // Everything said about this word so far, in every round. The bot's own earlier words are
  // never said again; nor is anything said this round.
  const heard = new Set(view.players.flatMap((player) => [...(player.past ?? []), ...(player.clue ? [player.clue] : [])]))
  const now = new Set(view.players.map((player) => player.clue).filter(Boolean))
  const mine = new Set(view.players.find((player) => player.you)?.past ?? [])
  // Category words, best match first for what has been said.
  const ranked = () =>
    category.words
      .map((word) => ({ word, score: cluesFor(category.id, word).filter((clue) => heard.has(clue)).length + Math.random() * 0.5 }))
      .sort((a, b) => b.score - a.score)
      .map((item) => item.word)
  // The Imposter reads the table the way a person does: sometimes right, often close. The bots
  // share one list of clues, so always taking the best match would name the word every time.
  const reads = (chance: number) => {
    const words = ranked()
    return (Math.random() < chance ? words[0] : pickOne(words.slice(1, 5))) ?? category.words[0]
  }
  const secret = view.word?.toLowerCase() ?? null
  if (view.canHint) {
    // Players say something that fits the word. The Imposter says something that fits its guess.
    // First a word nobody has said; at a big table the list runs short, so then one somebody
    // else said in an earlier round, which still fits; last, something true of the whole
    // category. The Imposter opens with one of those when there is nothing to go on yet.
    const vague = shuffled(VAGUE[category.id] ?? []).filter((clue) => !now.has(clue) && !mine.has(clue) && clue !== secret)
    const fits = secret || heard.size > 0 ? cluesFor(category.id, secret ?? reads(0.55)) : []
    const fresh = fits.filter((clue) => !heard.has(clue))
    const echo = fits.filter((clue) => !now.has(clue) && !mine.has(clue))
    const word = pickOne(fresh) ?? pickOne(echo) ?? vague[0]
    if (word) return { type: 'hint', word }
  }
  if (view.canVote) {
    const others = view.players.filter((player) => !player.you)
    if (secret) {
      // A clue that belongs to some other word is the giveaway. One the bot doesn't know is only
      // a little odd: people say plenty of fair things that are not on its list.
      const right = new Set(cluesFor(category.id, secret))
      const wrong = new Set(category.words.flatMap((word) => cluesFor(category.id, word)))
      const suspicion = (player: BlankView['players'][number]) => {
        const said = [...player.past, ...(player.clue ? [player.clue] : [])]
        return said.reduce((sum, clue) => sum + (right.has(clue) ? 0 : wrong.has(clue) ? 1 : 0.25), 0) + Math.random() * 0.9
      }
      const scored = others.map((player) => ({ player, score: suspicion(player) })).sort((a, b) => b.score - a.score)
      if (scored[0]) return { type: 'pick', target: scored[0].player.id }
    }
    const other = pickOne(others)
    if (other) return { type: 'pick', target: other.id }
  }
  if (view.canGuess) return { type: 'guess', word: reads(0.4) }
  return null
}

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
]

function lineOwner(cells: (string | null)[]): string | null {
  for (const [a, b, c] of LINES) {
    const mark = cells[a]
    if (mark && mark === cells[b] && mark === cells[c]) return mark
  }
  return null
}

function ultimate(view: UltimateView): GameAction | null {
  if (view.phase === 'over') return { type: 'continue' }
  if (!view.canPlay || !view.you) return null
  const mark = view.you
  const other = mark === 'x' ? 'o' : 'x'
  const boards = view.boards.map((board) => ({ cells: [...board.cells], winner: board.winner }))
  const open = (board: (typeof boards)[number]) => !board.winner && board.cells.some((cell) => !cell)
  const allowed = view.next !== null && open(boards[view.next]) ? [view.next] : boards.map((_, index) => index).filter((index) => open(boards[index]))
  const moves: { board: number; cell: number }[] = []
  for (const board of allowed) {
    boards[board].cells.forEach((cell, index) => {
      if (!cell) moves.push({ board, cell: index })
    })
  }
  if (moves.length === 0) return null

  function winsBig(nextBoards: typeof boards, who: Mark) {
    const marks = nextBoards.map((board) => (board.winner === 'x' || board.winner === 'o' ? board.winner : null))
    return lineOwner(marks) === who
  }

  function canTake(board: (typeof boards)[number], who: Mark) {
    for (let cell = 0; cell < 9; cell++) {
      if (board.cells[cell]) continue
      const cells = board.cells.slice()
      cells[cell] = who
      if (lineOwner(cells) === who) return true
    }
    return false
  }

  function canSteal(nextBoards: typeof boards, who: Mark, forced: number | null) {
    const choices = forced !== null && open(nextBoards[forced]) ? [forced] : nextBoards.map((_, index) => index).filter((index) => open(nextBoards[index]))
    for (const boardIndex of choices) {
      for (let cell = 0; cell < 9; cell++) {
        if (nextBoards[boardIndex].cells[cell]) continue
        const trial = nextBoards.map((board) => ({ cells: [...board.cells], winner: board.winner }))
        trial[boardIndex].cells[cell] = who
        const taken = lineOwner(trial[boardIndex].cells)
        if (taken) trial[boardIndex].winner = taken as 'x' | 'o'
        else if (trial[boardIndex].cells.every(Boolean)) trial[boardIndex].winner = 'draw'
        if (winsBig(trial, who)) return true
      }
    }
    return false
  }

  const ranked = moves.map((move) => {
    const trial = boards.map((board) => ({ cells: [...board.cells], winner: board.winner }))
    trial[move.board].cells[move.cell] = mark
    const taken = lineOwner(trial[move.board].cells)
    if (taken) trial[move.board].winner = taken as 'x' | 'o'
    else if (trial[move.board].cells.every(Boolean)) trial[move.board].winner = 'draw'
    if (winsBig(trial, mark)) return { move, score: 1000 }
    let score = move.cell === 4 ? 4 : move.cell % 2 === 0 ? 2 : 0
    if (trial[move.board].winner === mark) score += 40
    const sent = trial[move.cell]
    const sentOpen = open(sent)
    if (!sentOpen) score -= 8
    else if (canTake(sent, other)) score -= 24
    if (canSteal(trial, other, sentOpen ? move.cell : null)) score -= 80
    return { move, score }
  })
  ranked.sort((a, b) => b.score - a.score)
  const top = ranked[0].score
  const near = ranked.filter((item) => item.score >= top - 3)
  const pick = near[Math.floor(Math.random() * near.length)] ?? ranked[0]
  return { type: 'place', board: pick.move.board, cell: pick.move.cell }
}

/** How often a bot knows the answer. The rest of the time it picks a wrong one. */
const KNOWS: Record<Level, number> = { hard: 0.55, expert: 0.35 }

/**
 * A Trivia bot's answer. What it sees doesn't hold the right answer, as for anyone, so the
 * server decides here whether it happens to know. The bots answer in no fixed order.
 */
export function triviaBot(state: TriviaState, bots: string[], hurried = false): { id: string; action: GameAction } | null {
  if (state.phase !== 'ask' || triviaClock.now() > state.endsAt) return null
  const open = state.players.filter((player) => bots.includes(player.id) && player.choice === null)
  const player = open[Math.floor(Math.random() * open.length)]
  if (!player) return null
  const { right, choices, level } = state.questions[state.index]
  const wrong = choices.map((_, index) => index).filter((index) => index !== right)
  const choice = Math.random() < KNOWS[level] ? right : wrong[Math.floor(Math.random() * wrong.length)]
  // Nobody waits for a bot, so once the people are done it answers at once. Its points still come
  // from the time it would have taken: a quick person beats it to the higher marks.
  return { id: player.id, action: { type: 'answer', choice, ...(hurried ? { after: 3500 + Math.random() * 7500 } : {}) } }
}

export function chooseAction(view: { kind: string }): GameAction | null {
  if (view.kind === 'president') return president(view as PresidentView)
  if (view.kind === 'cascade') return cascade(view as CascadeView)
  if (view.kind === 'rummy') return rummy(view as RummyView)
  if (view.kind === 'poker') return poker(view as PokerView)
  if (view.kind === 'council') return council(view as CouncilView)
  if (view.kind === 'signal') return signal(view as SignalView)
  if (view.kind === 'blank') return blank(view as BlankView)
  if (view.kind === 'ultimate') return ultimate(view as UltimateView)
  if (view.kind === 'trivia' && (view as TriviaView).canAnswer) return { type: 'answer', choice: Math.floor(Math.random() * 4) }
  return null
}
