import { fail, type GameAction, type SeatInfo, type Step } from '../actions'
import type { Rng } from '../cards'

export type Mark = 'x' | 'o'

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

const PLACE = [
  'top left',
  'top',
  'top right',
  'left',
  'center',
  'right',
  'bottom left',
  'bottom',
  'bottom right',
]

interface LocalBoard {
  cells: (Mark | null)[]
  winner: Mark | 'draw' | null
}

export interface UltimateState {
  players: { id: string; name: string }[]
  boards: LocalBoard[]
  next: number | null
  turn: number
  phase: 'play' | 'over'
  winner: Mark | 'draw' | null
  banner: string
  log: string[]
  /** The cell played last, so the board can mark it. */
  last?: { board: number; cell: number } | null
}

export interface UltimateView {
  kind: 'ultimate'
  you: Mark | null
  boards: { cells: (Mark | null)[]; winner: Mark | 'draw' | null }[]
  next: number | null
  phase: 'play' | 'over'
  winner: Mark | 'draw' | null
  banner: string
  log: string[]
  seats: { id: string; name: string; mark: Mark; turn: boolean }[]
  canPlay: boolean
  last: { board: number; cell: number } | null
}

function log(state: UltimateState, line: string) {
  state.log.push(line)
  if (state.log.length > 40) state.log.shift()
}

function lineWinner(cells: (Mark | null)[]): Mark | null {
  for (const [a, b, c] of LINES) {
    const mark = cells[a]
    if (mark && mark === cells[b] && mark === cells[c]) return mark
  }
  return null
}

function settle(board: LocalBoard) {
  const mark = lineWinner(board.cells)
  if (mark) board.winner = mark
  else if (board.cells.every(Boolean)) board.winner = 'draw'
}

function open(board: LocalBoard) {
  return !board.winner && board.cells.some((cell) => !cell)
}

function metaWinner(boards: LocalBoard[]): Mark | 'draw' | null {
  const marks = boards.map((board) => (board.winner === 'x' || board.winner === 'o' ? board.winner : null))
  const line = lineWinner(marks)
  if (line) return line
  if (boards.every((board) => board.winner)) return 'draw'
  return null
}

// Actions arrive as raw JSON, so a string, float or null index must not slip through as a cell key.
function onGrid(index: unknown): index is number {
  return Number.isInteger(index) && (index as number) >= 0 && (index as number) <= 8
}

function freshBoard(): LocalBoard {
  return { cells: Array.from({ length: 9 }, () => null), winner: null }
}

export function createUltimate(seats: SeatInfo[], _rng: Rng): UltimateState {
  const players = seats.slice(0, 2).map((seat) => ({ id: seat.id, name: seat.name }))
  const second = players[1]?.name ?? 'O'
  return {
    players,
    boards: Array.from({ length: 9 }, freshBoard),
    next: null,
    turn: 0,
    phase: 'play',
    winner: null,
    banner: `${players[0]?.name ?? 'X'} plays anywhere.`,
    log: [`${players[0]?.name ?? 'X'} is X. ${second} is O.`],
    last: null,
  }
}

export function applyUltimate(input: UltimateState, playerId: string, action: GameAction, rng: Rng): Step<UltimateState> {
  if (!action || typeof action !== 'object') return fail('You can’t do that right now.')
  if (action.type === 'continue' && input.phase === 'over') {
    // Swap seats so the other player is X and moves first.
    return { ok: true, state: createUltimate([...input.players].reverse(), rng) }
  }
  const state = structuredClone(input)
  if (state.phase !== 'play') return fail('This grid is finished.')
  const actor = state.players[state.turn]
  if (!actor || actor.id !== playerId) return fail('Wait for your turn.')
  if (action.type !== 'place') return fail('You can’t do that right now.')
  if (!onGrid(action.board) || !onGrid(action.cell)) return fail('That cell is not on the grid.')
  const forced = state.next !== null && open(state.boards[state.next]) ? state.next : null
  if (forced !== null && action.board !== forced) return fail(`Play in the ${PLACE[forced]}.`)
  const board = state.boards[action.board]
  if (!board || board.winner) return fail('That board is already decided.')
  if (board.cells[action.cell]) return fail('That cell is taken.')

  const mark: Mark = state.turn === 0 ? 'x' : 'o'
  board.cells[action.cell] = mark
  state.last = { board: action.board, cell: action.cell }
  settle(board)
  log(state, `${actor.name} plays the ${PLACE[action.cell]} of the ${PLACE[action.board]}.`)
  if (board.winner === mark) log(state, `${actor.name} takes the ${PLACE[action.board]}.`)

  const meta = metaWinner(state.boards)
  if (meta === 'x' || meta === 'o') {
    state.phase = 'over'
    state.winner = meta
    state.next = null
    state.banner = `${actor.name} wins.`
    log(state, `${actor.name} wins the grid.`)
    return { ok: true, state }
  }
  if (meta === 'draw' || state.boards.every((item) => !open(item))) {
    state.phase = 'over'
    state.winner = 'draw'
    state.next = null
    state.banner = 'The grid is drawn.'
    log(state, 'The grid is drawn.')
    return { ok: true, state }
  }

  state.turn = state.turn === 0 ? 1 : 0
  state.next = open(state.boards[action.cell]) ? action.cell : null
  const next = state.players[state.turn]
  state.banner = state.next === null ? `${next.name} plays anywhere.` : `${next.name} plays in the ${PLACE[state.next]}.`
  return { ok: true, state }
}

export function viewUltimate(state: UltimateState, playerId: string): UltimateView {
  const youIndex = state.players.findIndex((player) => player.id === playerId)
  return {
    kind: 'ultimate',
    you: youIndex === 0 ? 'x' : youIndex === 1 ? 'o' : null,
    boards: state.boards.map((board) => ({ cells: board.cells, winner: board.winner })),
    next: state.phase === 'play' ? state.next : null,
    phase: state.phase,
    winner: state.winner,
    banner: state.banner,
    log: state.log.slice(-8),
    seats: state.players.map((player, index) => ({
      id: player.id,
      name: player.name,
      mark: index === 0 ? 'x' : 'o',
      turn: state.phase === 'play' && index === state.turn,
    })),
    canPlay: state.phase === 'play' && state.players[state.turn]?.id === playerId,
    last: state.last ?? null,
  }
}

export function ultimateChat(): { public: boolean } {
  return { public: true }
}
