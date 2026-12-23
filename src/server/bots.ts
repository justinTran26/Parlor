import type { GameAction } from '../shared/actions'
import { cardKey, SUITS, type Card } from '../shared/cards'
import type { BlankView } from '../shared/games/blank'
import { cascadePlayable, type CascadeView } from '../shared/games/cascade'
import type { CouncilView } from '../shared/games/council'
import type { PokerView } from '../shared/games/poker'
import type { PresidentView } from '../shared/games/president'
import { meldKind, type RummyView } from '../shared/games/rummy'
import type { SignalView } from '../shared/games/signal'
import type { Mark, UltimateView } from '../shared/games/ultimate'

const HINTS = ['night', 'quiet', 'glass', 'stone', 'paper', 'crown']
const CLUES = ['mark', 'pair', 'left', 'near', 'open']

function rankValue(rank: number) {
  return rank === 2 ? 15 : rank
}

function president(view: PresidentView): GameAction | null {
  if (view.between) return { type: 'continue' }
  if (view.giving) {
    const highest = [...view.yourHand].sort((a, b) => rankValue(b.rank) - rankValue(a.rank))
    return { type: 'play', cards: highest.slice(0, view.giveCount).map(cardKey) }
  }
  if (!view.canPlay) return view.canPass ? { type: 'pass' } : null
  const mustClub = view.round === 1 && !view.trick && view.yourHand.some((card) => card.rank === 3 && card.suit === 'clubs')
  const need = view.trick?.cards.length ?? null
  const top = view.trick ? rankValue(view.trick.cards[0].rank) : -1
  const groups = new Map<number, Card[]>()
  for (const card of view.yourHand) {
    const value = rankValue(card.rank)
    groups.set(value, [...(groups.get(value) ?? []), card])
  }
  const plays = [...groups.entries()]
    .filter(([value, cards]) => value > top && (need === null || cards.length >= need))
    .filter(([, cards]) => !mustClub || cards.some((card) => card.rank === 3 && card.suit === 'clubs'))
    .sort((a, b) => a[0] - b[0])
  const chosen = plays[0]
  if (!chosen) return view.canPass ? { type: 'pass' } : null
  const count = need ?? (mustClub ? chosen[1].length : 1)
  return { type: 'play', cards: chosen[1].slice(0, count).map(cardKey) }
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

function poker(view: PokerView): GameAction | null {
  if (view.phase === 'complete' || view.phase === 'match-over') return { type: 'continue' }
  const { fold, check, call, raise } = view.legal
  if (check && raise && view.pot <= view.bb) return { type: 'raise', to: raise.minTo }
  if (check) return { type: 'check' }
  if (call !== null) {
    if (raise && call <= view.bb && view.pot < view.bb * 8) return { type: 'raise', to: raise.minTo }
    if (call > view.bb * 8 && fold) return { type: 'fold' }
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

function signal(view: SignalView): GameAction | null {
  if (view.phase === 'over') return { type: 'continue' }
  if (view.canClue) {
    const taken = new Set(view.tiles.map((tile) => tile.text.toLowerCase()))
    const word = CLUES.find((clue) => !taken.has(clue)) ?? 'mark'
    const yours = view.tiles.filter((tile) => tile.yours).length
    return { type: 'clue', word, count: Math.min(1, Math.max(0, yours)) }
  }
  if (view.canGuess) {
    const covered = view.tiles.filter((tile) => !tile.revealed)
    const pick = covered.find((tile) => tile.yours) ?? covered[0]
    if (pick) return { type: 'guess', word: pick.id }
  }
  if (view.canEnd) return { type: 'end-turn' }
  return null
}

function blank(view: BlankView): GameAction | null {
  if (view.phase === 'over') return null
  if (view.canHint) {
    const word = HINTS.find((hint) => hint !== view.word?.toLowerCase()) ?? 'maybe'
    return { type: 'hint', word }
  }
  if (view.canVote) {
    const seat = Math.max(0, view.round - 1) % view.players.length
    const aimed = view.players[seat]
    const other = aimed && !aimed.you ? aimed : view.players.find((player) => !player.you)
    if (other) return { type: 'pick', target: other.id }
  }
  if (view.canGuess) return { type: 'guess', word: 'harbor' }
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
  ranked.sort((a, b) => b.score - a.score || a.move.board - b.move.board || a.move.cell - b.move.cell)
  return { type: 'place', board: ranked[0].move.board, cell: ranked[0].move.cell }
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
  return null
}
