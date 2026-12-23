import { describe, expect, it } from 'vitest'
import type { GameAction } from '../shared/actions'
import { mulberry32 } from '../shared/cards'
import { applyBlank, createBlank, viewBlank, type BlankState } from '../shared/games/blank'
import { cluesFor } from '../shared/games/imposter-clues'
import { applySignal, createSignal, viewSignal, type SignalState } from '../shared/games/signal'
import { chooseAction } from './bots'

const seats = (names: string[]) => names.map((name) => ({ id: name.toLowerCase(), name }))

describe('Codeword bots', () => {
  it('never give the same clue twice on one board', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = mulberry32(seed)
      let state: SignalState = createSignal(
        ['Ava', 'Ben', 'Cho', 'Dev'].map((name, index) => ({ id: name.toLowerCase(), name, team: index % 2 ? 'b' : 'a' })),
        rng,
      )
      for (let step = 0; step < 300 && state.phase !== 'over'; step++) {
        const ids = [...state.teams.a, ...state.teams.b]
        const actor = ids.find((id) => {
          const view = viewSignal(state, id)
          return view.canClue || view.canGuess
        })!
        const action = chooseAction(viewSignal(state, actor)) as GameAction
        const next = applySignal(state, actor, action, rng)
        expect(next.ok, next.ok ? '' : next.error).toBe(true)
        if (next.ok) state = next.state
      }
      const words = state.history.map((clue) => clue.word)
      expect(new Set(words).size, words.join(' ')).toBe(words.length)
    }
  })

  it('moves on from a clue once it has been given', () => {
    const state = createSignal(seats(['Ava', 'Ben', 'Cho', 'Dev']).map((seat, index) => ({ ...seat, team: index % 2 ? 'b' : 'a' })), mulberry32(3))
    // Red has one word left, Lion, and has already been told "animal" for it.
    state.tiles = state.tiles.map((tile, index) => ({ ...tile, text: index === 0 ? 'Lion' : `Zz${index}`, owner: index === 0 ? 'a' : index === 1 ? 'snare' : 'neutral', revealed: false }))
    state.turn = 'a'
    state.history = [{ team: 'a', word: 'animal', count: 1, picks: [] }]
    const fresh = { ...viewSignal(state, state.leads.a), history: [] }
    const first = chooseAction(fresh)
    expect(first).toEqual({ type: 'clue', word: 'animal', count: 1 })
    const again = chooseAction(viewSignal(state, state.leads.a))
    expect(again?.type).toBe('clue')
    expect(again && 'word' in again ? again.word : '').not.toBe('animal')
  })
})

describe('Imposter bots', () => {
  /** Plays every round to the end with bots giving the words, and the vote never catching anyone. */
  function play(names: string[], seed: number) {
    const rng = mulberry32(seed)
    let state: BlankState = createBlank(seats(names), rng, { category: 'food' })
    const innocent = state.players.filter((player) => player.id !== state.blankId)
    for (let guard = 0; guard < 200 && state.phase !== 'over'; guard++) {
      if (state.phase === 'clue') {
        const speaker = state.players[(state.start + state.turn) % state.players.length]
        const action = chooseAction(viewBlank(state, speaker.id)) as GameAction
        const next = applyBlank(state, speaker.id, action, rng)
        expect(next.ok, next.ok ? '' : next.error).toBe(true)
        if (next.ok) state = next.state
      } else if (state.phase === 'vote') {
        for (const player of state.players) {
          const target = player.id === innocent[0].id ? innocent[1].id : innocent[0].id
          const next = applyBlank(state, player.id, { type: 'pick', target }, rng)
          if (next.ok) state = next.state
        }
      }
    }
    return state
  }

  it('never say their own word again in a later round', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const state = play(['Ava', 'Ben', 'Cho'], seed)
      expect(state.round).toBe(3)
      for (const player of state.players) {
        const words = [...(player.past ?? []), player.clue!]
        expect(words).toHaveLength(3)
        expect(new Set(words).size, `${player.name}: ${words.join(' ')}`).toBe(3)
      }
    }
  })

  it('never echo a word already said this round, even at a full table', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const state = play(['Ava', 'Ben', 'Cho', 'Dev', 'Eli', 'Fay', 'Gus', 'Hal'], seed)
      const rounds = [0, 1, 2].map((round) => state.players.map((player) => (round < 2 ? player.past?.[round] : player.clue)))
      for (const words of rounds) expect(new Set(words).size, words.join(' ')).toBe(words.length)
      for (const player of state.players) {
        const own = [...(player.past ?? []), player.clue]
        expect(new Set(own).size).toBe(own.length)
      }
    }
  })

  it('keep to the word while it still has fresh clues', () => {
    const state = play(['Ava', 'Ben', 'Cho'], 7)
    const fits = new Set(cluesFor(state.category, state.word))
    // Two players who know the word, three rounds: six words, and the list has six.
    const said = state.players.filter((player) => player.id !== state.blankId).flatMap((player) => [...(player.past ?? []), player.clue!])
    expect(said.every((word) => fits.has(word)), said.join(' ')).toBe(true)
  })
})
