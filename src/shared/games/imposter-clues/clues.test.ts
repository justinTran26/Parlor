import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../../cards'
import { applyBlank, createBlank } from '../blank'
import { IMPOSTER_CATEGORIES } from '../imposter-words'
import { cluesFor } from '.'

describe('imposter clue lists', () => {
  it('has clues for every word, and the game accepts every one of them', () => {
    for (const category of IMPOSTER_CATEGORIES) {
      for (const word of category.words) {
        const clues = cluesFor(category.id, word)
        expect(clues.length, `${category.id}: ${word}`).toBeGreaterThanOrEqual(5)
        // Ask the engine itself: a player who knows the word says each clue.
        const state = createBlank([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], mulberry32(1), { category: category.id, start: 0 })
        state.word = word
        const speaker = state.players.find((player) => applyBlank(state, player.id, { type: 'hint', word: 'zzq' }, mulberry32(2)).ok)!
        // Whoever speaks first knows the word for this check.
        if (speaker.id === state.blankId) state.blankId = state.players.find((player) => player.id !== speaker.id)!.id
        for (const clue of clues) expect(applyBlank(state, speaker.id, { type: 'hint', word: clue }, mulberry32(2)).ok, `${word}: ${clue}`).toBe(true)
      }
    }
  })
})
