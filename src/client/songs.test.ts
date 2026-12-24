import { describe, expect, it } from 'vitest'
import { SONGS } from './songs'

const LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

describe('the songs', () => {
  for (const [id, song] of Object.entries(SONGS)) {
    it(`${id} has a tune for every chord, inside its bars`, () => {
      expect(song.bass).toHaveLength(song.chords.length)
      expect(song.tune).toHaveLength(song.chords.length)
      for (const [index, bar] of song.tune.entries()) {
        let free = 0
        for (const [beat, midi, length] of bar) {
          expect(beat, `bar ${index + 1}`).toBeGreaterThanOrEqual(free - 0.05)
          free = beat + length
          expect(midi).toBeGreaterThan(60)
          expect(midi).toBeLessThan(88)
        }
        expect(free, `bar ${index + 1}`).toBeLessThanOrEqual(song.meter + 0.05)
      }
    })

    it(`${id} starts every bar of the tune on a note of its chord`, () => {
      for (const [index, bar] of song.tune.entries()) {
        const first = bar[0]
        // A pickup into the next bar may be anything.
        if (first[0] >= 1) continue
        const chord = song.chords[index].map((midi) => LETTERS[midi % 12])
        chord.push(LETTERS[song.bass[index] % 12])
        expect(chord, `bar ${index + 1}`).toContain(LETTERS[first[1] % 12])
      }
    })
  }
})
