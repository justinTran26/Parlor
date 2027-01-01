import { describe, expect, it } from 'vitest'
import { mulberry32, type Rng } from '../cards'
import type { GameAction } from '../actions'
import { chooseAction } from '../../server/bots'
import { applyBlank, blankChat, createBlank, IMPOSTER_ROUNDS, viewBlank, type BlankState, type BlankView } from './blank'
import { IMPOSTER_CATEGORIES } from './imposter-words'

// Stress test for Imposter ('blank'). Heavier run: SIM_GAMES=50000 npx vitest run src/shared/games/sim-blank.test.ts
const TOTAL = Number(process.env.SIM_GAMES) || 360
const COUNTS = [3, 4, 5, 6, 7, 8]
const CATEGORIES = IMPOSTER_CATEGORIES.map((category) => category.id)
const PER_COMBO = Math.max(1, Math.ceil(TOTAL / (COUNTS.length * CATEGORIES.length)))

const NAMES = ['Qa', 'Qb', 'Qc', 'Qd', 'Qe', 'Qf', 'Qg', 'Qh']
const seats = (n: number) => NAMES.slice(0, n).map((name) => ({ id: name.toLowerCase(), name }))
const engineRng = mulberry32(777)

const pick = <T,>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)]
const snap = (value: unknown) => JSON.stringify(value)
const speakerOf = (state: BlankState) => state.players[(state.start + state.turn) % state.players.length]
const norm = (word: string) => word.trim().toLowerCase()

/** Independent legality oracle, written from the rules (plus the engine's 2–16 letters clue format). */
function legal(state: BlankState, playerId: string, action: unknown): boolean {
  if (!action || typeof action !== 'object') return false
  const a = action as Record<string, unknown>
  const member = state.players.some((player) => player.id === playerId)
  if (!member) return false
  if (a.type === 'continue') return state.phase === 'over'
  if (a.type === 'hint') {
    if (state.phase !== 'clue' || speakerOf(state).id !== playerId || typeof a.word !== 'string') return false
    const word = norm(a.word)
    if (!/^[a-z]{2,16}$/.test(word)) return false
    if (playerId === state.blankId) return true
    return word !== state.word.replace(/\s+/g, '') && !state.word.split(/\s+/).includes(word)
  }
  if (a.type === 'pick') {
    if (state.phase !== 'vote') return false
    const me = state.players.find((player) => player.id === playerId)!
    if (me.vote) return false
    return typeof a.target === 'string' && a.target !== playerId && state.players.some((player) => player.id === a.target)
  }
  if (a.type === 'guess') return state.phase === 'guess' && playerId === state.blankId && typeof a.word === 'string'
  return false
}

function junkActions(state: BlankState, playerId: string, rng: Rng): unknown[] {
  const others = state.players.filter((player) => player.id !== playerId)
  const word = state.word
  return [
    { type: 'hint', word: '' },
    { type: 'hint', word: '   ' },
    { type: 'hint', word: 'two words' },
    { type: 'hint', word: 'a' },
    { type: 'hint', word: 'x'.repeat(5000) },
    { type: 'hint', word: 'café' },
    { type: 'hint', word: '🐱' },
    { type: 'hint', word: 'ｃａｔ' },
    { type: 'hint', word: 'abc123' },
    { type: 'hint', word: word },
    { type: 'hint', word: word.toUpperCase() },
    { type: 'hint', word: `  ${word}  ` },
    { type: 'hint', word: word.replace(/\s+/g, '') },
    { type: 'hint', word: word.split(' ')[0] },
    { type: 'hint', word: `${word}s` },
    { type: 'hint', word: 'plausible' },
    { type: 'hint' },
    { type: 'hint', word: 42 },
    { type: 'hint', word: null },
    { type: 'hint', word: ['cat'] },
    { type: 'pick', target: playerId },
    { type: 'pick', target: 'nobody' },
    { type: 'pick', target: '' },
    { type: 'pick' },
    { type: 'pick', target: 7 },
    { type: 'pick', target: pick(others, rng).id },
    { type: 'guess', word },
    { type: 'guess', word: 3 },
    { type: 'guess' },
    { type: 'continue' },
    { type: 'play', cards: [] },
    { type: 'nope' },
    {},
    null,
    undefined,
    'hint',
  ]
}

type Strategy = 'bot' | 'random' | 'adversary' | 'sleuth'

interface Tally {
  games: number
  steps: number
  illegalTried: number
  illegalRejected: number
  outcomes: Record<string, number>
  winners: Record<string, number>
  botProblems: string[]
}

function randomLegal(state: BlankState, view: BlankView, playerId: string, rng: Rng, strategy: Strategy): GameAction | null {
  if (view.canHint) {
    const category = IMPOSTER_CATEGORIES.find((item) => item.id === state.category)!
    for (let tries = 0; tries < 20; tries++) {
      const word = pick(category.words, rng)
      const variant = rng() < 0.2 ? `  ${word.toUpperCase()} ` : word
      const action = { type: 'hint' as const, word: variant }
      if (legal(state, playerId, action)) return action
    }
    return { type: 'hint', word: 'maybe' }
  }
  if (view.canVote) {
    const others = view.players.filter((player) => !player.you)
    // A sleuth knows (cheats) and votes the Imposter half the time, so catches happen often.
    if (strategy === 'sleuth' && rng() < 0.6) {
      const imp = others.find((player) => player.id === state.blankId)
      if (imp) return { type: 'pick', target: imp.id }
    }
    return { type: 'pick', target: pick(others, rng).id }
  }
  if (view.canGuess) {
    const r = rng()
    if (r < 0.3) return { type: 'guess', word: state.word }
    if (r < 0.4) return { type: 'guess', word: `  ${state.word.toUpperCase().replace(/ /g, '   ')} ` }
    if (r < 0.5) return { type: 'guess', word: '' }
    return { type: 'guess', word: pick(IMPOSTER_CATEGORIES.find((item) => item.id === state.category)!.words, rng) }
  }
  return null
}

function checkInvariants(state: BlankState, accused: Set<string>, rng: Rng) {
  const n = state.players.length
  expect(state.players.filter((player) => player.id === state.blankId)).toHaveLength(1)
  expect(new Set(state.players.map((player) => player.id)).size).toBe(n)
  expect(state.round).toBeGreaterThanOrEqual(1)
  expect(state.round).toBeLessThanOrEqual(IMPOSTER_ROUNDS)
  expect(state.start).toBeGreaterThanOrEqual(0)
  expect(state.start).toBeLessThan(n)
  if (state.phase === 'clue') {
    expect(state.turn).toBeGreaterThanOrEqual(0)
    expect(state.turn).toBeLessThan(n)
    for (let i = 0; i < n; i++) {
      const player = state.players[(state.start + i) % n]
      if (i < state.turn) expect(player.clue).not.toBeNull()
      else expect(player.clue).toBeNull()
    }
    expect(state.players.every((player) => player.vote === null)).toBe(true)
    expect(state.winner).toBeNull()
  }
  if (state.phase === 'vote') {
    expect(state.players.every((player) => player.clue !== null)).toBe(true)
    expect(state.players.some((player) => !player.vote)).toBe(true)
    for (const player of state.players) if (player.vote) expect(player.vote).not.toBe(player.id)
  }
  if (state.phase === 'guess') {
    expect(state.lastVote?.outcome).toBe('caught')
    expect(state.winner).toBeNull()
  }
  if (state.phase === 'over') expect(state.winner === 'table' || state.winner === 'blank').toBe(true)
  else expect(state.winner).toBeNull()

  const views = state.players.map((player) => viewBlank(state, player.id))
  expect(views.filter((view) => view.youAreBlank)).toHaveLength(1)
  expect(views.find((view) => view.youAreBlank)!.players.find((p) => p.you)!.id).toBe(state.blankId)
  for (const view of views) {
    expect(view.round).toBe(state.round)
    expect(view.round).toBeLessThanOrEqual(view.rounds)
    const me = view.players.find((player) => player.you)!
    const acting = [view.canHint, view.canVote, view.canGuess].filter(Boolean).length
    expect(acting).toBeLessThanOrEqual(1)
    if (view.phase === 'vote') {
      // Counts stay hidden until the vote closes; only who has voted shows.
      expect(view.players.every((player) => player.votes === null)).toBe(true)
      expect(view.players.filter((player) => player.voted)).toHaveLength(state.players.filter((p) => p.vote).length)
    }
    if (state.phase !== 'over') {
      expect(view.imposterName).toBeNull()
      expect(view.reason).toBe('')
    } else {
      expect(view.imposterName).toBe(state.players.find((p) => p.id === state.blankId)!.name)
      expect(view.word).toBe(state.word)
    }
    if (view.youAreBlank) {
      if (state.phase !== 'over') {
        expect(view.word).toBeNull()
        // The Imposter's view must not depend on the word at all.
        const words = IMPOSTER_CATEGORIES.find((item) => item.id === state.category)!.words.filter((word) => word !== state.word)
        const other = pick(words, rng)
        expect(snap(viewBlank({ ...state, word: other }, me.id))).toBe(snap(view))
        const pattern = new RegExp(`\\b${state.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
        const spoken = (text: string) => text.toLowerCase() === state.word.toLowerCase()
        const said = state.players.some((player) => spoken(player.clue ?? '') || (player.past ?? []).some(spoken))
          || state.log.some((line) => line.toLowerCase().includes(`says ${state.word.toLowerCase()}.`) || line.toLowerCase().includes(`says ${state.word.replace(/\s+/g, '')}.`))
        if (!said) expect(pattern.test(snap(view))).toBe(false)
      }
    } else {
      expect(view.word).toBe(state.word)
      // Before the Imposter is found, a non-Imposter's view must not depend on who it is.
      if (state.phase === 'clue' || state.phase === 'vote') {
        const swaps = state.players.filter((p) => p.id !== me.id && p.id !== state.blankId && !accused.has(p.id))
        for (const swap of swaps.slice(0, 2)) {
          expect(snap(viewBlank({ ...state, blankId: swap.id }, me.id))).toBe(snap(view))
        }
        expect(view.canGuess).toBe(false)
      }
    }
    // Chat stays closed until the round is over.
    expect(blankChat(state, me.id).public).toBe(state.phase === 'over')
  }
}

/** Checks a vote that just closed against the votes that were cast. */
function checkTally(before: BlankState, after: BlankState, voter: string, target: string) {
  const ballots: Record<string, string> = {}
  for (const player of before.players) if (player.vote) ballots[player.id] = player.vote
  ballots[voter] = target
  expect(after.lastVote?.ballots).toEqual(ballots)
  expect(after.lastVote?.round).toBe(before.round)
  expect(after.lastVote?.id).toBe((before.lastVote?.id ?? 0) + 1)
  const counts = new Map<string, number>()
  for (const id of Object.values(ballots)) counts.set(id, (counts.get(id) ?? 0) + 1)
  for (const player of after.players) expect(after.lastVotes?.[player.id]).toBe(counts.get(player.id) ?? 0)
  const best = Math.max(...counts.values())
  const leaders = [...counts].filter(([, count]) => count === best).map(([id]) => id)
  const clear = leaders.length === 1 ? leaders[0] : null
  if (clear === before.blankId) {
    expect(after.lastVote?.outcome).toBe('caught')
    expect(after.lastVote?.accusedId).toBe(before.blankId)
    expect(after.phase).toBe('guess')
    expect(after.round).toBe(before.round)
  } else if (before.round >= IMPOSTER_ROUNDS) {
    expect(after.lastVote?.outcome).toBe('escaped')
    expect(after.lastVote?.accusedId).toBe(clear)
    expect(after.phase).toBe('over')
    expect(after.winner).toBe('blank')
  } else {
    expect(after.lastVote?.outcome).toBe(clear ? 'missed' : 'tie')
    expect(after.lastVote?.accusedId).toBe(clear)
    expect(after.phase).toBe('clue')
    expect(after.round).toBe(before.round + 1)
    expect(after.start).toBe(0)
    expect(after.turn).toBe(0)
    expect(after.word).toBe(before.word)
    expect(after.blankId).toBe(before.blankId)
    expect(new Set(after.players.map((p) => p.id))).toEqual(new Set(before.players.map((p) => p.id)))
    expect(after.players.every((p) => p.clue === null && p.vote === null)).toBe(true)
  }
}

function simulate(n: number, categoryId: string, seed: number, stats: Tally) {
  const rng = mulberry32(seed)
  const strategies: Strategy[] = Array.from({ length: n }, () => pick(['bot', 'random', 'adversary', 'sleuth'] as const, rng))
  let state = createBlank(seats(n), mulberry32(seed ^ 0x9e3779b9), { category: categoryId })
  expect(state.category).toBe(categoryId)
  expect(state.start).toBe(0)
  expect(new Set(state.players.map((player) => player.id))).toEqual(new Set(seats(n).map((seat) => seat.id)))
  const word = state.word
  const blankId = state.blankId
  const accused = new Set<string>()
  stats.games++
  checkInvariants(state, accused, rng)

  const tryIllegal = (playerId: string, action: unknown) => {
    const before = snap(state)
    const expected = legal(state, playerId, action)
    if (expected) return
    stats.illegalTried++
    const result = applyBlank(state, playerId, action as GameAction, engineRng)
    expect(result.ok, `illegal accepted: ${playerId} ${snap(action)} in ${state.phase}`).toBe(false)
    if (!result.ok) stats.illegalRejected++
    expect(snap(state)).toBe(before)
  }

  for (let step = 0; step < 400; step++) {
    // Someone out of turn (or a stranger) pokes the table.
    if (rng() < 0.5) {
      const who = rng() < 0.1 ? 'stranger' : pick(state.players, rng).id
      tryIllegal(who, pick(junkActions(state, who, rng), rng))
    }
    if (state.phase === 'over') break
    const views = state.players.map((player) => ({ id: player.id, view: viewBlank(state, player.id) }))
    const actors = views.filter(({ view }) => view.canHint || view.canVote || view.canGuess)
    expect(actors.length, 'stuck: nobody can act').toBeGreaterThan(0)
    if (state.phase === 'clue' || state.phase === 'guess') expect(actors).toHaveLength(1)
    const { id, view } = pick(actors, rng)
    const strategy = strategies[state.players.findIndex((p) => p.id === id)]
    let action: GameAction | null
    if (strategy === 'bot') {
      action = chooseAction(view)
      if (!action) stats.botProblems.push(`bot returned null with a move to make (${view.phase})`)
      else if (!legal(state, id, action)) stats.botProblems.push(`bot chose illegal ${snap(action)} in ${view.phase}`)
      if (!action || !legal(state, id, action)) action = randomLegal(state, view, id, rng, 'random')
    } else {
      if (strategy === 'adversary') for (const junk of junkActions(state, id, rng).filter(() => rng() < 0.15)) tryIllegal(id, junk)
      action = randomLegal(state, view, id, rng, strategy)
    }
    expect(action).not.toBeNull()
    expect(legal(state, id, action), `oracle rejects chosen ${snap(action)}`).toBe(true)
    const before = state
    const frozen = snap(before)
    const result = applyBlank(before, id, action!, engineRng)
    expect(result.ok, `legal rejected: ${id} ${snap(action)} ${result.ok ? '' : result.error}`).toBe(true)
    if (!result.ok) break
    expect(snap(before)).toBe(frozen) // input never mutated
    state = result.state
    stats.steps++
    expect(state.word).toBe(word)
    expect(state.blankId).toBe(blankId)
    expect(state.start).toBe(0)
    if (action!.type === 'hint') {
      expect(state.players.find((p) => p.id === id)!.clue).toBe(norm(action!.word))
    }
    if (action!.type === 'pick' && before.phase === 'vote' && state.phase !== 'vote') {
      checkTally(before, state, id, action!.target)
      stats.outcomes[state.lastVote!.outcome] = (stats.outcomes[state.lastVote!.outcome] ?? 0) + 1
      if (state.lastVote!.accusedId && state.lastVote!.accusedId !== blankId) accused.add(state.lastVote!.accusedId)
    }
    if (action!.type === 'guess') {
      expect(state.phase).toBe('over')
      const right = action!.word.trim().toLowerCase().replace(/\s+/g, ' ') === word
      expect(state.winner).toBe(right ? 'blank' : 'table')
    }
    checkInvariants(state, accused, rng)
  }

  // The game must end: caught (then a guess), or after the last round.
  expect(state.phase).toBe('over')
  stats.winners[state.winner!] = (stats.winners[state.winner!] ?? 0) + 1
  const last = state.lastVote!
  expect(last).toBeTruthy()
  if (last.outcome === 'caught') expect(state.reason).toMatch(/named the word|The word was/)
  else {
    expect(last.outcome).toBe('escaped')
    expect(state.round).toBe(IMPOSTER_ROUNDS)
    expect(state.winner).toBe('blank')
  }
  // Everything after the end is refused, apart from dealing again.
  const late = pick(state.players, rng).id
  for (const junk of junkActions(state, late, rng)) tryIllegal(late, junk)
  // Dealing again keeps the category and shuffles a fresh speaking order.
  if (rng() < 0.3) {
    const again = applyBlank(state, pick(state.players, rng).id, { type: 'continue' }, mulberry32(seed + 1))
    expect(again.ok).toBe(true)
    if (again.ok) {
      expect(again.state.phase).toBe('clue')
      expect(again.state.round).toBe(1)
      expect(again.state.category).toBe(categoryId)
      expect(again.state.start).toBe(0)
      expect(new Set(again.state.players.map((p) => p.id))).toEqual(new Set(state.players.map((p) => p.id)))
      expect(again.state.lastVote ?? null).toBeNull()
      expect(again.state.players.every((p) => p.clue === null && p.vote === null)).toBe(true)
      checkInvariants(again.state, new Set(), rng)
    }
  }
}

describe('Imposter simulation', () => {
  it(`plays ${PER_COMBO * COUNTS.length * CATEGORIES.length} games across 3–8 players and every category`, () => {
    const stats: Tally = { games: 0, steps: 0, illegalTried: 0, illegalRejected: 0, outcomes: {}, winners: {}, botProblems: [] }
    for (const n of COUNTS) {
      for (const category of CATEGORIES) {
        for (let i = 0; i < PER_COMBO; i++) simulate(n, category, n * 100003 + CATEGORIES.indexOf(category) * 7919 + i * 31 + 1, stats)
      }
    }
    // eslint-disable-next-line no-console
    console.log('imposter sim', JSON.stringify({ ...stats, botProblems: stats.botProblems.length }))
    expect(stats.botProblems.slice(0, 5)).toEqual([])
    expect(stats.illegalRejected).toBe(stats.illegalTried)
    for (const outcome of ['caught', 'missed', 'tie', 'escaped']) expect(stats.outcomes[outcome] ?? 0).toBeGreaterThan(0)
    expect(stats.winners.table ?? 0).toBeGreaterThan(0)
    expect(stats.winners.blank ?? 0).toBeGreaterThan(0)
  }, 120_000)
})

// ---------------------------------------------------------------------------------------------
// Targeted cases

function sayAll(state: BlankState) {
  while (state.phase === 'clue') {
    const speaker = speakerOf(state)
    const word = speaker.id === state.blankId ? 'maybe' : state.word === 'plausible' ? 'other' : 'plausible'
    const next = applyBlank(state, speaker.id, { type: 'hint', word }, engineRng)
    if (!next.ok) throw new Error(next.error)
    state = next.state
  }
  return state
}

function voteAll(state: BlankState, targets: Record<string, string>) {
  for (const player of state.players) {
    const next = applyBlank(state, player.id, { type: 'pick', target: targets[player.id] }, engineRng)
    if (!next.ok) throw new Error(`${player.id}: ${next.error}`)
    state = next.state
  }
  return state
}

/** A game with a fixed Imposter, so targeted cases read plainly. */
function game(n: number, imposter = 0): BlankState {
  const people = seats(n)
  const state = createBlank(people, mulberry32(3), { category: 'animals' })
  return { ...state, blankId: people[imposter].id }
}

describe('Imposter targeted cases', () => {
  it('3 players, 1-1-1 tie: nobody is out and round 2 shuffles who speaks first', () => {
    let state = sayAll(game(3, 0))
    const before = state.players.map((player) => player.id)
    state = voteAll(state, { qa: 'qb', qb: 'qc', qc: 'qa' })
    expect(state.lastVote?.outcome).toBe('tie')
    expect(state.lastVote?.accusedId).toBeNull()
    expect(state.lastVotes).toEqual({ qa: 1, qb: 1, qc: 1 })
    expect(state.phase).toBe('clue')
    expect(state.round).toBe(2)
    expect(state.start).toBe(0)
    expect(new Set(state.players.map((player) => player.id))).toEqual(new Set(before))
    expect(['qa', 'qb', 'qc']).toContain(speakerOf(state).id)
  })

  it('the Imposter can vote, and their vote counts', () => {
    let state = sayAll(game(4, 0))
    // Imposter qa votes qb; qb votes qa; qc votes qb; qd votes qa → 2-2 tie between qa and qb.
    state = voteAll(state, { qa: 'qb', qb: 'qa', qc: 'qb', qd: 'qa' })
    expect(state.lastVote?.ballots.qa).toBe('qb')
    expect(state.lastVote?.outcome).toBe('tie')
    expect(state.phase).toBe('clue')
  })

  it('everyone votes the Imposter in round 1: caught, then one guess', () => {
    let state = sayAll(game(5, 2))
    state = voteAll(state, { qa: 'qc', qb: 'qc', qc: 'qa', qd: 'qc', qe: 'qc' })
    expect(state.lastVote?.outcome).toBe('caught')
    expect(state.phase).toBe('guess')
    expect(state.round).toBe(1)
    expect(blankChat(state, 'qa').public).toBe(false)
    expect(applyBlank(state, 'qa', { type: 'guess', word: state.word }, engineRng).ok).toBe(false)
    const wrong = applyBlank(state, 'qc', { type: 'guess', word: 'zzz' }, engineRng)
    expect(wrong.ok && wrong.state.winner).toBe('table')
    const right = applyBlank(state, 'qc', { type: 'guess', word: ` ${state.word.toUpperCase()} ` }, engineRng)
    expect(right.ok && right.state.winner).toBe('blank')
    if (right.ok) {
      expect(blankChat(right.state, 'qa').public).toBe(true)
      expect(viewBlank(right.state, 'qa').imposterName).toBe('Qc')
    }
  })

  it('a tie in round 3 lets the Imposter escape', () => {
    let state = game(4, 3)
    for (let round = 1; round <= 3; round++) {
      state = sayAll(state)
      state = voteAll(state, { qa: 'qb', qb: 'qa', qc: 'qd', qd: 'qc' })
    }
    expect(state.phase).toBe('over')
    expect(state.winner).toBe('blank')
    expect(state.lastVote?.outcome).toBe('escaped')
    expect(state.lastVote?.accusedId).toBeNull()
    expect(state.round).toBe(IMPOSTER_ROUNDS)
  })

  it('a clear vote on an innocent in round 3 also ends it for the Imposter', () => {
    let state = game(3, 0)
    for (let round = 1; round <= 3; round++) state = voteAll(sayAll(state), { qa: 'qb', qb: 'qc', qc: 'qb' })
    expect(state.lastVote?.outcome).toBe('escaped')
    expect(state.lastVote?.accusedId).toBe('qb')
    expect(state.winner).toBe('blank')
  })

  it('a clear catch in round 3 still gives the guess', () => {
    let state = game(3, 0)
    for (let round = 1; round <= 2; round++) state = voteAll(sayAll(state), { qa: 'qb', qb: 'qc', qc: 'qa' })
    state = voteAll(sayAll(state), { qa: 'qb', qb: 'qa', qc: 'qa' })
    expect(state.round).toBe(3)
    expect(state.lastVote?.outcome).toBe('caught')
    expect(state.phase).toBe('guess')
  })

  it('the Imposter tied with another player is not caught', () => {
    let state = sayAll(game(6, 0))
    state = voteAll(state, { qa: 'qb', qb: 'qa', qc: 'qa', qd: 'qb', qe: 'qa', qf: 'qb' })
    expect(state.lastVotes?.qa).toBe(3)
    expect(state.lastVotes?.qb).toBe(3)
    expect(state.lastVote?.outcome).toBe('tie')
    expect(state.phase).toBe('clue')
    // Still secret from everyone else.
    expect(viewBlank(state, 'qb').imposterName).toBeNull()
  })

  it('refuses double votes, self votes, unknown targets and votes during clues', () => {
    let state = game(4, 1)
    expect(applyBlank(state, 'qa', { type: 'pick', target: 'qb' }, engineRng).ok).toBe(false)
    state = sayAll(state)
    expect(applyBlank(state, 'qa', { type: 'pick', target: 'qa' }, engineRng).ok).toBe(false)
    expect(applyBlank(state, 'qa', { type: 'pick', target: 'zz' }, engineRng).ok).toBe(false)
    const once = applyBlank(state, 'qa', { type: 'pick', target: 'qb' }, engineRng)
    expect(once.ok).toBe(true)
    if (once.ok) expect(applyBlank(once.state, 'qa', { type: 'pick', target: 'qc' }, engineRng).ok).toBe(false)
  })

  it('chat is private while playing and public once over', () => {
    let state = game(3, 0)
    expect(blankChat(state, 'qa')).toMatchObject({ public: false })
    expect(blankChat(state, 'qa').note).toBeTruthy()
    state = sayAll(state)
    expect(blankChat(state, 'qb').public).toBe(false)
    for (let round = 1; round <= 3; round++) {
      if (round > 1) state = sayAll(state)
      state = voteAll(state, { qa: 'qb', qb: 'qc', qc: 'qa' })
    }
    expect(state.phase).toBe('over')
    for (const player of state.players) expect(blankChat(state, player.id).public).toBe(true)
  })

  // Regressions for engine fixes found by the simulation.
  it('refuses malformed payloads instead of throwing', () => {
    const state = game(3, 1)
    const speaker = speakerOf(state).id
    for (const action of [null, undefined, 'hint', {}, { type: 'hint' }, { type: 'hint', word: 5 }, { type: 'hint', word: null }]) {
      expect(() => applyBlank(state, speaker, action as unknown as GameAction, engineRng)).not.toThrow()
      expect(applyBlank(state, speaker, action as unknown as GameAction, engineRng).ok).toBe(false)
    }
    let caught = sayAll(state)
    caught = voteAll(caught, { qa: 'qb', qb: 'qa', qc: 'qb' })
    expect(caught.phase).toBe('guess')
    for (const action of [{ type: 'guess' }, { type: 'guess', word: 7 }]) {
      expect(() => applyBlank(caught, 'qb', action as unknown as GameAction, engineRng)).not.toThrow()
      expect(applyBlank(caught, 'qb', action as unknown as GameAction, engineRng).ok).toBe(false)
    }
  })

  it('only someone at the table can deal again', () => {
    let state = game(3, 0)
    for (let round = 1; round <= 3; round++) state = voteAll(sayAll(state), { qa: 'qb', qb: 'qc', qc: 'qa' })
    expect(state.phase).toBe('over')
    expect(applyBlank(state, 'stranger', { type: 'continue' }, engineRng).ok).toBe(false)
    expect(applyBlank(state, 'qa', { type: 'continue' }, engineRng).ok).toBe(true)
  })
})
