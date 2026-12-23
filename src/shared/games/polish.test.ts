import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../cards'
import { applyMessage, createRoom, shareTable } from '../../server/room'
import { chooseAction } from '../../server/bots'
import { applyBlank, createBlank, IMPOSTER_ROUNDS, viewBlank, type BlankState } from './blank'
import { applyPoker, createPoker, viewPoker } from './poker'
import { applySignal, createSignal, viewSignal } from './signal'
import { applyUltimate, createUltimate } from './ultimate'

const rng = mulberry32(11)
const seats = (names: string[]) => names.map((name) => ({ id: name.toLowerCase(), name }))

function speaker(state: BlankState) {
  return state.players[(state.start + state.turn) % state.players.length]
}

/** Plays one Imposter round where everyone votes for the same innocent player. */
function missRound(state: BlankState) {
  while (state.phase === 'clue') {
    const next = applyBlank(state, speaker(state).id, { type: 'hint', word: 'maybe' }, rng)
    if (!next.ok) throw new Error(next.error)
    state = next.state
  }
  const innocents = state.players.filter((player) => player.id !== state.blankId)
  for (const player of state.players) {
    const target = player.id === innocents[0].id ? innocents[1].id : innocents[0].id
    const next = applyBlank(state, player.id, { type: 'pick', target }, rng)
    if (!next.ok) throw new Error(next.error)
    state = next.state
  }
  return state
}

describe('imposter', () => {
  it('lets the Imposter win when still in after the last round', () => {
    let state = createBlank(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(2))
    for (let round = 1; round < IMPOSTER_ROUNDS; round++) {
      state = missRound(state)
      expect(state.phase).toBe('clue')
      expect(viewBlank(state, 'ava').players.reduce((sum, player) => sum + (player.votes ?? 0), 0)).toBe(4)
    }
    state = missRound(state)
    expect(state.phase).toBe('over')
    expect(state.winner).toBe('blank')
    expect(state.reason).toMatch(/got away/)
  })

  it('records what each vote decided and who voted for whom', () => {
    let state = createBlank(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(2))
    state = missRound(state)
    const vote = viewBlank(state, 'ava').lastVote
    expect(vote?.outcome).toBe('missed')
    expect(Object.keys(vote?.ballots ?? {})).toHaveLength(4)
    expect(vote?.accusedId).not.toBe(state.blankId)
    expect(vote?.round).toBe(1)
  })

  it('refuses one half of a two-word answer as a hint', () => {
    const state: BlankState = { ...createBlank(seats(['Ava', 'Ben', 'Cho']), mulberry32(5)), word: 'hot dog' }
    const talker = speaker(state)
    if (talker.id === state.blankId) return
    expect(applyBlank(state, talker.id, { type: 'hint', word: 'hot' }, rng).ok).toBe(false)
    expect(applyBlank(state, talker.id, { type: 'hint', word: 'mustard' }, rng).ok).toBe(true)
  })
})

describe('codeword', () => {
  const people = [
    { id: 'ava', name: 'Ava', team: 'a' as const, lead: true },
    { id: 'ben', name: 'Ben', team: 'a' as const, lead: false },
    { id: 'cho', name: 'Cho', team: 'b' as const, lead: true },
    { id: 'dee', name: 'Dee', team: 'b' as const, lead: false },
  ]

  it('keeps every clue and what it turned over', () => {
    let state = createSignal(people, mulberry32(3))
    const lead = state.leads[state.turn]
    const guesser = state.teams[state.turn].find((id) => id !== lead)!
    const clash = state.tiles[0].text.split(' ')[0]
    expect(applySignal(state, lead, { type: 'clue', word: `${clash}s`, count: 1 }, rng).ok).toBe(false)
    const said = applySignal(state, lead, { type: 'clue', word: 'zebra', count: 1 }, rng)
    if (!said.ok) throw new Error(said.error)
    state = said.state
    const tile = state.tiles.find((item) => !item.revealed)!
    const guessed = applySignal(state, guesser, { type: 'guess', word: tile.id }, rng)
    if (!guessed.ok) throw new Error(guessed.error)
    const history = viewSignal(guessed.state, 'ava').history
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({ word: 'zebra', count: 1, picks: [{ text: tile.text, owner: tile.owner }] })
  })

  it('has bot leads give a clue the rules accept', () => {
    for (let seed = 1; seed < 40; seed++) {
      const state = createSignal(people, mulberry32(seed))
      const lead = state.leads[state.turn]
      const action = chooseAction(viewSignal(state, lead))
      expect(action?.type).toBe('clue')
      const step = applySignal(state, lead, action!, rng)
      expect(step.ok, step.ok ? '' : step.error).toBe(true)
    }
  })

  it('moves the lead with a player who switches teams', () => {
    const created = createRoom('signal', 'Ava')
    if ('error' in created) throw new Error(created.error)
    const room = created.room
    for (let index = 0; index < 3; index++) applyMessage(room, created.seat.id, { type: 'bot' })
    const ava = room.seats[0]
    expect(ava.lead).toBe(true)
    expect(applyMessage(room, ava.id, { type: 'team', team: 'b' })).toBeNull()
    expect(ava.lead).toBe(false)
    expect(room.seats.filter((seat) => seat.team === 'a' && seat.lead)).toHaveLength(1)
    expect(room.seats.filter((seat) => seat.team === 'b' && seat.lead)).toHaveLength(1)
  })

  it('lets a person guess while a bot gives the clues', async () => {
    const opened = await shareTable('signal', 'Ava', 4, true, undefined, 'guess')
    if ('error' in opened) throw new Error(opened.error)
    expect(opened.seat.lead).toBe(false)
    expect(opened.room.seats.filter((seat) => seat.team === opened.seat.team && seat.lead)).toHaveLength(1)
  })
})

describe('poker', () => {
  it('refuses a raise below the current bet that is not all in', () => {
    const state = createPoker(seats(['Ava', 'Ben', 'Cho']), mulberry32(8))
    const actor = state.players[state.toAct!]
    expect(applyPoker(state, actor.id, { type: 'raise', to: 5 }, rng).ok).toBe(false)
  })

  it('labels the last move on the seat', () => {
    const state = createPoker(seats(['Ava', 'Ben', 'Cho']), mulberry32(8))
    const actor = state.players[state.toAct!]
    const step = applyPoker(state, actor.id, { type: 'call' }, rng)
    if (!step.ok) throw new Error(step.error)
    expect(viewPoker(step.state, 'ava').seats.find((seat) => seat.id === actor.id)?.said).toMatch(/^calls/)
  })
})

describe('ultimate', () => {
  it('swaps X and O on a rematch', () => {
    const state = { ...createUltimate(seats(['Ava', 'Ben']), rng), phase: 'over' as const }
    const next = applyUltimate(state, 'ava', { type: 'continue' }, rng)
    if (!next.ok) throw new Error(next.error)
    expect(next.state.players.map((player) => player.id)).toEqual(['ben', 'ava'])
  })
})
