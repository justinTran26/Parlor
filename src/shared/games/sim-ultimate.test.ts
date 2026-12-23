import { describe, expect, it } from 'vitest'
import type { GameAction } from '../actions'
import { mulberry32, type Rng } from '../cards'
import { chooseAction } from '../../server/bots'
import { applyUltimate, createUltimate, viewUltimate, type Mark, type UltimateState } from './ultimate'

// Stress simulation for Ultimate tic-tac-toe. Default run stays light; set SIM_GAMES for a heavier soak.
const GAMES = Number(process.env.SIM_GAMES) || 1200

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

type Cell = Mark | null
type Board = UltimateState['boards'][number]
type Kind = 'bot' | 'noisy' | 'random'

const seats = (names: string[]) => names.map((name) => ({ id: name.toLowerCase(), name }))

function line(cells: (Cell | 'draw')[]): Mark | null {
  for (const [a, b, c] of LINES) {
    const mark = cells[a]
    if ((mark === 'x' || mark === 'o') && mark === cells[b] && mark === cells[c]) return mark
  }
  return null
}

function expectedWinner(board: Board): Mark | 'draw' | null {
  const mark = line(board.cells)
  if (mark) return mark
  return board.cells.every(Boolean) ? 'draw' : null
}

const isOpen = (board: Board) => !board.winner && board.cells.some((cell) => !cell)

function legalMoves(state: UltimateState): { board: number; cell: number }[] {
  if (state.phase !== 'play') return []
  const forced = state.next !== null && isOpen(state.boards[state.next]) ? state.next : null
  const boards = forced !== null ? [forced] : [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((index) => isOpen(state.boards[index]))
  const moves: { board: number; cell: number }[] = []
  for (const board of boards) {
    for (let cell = 0; cell < 9; cell++) if (!state.boards[board].cells[cell]) moves.push({ board, cell })
  }
  return moves
}

const pick = <T>(list: T[], rng: Rng): T => list[Math.floor(rng() * list.length)]

// Plain assertions: `expect` is far too slow for the hundreds of checks made on every simulated move.
function assert(condition: unknown, message: string | (() => string)): asserts condition {
  if (!condition) throw new Error(typeof message === 'string' ? message : message())
}

/** Every structural invariant that must hold on any reachable state. */
function checkState(state: UltimateState) {
  const where = () => JSON.stringify({ boards: state.boards, next: state.next, turn: state.turn, phase: state.phase, winner: state.winner })
  assert(state.boards.length === 9, () => `nine boards ${where()}`)
  let x = 0
  let o = 0
  for (const board of state.boards) {
    assert(board.cells.length === 9 && Object.keys(board.cells).length === 9, () => `nine cells, no stray keys ${where()}`)
    for (const cell of board.cells) {
      assert(cell === null || cell === 'x' || cell === 'o', () => `cell value ${where()}`)
      if (cell === 'x') x++
      if (cell === 'o') o++
    }
    assert(board.winner === expectedWinner(board), () => `small board winner ${where()}`)
  }
  assert(x - o === 0 || x - o === 1, () => `X count is O count or one more ${where()}`)
  if (state.phase === 'play') {
    assert(state.turn === (x === o ? 0 : 1), () => `turn matches counts ${where()}`)
    assert(state.winner === null, () => `no winner mid-game ${where()}`)
    assert(legalMoves(state).length > 0, () => `a move exists mid-game ${where()}`)
    if (state.next !== null) assert(Number.isInteger(state.next) && isOpen(state.boards[state.next]), () => `next is an open board ${where()}`)
  } else {
    const meta = line(state.boards.map((board) => board.winner))
    if (meta) assert(state.winner === meta, () => `big winner ${where()}`)
    else assert(state.winner === 'draw' && !state.boards.some(isOpen), () => `grid draw only when nothing is open ${where()}`)
    assert(state.next === null, () => `no next after the end ${where()}`)
  }
}

/** Compare one accepted placement against an independent model of the rules. */
function checkTransition(before: UltimateState, move: { board: number; cell: number }, after: UltimateState) {
  const mark: Mark = before.turn === 0 ? 'x' : 'o'
  const where = () => `${JSON.stringify(move)} from ${JSON.stringify(before.boards)} next=${before.next}`
  for (let b = 0; b < 9; b++) {
    for (let c = 0; c < 9; c++) {
      const want = b === move.board && c === move.cell ? mark : before.boards[b].cells[c]
      assert(after.boards[b].cells[c] === want, () => `only the played cell changes ${where()}`)
    }
    // A decided board never changes hands.
    if (before.boards[b].winner) assert(after.boards[b].winner === before.boards[b].winner, () => `decided board is fixed ${where()}`)
  }
  const meta = line(after.boards.map((board) => board.winner))
  if (meta) {
    assert(after.phase === 'over' && after.winner === meta && meta === mark, () => `win detected ${where()}`)
  } else if (!after.boards.some(isOpen)) {
    assert(after.phase === 'over' && after.winner === 'draw', () => `grid draw detected ${where()}`)
  } else {
    assert(after.phase === 'play', () => `game continues ${where()}`)
    assert(after.turn === (before.turn === 0 ? 1 : 0), () => `turn passes ${where()}`)
    assert(after.next === (isOpen(after.boards[move.cell]) ? move.cell : null), () => `sent to the matching board ${where()}`)
  }
}

function illegalActions(state: UltimateState, rng: Rng): { id: string; action: unknown }[] {
  const ids = state.players.map((player) => player.id)
  const actor = ids[state.turn]
  const other = ids[state.turn === 0 ? 1 : 0]
  const legal = legalMoves(state)
  const sample = legal.length ? pick(legal, rng) : { board: 0, cell: 0 }
  const out: { id: string; action: unknown }[] = [
    { id: other, action: { type: 'place', ...sample } },
    { id: 'ghost', action: { type: 'place', ...sample } },
    { id: actor, action: { type: 'place', board: -1, cell: 0 } },
    { id: actor, action: { type: 'place', board: 9, cell: 0 } },
    { id: actor, action: { type: 'place', board: sample.board, cell: -1 } },
    { id: actor, action: { type: 'place', board: sample.board, cell: 9 } },
    { id: actor, action: { type: 'place', board: sample.board, cell: 1.5 } },
    { id: actor, action: { type: 'place', board: sample.board + 0.5, cell: sample.cell } },
    { id: actor, action: { type: 'place', board: sample.board, cell: NaN } },
    { id: actor, action: { type: 'place', board: sample.board, cell: Infinity } },
    { id: actor, action: { type: 'place', board: sample.board, cell: null } },
    { id: actor, action: { type: 'place', board: sample.board, cell: String(sample.cell) } },
    { id: actor, action: { type: 'place', board: String(sample.board), cell: sample.cell } },
    { id: actor, action: { type: 'place', board: [sample.board], cell: sample.cell } },
    { id: actor, action: { type: 'place', board: sample.board } },
    { id: actor, action: { type: 'place' } },
    { id: actor, action: { type: 'continue' } },
    { id: actor, action: { type: 'pass' } },
    { id: actor, action: { type: 'bogus' } },
    { id: actor, action: {} },
    { id: actor, action: 'place' },
    { id: actor, action: null },
    { id: actor, action: undefined },
  ]
  // Occupied cells, the wrong board while sent somewhere, and decided boards when free to roam.
  const legalSet = new Set(legal.map((move) => move.board * 9 + move.cell))
  for (let b = 0; b < 9; b++) {
    for (let c = 0; c < 9; c++) {
      if (legalSet.has(b * 9 + c)) continue
      if (state.boards[b].cells[c] ? rng() < 0.3 : rng() < 0.15) out.push({ id: actor, action: { type: 'place', board: b, cell: c } })
    }
  }
  return out
}

// A cheap fingerprint of everything an action could touch; full JSON on every refusal is too slow.
function fingerprint(state: UltimateState) {
  let cells = ''
  for (const board of state.boards) {
    cells += `${board.winner ?? '-'}${Object.keys(board.cells).length}`
    for (const cell of board.cells) cells += cell ?? '.'
  }
  return `${cells}|${state.next}|${state.turn}|${state.phase}|${state.winner}|${state.log.length}|${state.banner}`
}

function expectRejected(state: UltimateState, id: string, action: unknown, rng: Rng) {
  const snapshot = fingerprint(state)
  let result: ReturnType<typeof applyUltimate>
  try {
    result = applyUltimate(state, id, action as GameAction, rng)
  } catch (error) {
    throw new Error(`threw on ${id} ${JSON.stringify(action)}: ${String(error)}`)
  }
  assert(!result.ok, `${id} ${JSON.stringify(action)} should be refused (next=${state.next}, phase=${state.phase})`)
  assert(fingerprint(state) === snapshot, `refused action mutated the input ${JSON.stringify(action)}`)
}

function chooseFor(kind: Kind, state: UltimateState, id: string, rng: Rng, stats: Stats) {
  // A noisy bot strays 15% of the time so bot-vs-bot games are not all the same game.
  if (kind === 'bot' || (kind === 'noisy' && rng() >= 0.15)) {
    const action = chooseAction(viewUltimate(state, id))
    if (!action || action.type !== 'place') {
      stats.botNull++
      return pick(legalMoves(state), rng)
    }
    return { board: action.board, cell: action.cell }
  }
  return pick(legalMoves(state), rng)
}

interface Stats {
  games: number
  moves: number
  rejected: number
  wins: Record<string, number>
  botNull: number
  sentToClosed: number
}

function playGame(seed: number, kinds: [Kind, Kind], stats: Stats, adversary: boolean) {
  const rng = mulberry32(seed)
  let state = createUltimate(seats(['Ava', 'Ben']), rng)
  checkState(state)
  for (let step = 0; step < 82; step++) {
    if (state.phase === 'over') break
    if (adversary) {
      for (const bad of illegalActions(state, rng)) {
        expectRejected(state, bad.id, bad.action, rng)
        stats.rejected++
      }
      // Occasionally confirm every legal move is accepted (no legal move is ever refused).
      if (rng() < 0.15) {
        for (const move of legalMoves(state)) {
          const ok = applyUltimate(state, state.players[state.turn].id, { type: 'place', ...move }, rng)
          assert(ok.ok, `legal move refused ${JSON.stringify(move)} ${!ok.ok ? ok.error : ''}`)
        }
      }
    }
    const id = state.players[state.turn].id
    const move = chooseFor(kinds[state.turn], state, id, rng, stats)
    const legal = legalMoves(state).some((item) => item.board === move.board && item.cell === move.cell)
    assert(legal, `${kinds[state.turn]} chose an illegal move ${JSON.stringify(move)}`)
    const result = applyUltimate(state, id, { type: 'place', ...move }, rng)
    assert(result.ok, `legal move refused: ${!result.ok ? result.error : ''}`)
    checkTransition(state, move, result.state)
    checkState(result.state)
    if (result.state.phase === 'play' && !isOpen(result.state.boards[move.cell])) stats.sentToClosed++
    state = result.state
    stats.moves++
  }
  assert(state.phase === 'over', 'game ends within 81 moves')
  stats.wins[state.winner ?? 'none'] = (stats.wins[state.winner ?? 'none'] ?? 0) + 1
  stats.games++
  // Nothing moves after the grid is finished.
  for (const id of ['ava', 'ben']) {
    for (let b = 0; b < 9; b++) expectRejected(state, id, { type: 'place', board: b, cell: (b * 7 + seed) % 9 }, rng)
  }
  return state
}

function freshStats(): Stats {
  return { games: 0, moves: 0, rejected: 0, wins: {}, botNull: 0, sentToClosed: 0 }
}

function play(state: UltimateState, id: string, board: number, cell: number) {
  const result = applyUltimate(state, id, { type: 'place', board, cell }, mulberry32(1))
  if (!result.ok) throw new Error(result.error)
  checkState(result.state)
  return result.state
}

describe('ultimate simulation', () => {
  it('plays mixed matchups to the end with every invariant intact', () => {
    const stats = freshStats()
    const mixes: [Kind, Kind][] = [
      ['noisy', 'noisy'],
      ['bot', 'random'],
      ['random', 'bot'],
      ['random', 'random'],
    ]
    // The pure bot pairing is deterministic, so one game of it is enough.
    playGame(1, ['bot', 'bot'], stats, true)
    for (let game = 1; game < GAMES; game++) {
      playGame(1000 + game, mixes[game % mixes.length], stats, false)
    }
    expect(stats.games).toBe(GAMES)
    expect(stats.botNull).toBe(0)
    expect(stats.wins.draw ?? 0).toBeGreaterThan(0)
    expect(stats.wins.x ?? 0).toBeGreaterThan(0)
    expect(stats.wins.o ?? 0).toBeGreaterThan(0)
    expect(stats.sentToClosed).toBeGreaterThan(0)
    expect(stats.rejected).toBeGreaterThan(0)
    // Surface the counts in the run log.
    console.info(`ultimate sim: ${JSON.stringify(stats)}`)
  }, 120_000)

  it('refuses illegal moves from an adversary on every turn without changing the state', () => {
    const stats = freshStats()
    for (let game = 0; game < Math.max(40, Math.floor(GAMES / 30)); game++) {
      playGame(90_000 + game, game % 2 ? ['random', 'bot'] : ['random', 'random'], stats, true)
    }
    expect(stats.rejected).toBeGreaterThan(1000)
    console.info(`ultimate adversary: ${JSON.stringify(stats)}`)
  }, 120_000)

  it('rejects string, float and null indices instead of writing a stray key (regression)', () => {
    const rng = mulberry32(5)
    let state = createUltimate(seats(['Ava', 'Ben']), rng)
    for (const action of [
      { type: 'place', board: 0, cell: 1.5 },
      { type: 'place', board: 0, cell: null },
      { type: 'place', board: '0', cell: '4' },
      { type: 'place', board: 0, cell: '4' },
    ]) {
      expectRejected(state, 'ava', action, rng)
    }
    // A string index used to be accepted and left `next` as a string, so the real client's numeric move was always refused.
    state = play(state, 'ava', 0, 4)
    expect(state.next).toBe(4)
    state = play(state, 'ben', 4, 0)
    expect(state.next).toBe(0)
  })

  it('opens the grid when sent to a won board', () => {
    let state = createUltimate(seats(['Ava', 'Ben']), mulberry32(2))
    state.boards[4] = { cells: ['x', 'x', 'x', 'o', 'o', null, null, null, null], winner: 'x' }
    state.boards[0].cells[0] = 'o'
    state.boards[0].cells[1] = 'x'
    // x: 4, o: 3 → it is O's turn.
    state.turn = 1
    state.next = null
    state = play(state, 'ben', 1, 4)
    expect(state.next).toBeNull()
    expect(state.banner).toBe('Ava plays anywhere.')
    // Any open board works, but the won board stays closed.
    expectRejected(state, 'ava', { type: 'place', board: 4, cell: 5 }, mulberry32(1))
    state = play(state, 'ava', 8, 8)
    expect(state.next).toBe(8)
  })

  it('opens the grid when sent to a full drawn board', () => {
    let state = createUltimate(seats(['Ava', 'Ben']), mulberry32(2))
    state.boards[3] = { cells: ['x', 'o', 'x', 'x', 'o', 'o', 'o', 'x', 'x'], winner: 'draw' }
    // x: 5, o: 4 → O to move.
    state.turn = 1
    state = play(state, 'ben', 0, 3)
    expect(state.next).toBeNull()
    expectRejected(state, 'ava', { type: 'place', board: 3, cell: 0 }, mulberry32(1))
    state = play(state, 'ava', 6, 0)
    expect(state.next).toBe(0)
  })

  it('draws a small board when it fills without a line, and that board counts for nobody', () => {
    let state = createUltimate(seats(['Ava', 'Ben']), mulberry32(2))
    // Boards 0 and 1 are X's; board 2 fills to a draw on X's move, so no line on the big grid.
    state.boards[0] = { cells: ['x', 'x', 'x', 'o', 'o', null, null, null, null], winner: 'x' }
    state.boards[1] = { cells: ['x', 'x', 'x', 'o', 'o', null, null, null, null], winner: 'x' }
    state.boards[2] = { cells: ['x', 'o', 'x', 'x', 'o', 'o', 'o', 'x', null], winner: null }
    state.boards[5].cells = ['o', 'o', null, null, null, null, null, null, null]
    // x: 6+4 = 10, o: 4+4+2 = 10 → X to move, sent to board 2.
    state.turn = 0
    state.next = 2
    state = play(state, 'ava', 2, 8)
    expect(state.boards[2].winner).toBe('draw')
    expect(state.phase).toBe('play')
    expect(state.next).toBe(8)
  })

  it('wins the game on a move that also fills the board', () => {
    let state = createUltimate(seats(['Ava', 'Ben']), mulberry32(2))
    state.boards[0] = { cells: ['x', 'x', 'x', null, null, null, null, null, null], winner: 'x' }
    state.boards[1] = { cells: ['x', 'x', 'x', null, null, null, null, null, null], winner: 'x' }
    // Last empty cell of board 2 completes the diagonal and the board at once.
    state.boards[2] = { cells: ['x', 'o', 'o', 'o', 'x', 'x', 'x', 'o', null], winner: null }
    state.boards[3].cells = ['o', 'o', null, 'o', 'o', null, null, null, null]
    state.boards[5].cells = ['o', null, null, 'o', null, null, null, null, null]
    // x: 3+3+4 = 10, o: 4+4+2 = 10 → X to move.
    state.turn = 0
    state.next = 2
    state = play(state, 'ava', 2, 8)
    expect(state.boards[2].winner).toBe('x')
    expect(state.boards[2].cells.every(Boolean)).toBe(true)
    expect(state.phase).toBe('over')
    expect(state.winner).toBe('x')
  })

  it('draws the whole grid on the last move', () => {
    let state = createUltimate(seats(['Ava', 'Ben']), mulberry32(2))
    // Decided boards with no big line: x o x / x o o / o x _
    const owners: Mark[] = ['x', 'o', 'x', 'x', 'o', 'o', 'o', 'x']
    owners.forEach((owner, index) => {
      state.boards[index] =
        owner === 'x'
          ? { cells: ['x', 'x', 'x', 'o', 'o', null, null, null, null], winner: 'x' }
          : { cells: ['o', 'o', 'o', 'x', 'x', null, null, null, null], winner: 'o' }
    })
    // Board 8 has one empty cell and filling it makes no line. Counts are level, so X moves.
    state.boards[8] = { cells: ['x', 'o', 'x', 'x', 'o', 'o', 'o', 'x', null], winner: null }
    state.turn = 0
    state.next = 8
    checkState(state)
    state = play(state, 'ava', 8, 8)
    expect(state.boards[8].winner).toBe('draw')
    expect(state.phase).toBe('over')
    expect(state.winner).toBe('draw')
    expect(state.banner).toBe('The grid is drawn.')
  })

  it('draws the grid once every board is decided without a line, even with empty cells left', () => {
    let state = createUltimate(seats(['Ava', 'Ben']), mulberry32(2))
    // Claims x o x / o o x / x x _ ; O taking board 8 leaves no line of three.
    const owners: Mark[] = ['x', 'o', 'x', 'o', 'o', 'x', 'x', 'x']
    owners.forEach((owner, index) => {
      state.boards[index] =
        owner === 'x'
          ? { cells: ['x', 'x', 'x', 'o', 'o', null, null, null, null], winner: 'x' }
          : { cells: ['o', 'o', 'o', 'x', 'x', null, null, null, null], winner: 'o' }
    })
    // Net +2 for X from the claimed boards, -1 here → O to move.
    state.boards[8] = { cells: ['o', 'o', null, 'x', 'x', null, 'o', null, null], winner: null }
    state.turn = 1
    state.next = 8
    checkState(state)
    state = play(state, 'ben', 8, 2)
    expect(state.boards[8].winner).toBe('o')
    expect(state.phase).toBe('over')
    expect(state.winner).toBe('draw')
  })

  it('swaps X on every rematch', () => {
    const rng = mulberry32(9)
    let state = createUltimate(seats(['Ava', 'Ben']), rng)
    const firsts: string[] = []
    for (let round = 0; round < 6; round++) {
      firsts.push(state.players[0].id)
      expect(viewUltimate(state, state.players[0].id).you).toBe('x')
      expect(viewUltimate(state, state.players[0].id).canPlay).toBe(true)
      // Continue is refused mid-game.
      expectRejected(state, 'ava', { type: 'continue' }, rng)
      const stats = freshStats()
      while (state.phase === 'play') {
        const id = state.players[state.turn].id
        const move = chooseFor('bot', state, id, rng, stats)
        state = play(state, id, move.board, move.cell)
      }
      const next = applyUltimate(state, 'ben', { type: 'continue' }, rng)
      if (!next.ok) throw new Error(next.error)
      state = next.state
      expect(state.phase).toBe('play')
      expect(state.turn).toBe(0)
      expect(state.boards.flatMap((board) => board.cells).every((cell) => cell === null)).toBe(true)
    }
    expect(firsts).toEqual(['ava', 'ben', 'ava', 'ben', 'ava', 'ben'])
  })
})
