import type { RoomView } from '../shared/protocol'
import type { Tension } from './band'

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]

/** How close the game is to being decided, read from what everyone at the table can already see. */
export function moodOf(view: Pick<RoomView, 'status' | 'table'>): Tension {
  const table = view.table as Record<string, unknown> | null
  if (view.status !== 'playing' || !table) return 0
  if (table.kind === 'president') {
    if (table.between || table.giving) return 0
    const cards = (table.seats as { cards: number }[]).map((seat) => seat.cards).filter((count) => count > 0)
    const least = Math.min(...cards)
    return least <= 1 ? 2 : least <= 3 ? 1 : 0
  }
  if (table.kind === 'poker') {
    if (table.phase === 'complete' || table.phase === 'match-over') return 0
    const live = (table.seats as { folded: boolean; allIn: boolean }[]).filter((seat) => !seat.folded)
    return live.some((seat) => seat.allIn) ? 2 : table.phase === 'river' || Number(table.pot) >= Number(table.stack) ? 1 : 0
  }
  if (table.kind === 'signal') {
    if (table.phase === 'over') return 0
    const { a, b, aTotal, bTotal } = table.scores as { a: number; b: number; aTotal: number; bTotal: number }
    const least = Math.min(aTotal - a, bTotal - b)
    return least <= 1 ? 2 : least <= 2 ? 1 : 0
  }
  if (table.kind === 'blank') return table.phase === 'guess' ? 2 : table.phase === 'vote' ? 1 : 0
  if (table.kind === 'ultimate') {
    if (table.phase === 'over') return 0
    const won = (table.boards as { winner: string | null }[]).map((board) => board.winner)
    const near = LINES.some((line) => ['x', 'o'].some((mark) => line.filter((index) => won[index] === mark).length === 2 && line.some((index) => !won[index])))
    return near ? 1 : 0
  }
  if (table.kind === 'trivia') return table.double && table.phase === 'ask' ? 1 : 0
  return 0
}
