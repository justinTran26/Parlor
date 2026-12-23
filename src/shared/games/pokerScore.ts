import type { Card } from '../cards'

const RANKS = ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace']
const word = (rank: number) => RANKS[rank] ?? 'card'
const many = (rank: number) => (rank === 6 ? 'sixes' : `${word(rank)}s`)
const an = (text: string) => `${/^[aeiou]/.test(text) ? 'an' : 'a'} ${text}`

/** A hand the way a player says it, from its score: "a pair of tens", "kings full of fives". */
export function handTitle(score: number[]): string {
  const [kind, first = 0, second = 0] = score
  if (kind === 8) return first === 14 ? 'a royal flush' : an(`${word(first)}-high straight flush`)
  if (kind === 7) return `four ${many(first)}`
  if (kind === 6) return `${many(first)} full of ${many(second)}`
  if (kind === 5) return an(`${word(first)}-high flush`)
  if (kind === 4) return an(`${word(first)}-high straight`)
  if (kind === 3) return `three ${many(first)}`
  if (kind === 2) return `two pair, ${many(first)} and ${many(second)}`
  if (kind === 1) return `a pair of ${many(first)}`
  return first ? `${word(first)} high` : 'a hand'
}

/** The same, as a label on its own: "Pair of tens", "Kings full of fives". */
export function handName(score: number[]): string {
  const title = handTitle(score).replace(/^an? /, '')
  return title.charAt(0).toUpperCase() + title.slice(1)
}

/** A shorter label, for under a small seat: "Pair of tens", "Two pair", "Flush". */
export function handShort(score: number[]): string {
  const [kind, first = 0] = score
  if (kind === 8) return first === 14 ? 'Royal flush' : 'Straight flush'
  if (kind === 6) return 'Full house'
  if (kind === 5) return 'Flush'
  if (kind === 4) return 'Straight'
  if (kind === 2) return 'Two pair'
  return handName(score)
}

export function bestOf(cards: Card[]): number[] {
  let best: number[] | null = null
  for (const five of choose(cards, 5)) {
    const score = scoreFive(five)
    if (!best || compareScores(score, best) > 0) best = score
  }
  if (!best) return [0]
  return best
}

/** The five cards that make the best hand, for showing which cards won. */
export function bestFive(cards: Card[]): Card[] {
  let best: { score: number[]; five: Card[] } | null = null
  for (const five of choose(cards, 5)) {
    const score = scoreFive(five)
    if (!best || compareScores(score, best.score) > 0) best = { score, five }
  }
  return best?.five ?? []
}

export function compareScores(a: number[], b: number[]): number {
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff) return diff
  }
  return 0
}

function scoreFive(cards: Card[]): number[] {
  const ranks = cards.map((card) => card.rank).sort((a, b) => b - a)
  const flush = cards.every((card) => card.suit === cards[0].suit)
  const counts = new Map<number, number>()
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1)
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])
  const unique = [...new Set(ranks)]
  let straightHigh = 0
  if (unique.length === 5 && unique[0] - unique[4] === 4) straightHigh = unique[0]
  if (unique.join(',') === '14,5,4,3,2') straightHigh = 5
  if (flush && straightHigh) return [8, straightHigh]
  if (groups[0][1] === 4) return [7, groups[0][0], groups[1][0]]
  if (groups[0][1] === 3 && groups[1][1] === 2) return [6, groups[0][0], groups[1][0]]
  if (flush) return [5, ...unique]
  if (straightHigh) return [4, straightHigh]
  if (groups[0][1] === 3) return [3, groups[0][0], ...groups.slice(1).map((group) => group[0])]
  if (groups[0][1] === 2 && groups[1][1] === 2) return [2, groups[0][0], groups[1][0], groups[2][0]]
  if (groups[0][1] === 2) return [1, groups[0][0], ...groups.slice(1).map((group) => group[0])]
  return [0, ...unique]
}

function choose<T>(items: T[], count: number): T[][] {
  const out: T[][] = []
  const walk = (start: number, picked: T[]) => {
    if (picked.length === count) {
      out.push([...picked])
      return
    }
    for (let index = start; index < items.length; index++) {
      picked.push(items[index])
      walk(index + 1, picked)
      picked.pop()
    }
  }
  walk(0, [])
  return out
}
