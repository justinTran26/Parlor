import { afterEach, describe, expect, it, vi } from 'vitest'
import { chooseAction } from '../../server/bots'
import { applyMessage, createRoom, present } from '../../server/room'
import type { GameAction, SeatInfo } from '../actions'
import { mulberry32, type Rng } from '../cards'
import { applySignal, clueClash, createSignal, signalChat, viewSignal, type SignalState, type SignalView } from './signal'

/**
 * Stress simulation for Codeword ('signal'). Every step is checked against an independent
 * legality oracle written from the catalog rules, and a set of invariants on state and views.
 * Heavier run: SIM_GAMES=2000 npx vitest run src/shared/games/sim-signal.test.ts
 */

const GAMES_PER_SPLIT = Number(process.env.SIM_GAMES ?? 24)
const STEP_BUDGET = 600

type Policy = 'bot' | 'random'

afterEach(() => {
  vi.restoreAllMocks()
})

function pick<T>(rng: Rng, list: T[]): T {
  return list[Math.floor(rng() * list.length)]
}

/** Every team split the lobby allows: both teams need two players (room.ts hint()). */
function splits() {
  const out: { a: number; b: number }[] = []
  for (let n = 4; n <= 8; n++) for (let a = 2; a <= n - 2; a++) out.push({ a, b: n - a })
  return out
}

function makeSeats(a: number, b: number, rng: Rng): SeatInfo[] {
  const seats: SeatInfo[] = []
  for (let i = 0; i < a; i++) seats.push({ id: `a${i}`, name: `Red ${i}`, team: 'a' })
  for (let i = 0; i < b; i++) seats.push({ id: `b${i}`, name: `Blue ${i}`, team: 'b' })
  // The lobby keeps one lead per team; occasionally drop the flag to exercise the fallback.
  for (const team of ['a', 'b'] as const) {
    const members = seats.filter((seat) => seat.team === team)
    if (rng() < 0.9) pick(rng, members).lead = true
  }
  // Seat order in the room is arbitrary.
  return seats.sort(() => rng() - 0.5)
}

function teamOf(state: SignalState, id: string): 'a' | 'b' | null {
  return state.teams.a.includes(id) ? 'a' : state.teams.b.includes(id) ? 'b' : null
}

function remainingOf(state: SignalState, team: 'a' | 'b') {
  return state.tiles.filter((tile) => tile.owner === team && !tile.revealed).length
}

/** Independent reading of the written rules: should this action be accepted? */
function legal(state: SignalState, id: string, action: GameAction): boolean {
  if (state.phase === 'over') return action.type === 'continue'
  const team = teamOf(state, id)
  if (!team) return false
  const isLead = state.leads[team] === id
  const onTurn = team === state.turn
  if (action.type === 'clue') {
    if (state.phase !== 'clue' || !isLead || !onTurn) return false
    if (typeof action.word !== 'string') return false
    const word = action.word.trim().toLowerCase()
    if (!/^[a-z]{2,20}$/.test(word)) return false
    if (state.tiles.some((tile) => !tile.revealed && tile.text.toLowerCase() === word)) return false
    if (clueClash(state.tiles, word)) return false
    const left = remainingOf(state, state.turn)
    return Number.isInteger(action.count) && action.count >= 0 && action.count <= left
  }
  if (action.type === 'guess') {
    if (state.phase !== 'guess' || isLead || !onTurn) return false
    const tile = state.tiles.find((item) => item.id === action.word || item.text === action.word)
    return Boolean(tile && !tile.revealed)
  }
  if (action.type === 'end-turn') {
    return state.phase === 'guess' && !isLead && onTurn && state.madeGuess
  }
  return false
}

const EDGE_WORDS = [
  '',
  ' ',
  'a',
  'ab',
  'zz',
  'two words',
  'tab\tword',
  'x'.repeat(20),
  'x'.repeat(21),
  'y'.repeat(5000),
  'café',
  'ñandu',
  'слово',
  '日本',
  '🙂',
  'hyphen-word',
  "o'clock",
  'abc123',
  '  padded  ',
  'ZEBRA',
  'zebra',
  'quokka',
  'nimbus',
  'flux',
  '\u0000null',
  'ab​cd',
]

function boardVariants(state: SignalState, rng: Rng): string[] {
  const tile = pick(rng, state.tiles)
  const text = tile.text
  const part = text.split(' ').find((p) => p.length > 2) ?? text
  return [text, text.toUpperCase(), ` ${text} `, `${part}s`, `${part}ing`, part.slice(0, Math.max(3, part.length - 1)), text.replace(/ /g, '')]
}

function randomClue(state: SignalState, rng: Rng): GameAction {
  const left = remainingOf(state, state.turn)
  const word = rng() < 0.6 ? pick(rng, ['zebra', 'quokka', 'nimbus', 'flux', 'vortex', 'gizmo', 'kumquat']) : rng() < 0.5 ? pick(rng, EDGE_WORDS) : pick(rng, boardVariants(state, rng))
  const count = pick(rng, [0, 1, left, Math.max(0, left - 1), Math.floor(rng() * (left + 1))])
  return { type: 'clue', word, count }
}

function randomLegalish(state: SignalState, id: string, rng: Rng): GameAction | null {
  const team = teamOf(state, id)
  if (!team || team !== state.turn) return null
  const isLead = state.leads[team] === id
  if (state.phase === 'clue' && isLead) return randomClue(state, rng)
  if (state.phase === 'guess' && !isLead) {
    if (state.madeGuess && rng() < 0.25) return { type: 'end-turn' }
    const covered = state.tiles.filter((tile) => !tile.revealed)
    const tile = pick(rng, covered)
    return { type: 'guess', word: rng() < 0.5 ? tile.id : tile.text }
  }
  return null
}

function adversary(state: SignalState, rng: Rng): { id: string; action: GameAction } {
  const everyone = [...state.teams.a, ...state.teams.b, 'ghost']
  const id = pick(rng, everyone)
  const revealed = state.tiles.filter((tile) => tile.revealed)
  const covered = state.tiles.filter((tile) => !tile.revealed)
  const options: GameAction[] = [
    randomClue(state, rng),
    { type: 'clue', word: pick(rng, boardVariants(state, rng)), count: 1 },
    { type: 'clue', word: 'zebra', count: -1 },
    { type: 'clue', word: 'zebra', count: 1.5 },
    { type: 'clue', word: 'zebra', count: 26 },
    { type: 'clue', word: 'zebra', count: NaN },
    { type: 'clue', word: 'zebra', count: Infinity },
    { type: 'clue', word: 'zebra', count: '2' as unknown as number },
    { type: 'clue', word: 7 as unknown as string, count: 1 },
    { type: 'clue', word: null as unknown as string, count: 1 },
    { type: 'clue' } as unknown as GameAction,
    { type: 'guess', word: covered.length ? pick(rng, covered).id : 'w0' },
    { type: 'guess', word: revealed.length ? pick(rng, revealed).id : 'w99' },
    { type: 'guess', word: revealed.length ? pick(rng, revealed).text : 'nope' },
    { type: 'guess', word: 'w25' },
    { type: 'guess', word: 'w-1' },
    { type: 'guess', word: '' },
    { type: 'guess', word: covered.length ? pick(rng, covered).text.toUpperCase() : 'X' },
    { type: 'guess', word: 3 as unknown as string },
    { type: 'guess' } as unknown as GameAction,
    { type: 'end-turn' },
    { type: 'continue' },
    { type: 'pass' },
    { type: 'fold' },
    { type: 'nonsense' } as unknown as GameAction,
    {} as unknown as GameAction,
  ]
  return { id, action: pick(rng, options) }
}

function sameState(a: SignalState, b: SignalState) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function checkInvariants(prev: SignalState | null, state: SignalState, ctx: string) {
  const fail = (msg: string) => {
    throw new Error(`${ctx}: ${msg}`)
  }
  const other = state.start === 'a' ? 'b' : 'a'
  const tally = (owner: string) => state.tiles.filter((tile) => tile.owner === owner).length
  if (state.tiles.length !== 25) fail('25 tiles')
  if (new Set(state.tiles.map((t) => t.id)).size !== 25) fail('unique ids')
  if (new Set(state.tiles.map((t) => t.text)).size !== 25) fail('unique words')
  if (tally(state.start) !== 9 || tally(other) !== 8 || tally('neutral') !== 7 || tally('snare') !== 1) fail('owner split')
  if (prev) {
    prev.tiles.forEach((tile, i) => {
      const now = state.tiles[i]
      if (tile.id !== now.id || tile.text !== now.text || tile.owner !== now.owner) fail('tile identity changed')
      if (tile.revealed && !now.revealed) fail('tile un-revealed')
    })
    const flipped = state.tiles.filter((t, i) => t.revealed && !prev.tiles[i].revealed).length
    if (flipped > 1) fail('more than one tile revealed in one step')
  }
  if (!state.leads.a || !state.teams.a.includes(state.leads.a)) fail('lead a not on team a')
  if (!state.leads.b || !state.teams.b.includes(state.leads.b)) fail('lead b not on team b')

  const snareHit = state.tiles.some((t) => t.owner === 'snare' && t.revealed)
  const aDone = remainingOf(state, 'a') === 0
  const bDone = remainingOf(state, 'b') === 0
  const shouldEnd = snareHit || aDone || bDone
  if ((state.phase === 'over') !== shouldEnd) fail(`phase ${state.phase} but end condition ${shouldEnd}`)
  if (state.phase === 'over') {
    if (!state.winner) fail('over without winner')
    if (!snareHit) {
      if (aDone && bDone) fail('both teams done')
      if (state.winner !== (aDone ? 'a' : 'b')) fail('wrong winner on completion')
    } else if (prev && prev.phase !== 'over') {
      if (state.winner === prev.turn) fail('snare picker won')
    }
  } else {
    if (state.winner) fail('winner set before the end')
  }
  if (state.phase === 'clue') {
    if (state.clue !== null) fail('clue phase keeps a clue')
    if (state.guessesLeft !== 0) fail('guesses left in clue phase')
    if (state.madeGuess) fail('madeGuess in clue phase')
  }
  if (state.phase === 'guess') {
    if (!state.clue) fail('guess phase without clue')
    const cap = state.clue!.count === 0 ? 25 : state.clue!.count + 1
    if (state.guessesLeft < 1 || state.guessesLeft > cap) fail(`guessesLeft ${state.guessesLeft} cap ${cap}`)
    const last = state.history.at(-1)
    if (!last || last.team !== state.turn || last.word !== state.clue!.word) fail('history out of step')
    const used = last!.picks.length
    if (used !== cap - state.guessesLeft) fail('guesses used mismatch')
    if (state.madeGuess !== used > 0) fail('madeGuess mismatch')
  }
  if (state.guessesLeft < 0) fail('negative guesses')
  const picks = state.history.flatMap((h) => h.picks)
  if (picks.length !== state.tiles.filter((t) => t.revealed).length) fail('history picks vs revealed')

  // Views.
  const ids = [...state.teams.a, ...state.teams.b, 'ghost']
  const views = new Map<string, SignalView>()
  for (const id of ids) {
    const view = viewSignal(state, id)
    views.set(id, view)
    const team = teamOf(state, id)
    const isLead = team ? state.leads[team] === id : false
    if (view.youAreLead !== isLead) fail('youAreLead')
    if (view.yourTeam !== team) fail('yourTeam')
    if (view.scores.a !== state.tiles.filter((t) => t.owner === 'a' && t.revealed).length) fail('score a')
    if (view.scores.b !== state.tiles.filter((t) => t.owner === 'b' && t.revealed).length) fail('score b')
    if (view.scores.aTotal !== tally('a') || view.scores.bTotal !== tally('b')) fail('totals')
    // Once the board is done, everyone sees the map.
    const over = state.phase === 'over'
    view.tiles.forEach((vt, i) => {
      const tile = state.tiles[i]
      if (vt.revealed !== tile.revealed) fail('view revealed')
      if (tile.revealed && vt.owner !== tile.owner) fail('revealed owner hidden')
      if (!tile.revealed && !isLead && !over && vt.owner !== null) fail(`hidden owner leaked to ${id}`)
      if (!tile.revealed && isLead && vt.owner !== tile.owner) fail('lead missing map')
      if (!isLead && !over && vt.yours) fail('yours leaked')
    })
    if (!isLead && !over) {
      // Nothing in the serialized view should name the owner of a covered tile.
      const json = JSON.stringify(view)
      const covered = state.tiles.filter((t) => !t.revealed)
      if (covered.some((t) => t.owner === 'snare') && json.includes('"snare"')) fail('snare word leaked')
    }
    if (view.guessesLeft < 0) fail('view negative guesses')
    if (view.canClue && (state.phase !== 'clue' || !isLead || team !== state.turn)) fail('canClue')
    if (view.canGuess && (state.phase !== 'guess' || isLead || team !== state.turn)) fail('canGuess')
    if (view.canEnd && !view.canGuess) fail('canEnd without canGuess')
    const chat = signalChat(state, id)
    if (isLead && state.phase !== 'over' && chat.public) fail('lead chat open')
  }
  // Exactly one seat can clue in the clue phase; at least one can guess in the guess phase.
  if (state.phase === 'clue') {
    const cluers = ids.filter((id) => views.get(id)!.canClue)
    if (cluers.length !== 1) fail(`cluers ${cluers.length}`)
  }
  if (state.phase === 'guess') {
    if (!ids.some((id) => views.get(id)!.canGuess)) fail('nobody can guess')
  }
}

interface Stats {
  games: number
  steps: number
  rejected: number
  wins: Record<string, number>
  snareEnds: number
}

function playGame(seed: number, a: number, b: number, mode: 'mixed' | 'bot-lead-human-guess', stats: Stats) {
  const rng = mulberry32(seed)
  const botRng = mulberry32(seed ^ 0x9e3779b9)
  vi.spyOn(Math, 'random').mockImplementation(botRng)
  const seats = makeSeats(a, b, rng)
  let state = createSignal(seats, rng)
  const ctx = (step: number) => `seed=${seed} split=${a}v${b} mode=${mode} step=${step}`
  checkInvariants(null, state, ctx(0))
  const policy = new Map<string, Policy>()
  for (const seat of seats) {
    const lead = state.leads.a === seat.id || state.leads.b === seat.id
    policy.set(seat.id, mode === 'bot-lead-human-guess' ? (lead ? 'bot' : 'random') : rng() < 0.5 ? 'bot' : 'random')
  }
  const adversaryRate = mode === 'mixed' ? 0.35 : 0.1
  let accepted = 0
  let clueFails = 0
  for (let step = 1; step <= STEP_BUDGET; step++) {
    let id: string
    let action: GameAction | null = null
    if (rng() < adversaryRate) {
      ;({ id, action } = adversary(state, rng))
    } else {
      const actors = state.teams[state.turn].filter((pid) => (state.phase === 'clue') === (state.leads[state.turn] === pid))
      if (state.phase === 'over') break
      if (actors.length === 0) throw new Error(`${ctx(step)}: stuck, nobody can act`)
      id = pick(rng, actors)
      const useBot = policy.get(id) === 'bot' || clueFails > 6
      action = useBot ? chooseAction(viewSignal(state, id)) : randomLegalish(state, id, rng)
      if (!action) throw new Error(`${ctx(step)}: ${policy.get(id)} player ${id} had no move`)
    }
    const before = structuredClone(state)
    const expected = legal(state, id, action)
    let result: ReturnType<typeof applySignal>
    try {
      result = applySignal(state, id, action, rng)
    } catch (error) {
      throw new Error(`${ctx(step)}: threw on ${JSON.stringify(action)} by ${id}: ${(error as Error).message}`)
    }
    if (!sameState(before, state)) throw new Error(`${ctx(step)}: input mutated`)
    stats.steps += 1
    if (result.ok !== expected) {
      throw new Error(`${ctx(step)}: ${id} ${JSON.stringify(action).slice(0, 120)} expected ok=${expected} got ${JSON.stringify(result).slice(0, 200)} phase=${state.phase} turn=${state.turn}`)
    }
    if (!result.ok) {
      stats.rejected += 1
      if (action.type === 'clue' && policy.get(id) === 'random') clueFails += 1
      continue
    }
    if (action.type === 'continue') throw new Error(`${ctx(step)}: continue accepted mid-game`)
    if (action.type === 'clue') clueFails = 0
    accepted += 1
    checkInvariants(state, result.state, ctx(step))
    state = result.state
    if (state.phase === 'over') break
  }
  if (state.phase !== 'over') throw new Error(`${ctx(STEP_BUDGET)}: did not finish (accepted ${accepted})`)
  stats.games += 1
  stats.wins[state.winner!] = (stats.wins[state.winner!] ?? 0) + 1
  if (state.tiles.some((t) => t.owner === 'snare' && t.revealed)) stats.snareEnds += 1

  // After the end: everything but continue is refused, and continue deals a fresh board for the same table.
  for (const id of [...state.teams.a, ...state.teams.b]) {
    for (const action of [{ type: 'guess', word: 'w0' }, { type: 'clue', word: 'zebra', count: 1 }, { type: 'end-turn' }] as GameAction[]) {
      const res = applySignal(state, id, action, rng)
      expect(res.ok).toBe(false)
    }
  }
  const next = applySignal(state, state.teams.a[0], { type: 'continue' }, rng)
  expect(next.ok).toBe(true)
  if (next.ok) {
    expect(next.state.teams).toEqual(state.teams)
    // The clue-giving passes to the next player on each team.
    const rotate = (team: 'a' | 'b') => state.teams[team][(state.teams[team].indexOf(state.leads[team]) + 1) % state.teams[team].length]
    expect(next.state.leads).toEqual({ a: rotate('a'), b: rotate('b') })
    expect(next.state.phase).toBe('clue')
    checkInvariants(null, next.state, `${ctx(-1)} continue`)
  }
}

const people = (): SeatInfo[] => [
  { id: 'a1', name: 'Ava', team: 'a', lead: true },
  { id: 'a2', name: 'Ben', team: 'a' },
  { id: 'b1', name: 'Cho', team: 'b', lead: true },
  { id: 'b2', name: 'Dee', team: 'b' },
]

function cluedFor(seed: number, count = 1) {
  const rng = mulberry32(seed)
  const state = createSignal(people(), rng)
  const lead = state.leads[state.turn]
  const word = ['zebra', 'quokka', 'vortex', 'kumquat'].find((w) => !clueClash(state.tiles, w))!
  const step = applySignal(state, lead, { type: 'clue', word, count }, rng)
  if (!step.ok) throw new Error(step.error)
  const guesser = state.teams[state.turn].find((id) => id !== lead)!
  return { state: step.state, rng, guesser }
}

describe('Codeword simulation', () => {
  it('plays full games for every lobby split with bots, random and adversarial players', () => {
    const stats: Stats = { games: 0, steps: 0, rejected: 0, wins: {}, snareEnds: 0 }
    let seed = 1
    for (const { a, b } of splits()) {
      for (let g = 0; g < GAMES_PER_SPLIT; g++) playGame(seed++ * 7919, a, b, 'mixed', stats)
      for (let g = 0; g < Math.ceil(GAMES_PER_SPLIT / 4); g++) playGame(seed++ * 7919, a, b, 'bot-lead-human-guess', stats)
    }
    expect(stats.games).toBe(splits().length * (GAMES_PER_SPLIT + Math.ceil(GAMES_PER_SPLIT / 4)))
    expect(stats.wins.a).toBeGreaterThan(0)
    expect(stats.wins.b).toBeGreaterThan(0)
    expect(stats.rejected).toBeGreaterThan(0)
    if (process.env.SIM_VERBOSE) console.log('signal sim', stats)
  }, 600_000)

  it('plays all-bot games to the end at every size', () => {
    for (const { a, b } of splits()) {
      for (let seed = 1; seed <= 10; seed++) {
        const rng = mulberry32(seed * 31 + a * 7 + b)
        vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed))
        let state = createSignal(makeSeats(a, b, rng), rng)
        let steps = 0
        while (state.phase !== 'over') {
          const actor = [...state.teams.a, ...state.teams.b].find((id) => chooseAction(viewSignal(state, id)))
          if (!actor || steps++ > 300) throw new Error(`bot game stuck seed=${seed} ${a}v${b}`)
          const action = chooseAction(viewSignal(state, actor))!
          const step = applySignal(state, actor, action, rng)
          if (!step.ok) throw new Error(`bot made an illegal move: ${JSON.stringify(action)} -> ${step.error}`)
          checkInvariants(state, step.state, `bots seed=${seed}`)
          state = step.state
        }
      }
    }
  })
})

describe('Codeword edge cases', () => {
  it('guessing the last tile of the other team hands them the win', () => {
    const { state, rng, guesser } = cluedFor(11)
    const them = state.turn === 'a' ? 'b' : 'a'
    const theirs = state.tiles.filter((t) => t.owner === them)
    theirs.slice(1).forEach((t) => (t.revealed = true))
    const step = applySignal(state, guesser, { type: 'guess', word: theirs[0].id }, rng)
    expect(step.ok).toBe(true)
    if (!step.ok) return
    expect(step.state.phase).toBe('over')
    expect(step.state.winner).toBe(them)
  })

  it('revealing your own last tile wins even with guesses left', () => {
    const { state, rng, guesser } = cluedFor(12, 1)
    const mine = state.tiles.filter((t) => t.owner === state.turn)
    mine.slice(1).forEach((t) => (t.revealed = true))
    const step = applySignal(state, guesser, { type: 'guess', word: mine[0].id }, rng)
    expect(step.ok && step.state.winner).toBe(state.turn)
  })

  it('the snare on the very first guess loses for the guessing team', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { state, rng, guesser } = cluedFor(seed)
      const snare = state.tiles.find((t) => t.owner === 'snare')!
      const step = applySignal(state, guesser, { type: 'guess', word: snare.text }, rng)
      expect(step.ok).toBe(true)
      if (!step.ok) return
      expect(step.state.phase).toBe('over')
      expect(step.state.winner).toBe(state.turn === 'a' ? 'b' : 'a')
      checkInvariants(state, step.state, `snare seed=${seed}`)
    }
  })

  it('count 0 lets the team keep guessing until a miss', () => {
    const { state: start, rng, guesser } = cluedFor(21, 0)
    expect(start.guessesLeft).toBe(25)
    let state = start
    const team = state.turn
    const mine = state.tiles.filter((t) => t.owner === team)
    for (const tile of mine.slice(0, -1)) {
      const step = applySignal(state, guesser, { type: 'guess', word: tile.id }, rng)
      expect(step.ok).toBe(true)
      if (!step.ok) return
      state = step.state
      expect(state.phase).toBe('guess')
      expect(state.turn).toBe(team)
    }
    const neutral = state.tiles.find((t) => t.owner === 'neutral')!
    const miss = applySignal(state, guesser, { type: 'guess', word: neutral.id }, rng)
    expect(miss.ok && miss.state.turn).not.toBe(team)
  })

  it('count n allows exactly n+1 guesses', () => {
    const { state: start, rng, guesser } = cluedFor(22, 2)
    let state = start
    const team = state.turn
    const mine = state.tiles.filter((t) => t.owner === team)
    for (let i = 0; i < 3; i++) {
      const step = applySignal(state, guesser, { type: 'guess', word: mine[i].id }, rng)
      expect(step.ok).toBe(true)
      if (!step.ok) return
      state = step.state
    }
    expect(state.turn).not.toBe(team)
    expect(state.phase).toBe('clue')
  })

  it('max count is the team’s remaining words, one more is refused', () => {
    const rng = mulberry32(5)
    const state = createSignal(people(), rng)
    const lead = state.leads[state.turn]
    expect(applySignal(state, lead, { type: 'clue', word: 'zebra', count: 9 }, rng).ok).toBe(true)
    expect(applySignal(state, lead, { type: 'clue', word: 'zebra', count: 10 }, rng).ok).toBe(false)
  })

  it('refuses clues that are board words in any case or padding', () => {
    const rng = mulberry32(8)
    const state = createSignal(people(), rng)
    const lead = state.leads[state.turn]
    const single = state.tiles.find((t) => /^[a-z]+$/.test(t.text))!
    for (const word of [single.text, single.text.toUpperCase(), `  ${single.text}\t`, `${single.text}s`]) {
      const step = applySignal(state, lead, { type: 'clue', word, count: 1 }, rng)
      expect(step.ok, word).toBe(false)
    }
  })

  it('refuses malformed payloads without throwing', () => {
    const rng = mulberry32(9)
    const state = createSignal(people(), rng)
    const lead = state.leads[state.turn]
    const before = JSON.stringify(state)
    const bad = [
      { type: 'clue', word: 5, count: 1 },
      { type: 'clue', word: null, count: 1 },
      { type: 'clue', count: 1 },
      { type: 'clue', word: ['zebra'], count: 1 },
      { type: 'clue', word: { toString: () => 'zebra' }, count: 1 },
    ] as unknown as GameAction[]
    for (const action of bad) {
      expect(() => applySignal(state, lead, action, rng)).not.toThrow()
      expect(applySignal(state, lead, action, rng).ok).toBe(false)
    }
    expect(JSON.stringify(state)).toBe(before)
  })

  it('bot leads with person guessers finish the board', () => {
    const stats: Stats = { games: 0, steps: 0, rejected: 0, wins: {}, snareEnds: 0 }
    for (let seed = 1; seed <= 20; seed++) playGame(seed * 101, 2, 2, 'bot-lead-human-guess', stats)
    expect(stats.games).toBe(20)
  })

  it('the lobby will not deal a team that is only its lead', () => {
    const created = createRoom('signal', 'Ava', 4)
    if ('error' in created) throw new Error(created.error)
    const { room } = created
    for (let i = 0; i < 3; i++) applyMessage(room, created.seat.id, { type: 'bot' })
    // Move everyone but one seat onto Red.
    const blue = room.seats.filter((seat) => seat.team === 'b')
    for (const seat of blue.slice(1)) {
      seat.team = 'a'
      seat.lead = false
    }
    expect(present(room, created.seat.id).canStart).toBe(false)
    expect(applyMessage(room, created.seat.id, { type: 'start' })).toMatch(/two players/)
  })

  it('a spectator view never shows the map', () => {
    const state = createSignal(people(), mulberry32(3))
    const view: SignalView = viewSignal(state, 'nobody')
    expect(view.tiles.every((t) => t.owner === null)).toBe(true)
    expect(view.canClue || view.canGuess || view.canEnd).toBe(false)
  })
})
