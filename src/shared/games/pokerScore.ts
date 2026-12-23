import type { Card } from '../cards'

const TITLES = [
  'High card',
  'a Pair',
  'Two pair',
  'Three of a kind',
  'a Straight',
  'a Flush',
  'a Full house',
  'Four of a kind',
  'a Straight flush',
]

export function handTitle(score: number[]): string {
  if (score[0] === 8 && score[1] === 14) return 'a Royal flush'
  return TITLES[score[0]] ?? 'a hand'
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
