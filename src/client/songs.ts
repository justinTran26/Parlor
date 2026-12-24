import type { Voice } from './synth'

type Bass = 'walk' | 'root' | 'pulse' | 'drone'
type Drums = 'brush' | 'shaker' | 'tick' | 'none'
/** A melody note: the beat it lands on, the note, and how many beats it lasts. */
export type TuneNote = [beat: number, midi: number, length: number]

export interface Song {
  bpm: number
  /** Beats in a bar: 4, or 3 for a waltz. */
  meter: number
  /** One chord per bar, as MIDI notes. */
  chords: number[][]
  bass: number[]
  voice: Voice
  /** Where the chords land in a bar: [beat, level, length in beats]. */
  comp: [number, number, number][]
  bassStyle: Bass
  drums: Drums
  /** Odds of a stray note in a bar, which keeps a loop from sounding like one. */
  lilt: number
  /** The tune, bar by bar, and what plays it. */
  tune: TuneNote[][]
  lead: Voice
  /** How loud the tune is. */
  sing: number
  /** Evens the songs out, so changing game never jumps in volume. Measured, not guessed. */
  gain: number
}

export type SongId = 'lobby' | 'president' | 'signal' | 'poker' | 'blank' | 'ultimate' | 'solitaire' | 'trivia'

/** Written as chord charts with a melody, and played bar by bar, so no two passes are quite the same. */
export const SONGS: Record<SongId, Song> = {
  // The lobby: a soft lounge ii-V-I on electric piano with brushes.
  lobby: {
    bpm: 76, meter: 4, voice: 'keys', bassStyle: 'walk', drums: 'brush', lilt: 0.3, lead: 'mallet', sing: 0.032, gain: 0.8,
    chords: [[50, 57, 60, 64, 65], [43, 53, 57, 59, 64], [48, 55, 59, 62, 64], [45, 55, 58, 61, 64], [50, 57, 60, 64, 65], [43, 53, 57, 59, 64], [52, 55, 59, 62, 67], [45, 55, 57, 61, 64]],
    bass: [38, 31, 36, 33, 38, 31, 40, 33],
    comp: [[0, 0.05, 1.6], [1.62, 0.035, 1.6]],
    tune: [
      [[0, 69, 1], [1, 72, 0.6], [1.62, 76, 1.4], [3, 74, 1]],
      [[0, 71, 1.6], [1.62, 69, 0.4], [2, 67, 2]],
      [[0, 64, 1], [1, 67, 0.6], [1.62, 71, 1], [2.62, 74, 1.3]],
      [[0, 73, 1.6], [1.62, 70, 0.4], [2, 69, 2]],
      [[0, 77, 1], [1, 76, 0.6], [1.62, 72, 1.4], [3, 69, 1]],
      [[0, 71, 1], [1, 74, 1], [2, 77, 1.6], [3.62, 76, 0.4]],
      [[0, 74, 1.6], [1.62, 71, 0.4], [2, 67, 1], [3, 71, 1]],
      [[0, 73, 2], [2, 76, 2]],
    ],
  },
  // President: a little minuet in D minor, plucked like a harpsichord, in three.
  president: {
    bpm: 112, meter: 3, voice: 'pluck', bassStyle: 'root', drums: 'none', lilt: 0.35, lead: 'pluck', sing: 0.05, gain: 2,
    chords: [[62, 65, 69], [60, 64, 67], [58, 62, 65], [57, 61, 64], [62, 65, 69], [55, 58, 62], [57, 61, 64, 67], [62, 65, 69]],
    bass: [38, 36, 34, 33, 38, 31, 33, 38],
    comp: [[1, 0.04, 0.8], [2, 0.035, 0.8]],
    tune: [
      [[0, 74, 1], [1, 77, 1], [2, 76, 0.5], [2.5, 74, 0.5]],
      [[0, 76, 1], [1, 72, 1], [2, 67, 1]],
      [[0, 74, 1], [1, 70, 0.5], [1.5, 72, 0.5], [2, 74, 1]],
      [[0, 73, 1], [1, 69, 1], [2, 64, 1]],
      [[0, 65, 0.5], [0.5, 67, 0.5], [1, 69, 1], [2, 74, 1]],
      [[0, 70, 1], [1, 74, 1], [2, 79, 1]],
      [[0, 76, 1], [1, 73, 1], [2, 67, 1]],
      [[0, 74, 2.5]],
    ],
  },
  // Codeword: a thinking-music ostinato in A minor, ticking along.
  signal: {
    bpm: 96, meter: 4, voice: 'pluck', bassStyle: 'pulse', drums: 'tick', lilt: 0.2, lead: 'mallet', sing: 0.034, gain: 2,
    chords: [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59], [57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59, 62]],
    bass: [33, 29, 26, 28, 33, 29, 31, 28],
    comp: [[0, 0.03, 0.4], [1.5, 0.025, 0.4], [3, 0.028, 0.4]],
    tune: [
      [[0, 76, 1], [1.5, 72, 1], [3, 69, 1]],
      [[0, 77, 1], [1.5, 72, 1], [3, 69, 1]],
      [[0, 74, 1], [1.5, 69, 1], [3, 65, 1]],
      [[0, 71, 1], [1.5, 68, 1], [3, 64, 1]],
      [[0, 72, 1], [1.5, 76, 1], [3, 81, 1]],
      [[0, 81, 1], [1.5, 77, 1], [3, 72, 1]],
      [[0, 79, 1], [1.5, 74, 1], [3, 71, 1]],
      [[0, 80, 1], [1.5, 76, 1], [2.5, 74, 0.5], [3, 71, 1]],
    ],
  },
  // Poker: a slow smoky blues in E, swung, with a walking bass.
  poker: {
    bpm: 66, meter: 4, voice: 'keys', bassStyle: 'walk', drums: 'brush', lilt: 0.3, lead: 'keys', sing: 0.045, gain: 0.85,
    chords: [[52, 56, 59, 62], [57, 61, 64, 67], [52, 56, 59, 62], [52, 56, 59, 62], [57, 61, 64, 67], [57, 61, 64, 67], [52, 56, 59, 62], [59, 63, 66, 69]],
    bass: [40, 45, 40, 40, 45, 45, 40, 35],
    comp: [[0, 0.045, 1.2], [2.62, 0.035, 1.2]],
    tune: [
      [[0, 71, 0.6], [0.62, 74, 0.4], [1, 76, 1.6], [3.62, 74, 0.4]],
      [[0, 76, 1], [1, 73, 0.6], [1.62, 69, 2]],
      [[1, 67, 0.6], [1.62, 68, 0.4], [2, 71, 2]],
      [[2.62, 64, 0.4], [3, 67, 0.6], [3.62, 68, 0.4]],
      [[0, 69, 1], [1, 72, 0.6], [1.62, 73, 1.6], [3.62, 76, 0.4]],
      [[0, 79, 1.6], [1.62, 76, 1.2], [3, 73, 1]],
      [[0, 71, 1], [1, 74, 0.6], [1.62, 71, 1.2], [3, 68, 1]],
      [[0, 66, 1], [1, 69, 0.6], [1.62, 75, 1.2], [3, 71, 1]],
    ],
  },
  // Imposter: something isn't right. Slow pads in E minor over a held low note.
  blank: {
    bpm: 72, meter: 4, voice: 'pad', bassStyle: 'drone', drums: 'none', lilt: 0.35, lead: 'mallet', sing: 0.026, gain: 0.55,
    chords: [[52, 59, 62, 66], [48, 55, 59, 64], [45, 52, 55, 60], [47, 54, 57, 63], [52, 59, 62, 66], [48, 55, 59, 64], [50, 57, 60, 64], [47, 51, 54, 57]],
    bass: [28, 24, 21, 23, 28, 24, 26, 23],
    comp: [[0, 0.03, 4.4]],
    tune: [
      [[1, 78, 2.5]],
      [[1, 76, 2.5]],
      [[1, 72, 1.5], [3, 71, 1]],
      [[0.5, 75, 2.5]],
      [[1, 79, 1], [2, 78, 2]],
      [[1, 76, 2.5]],
      [[1, 72, 1], [2, 74, 2]],
      [[0, 75, 1], [1, 71, 2.5]],
    ],
  },
  // Ultimate: bright and bouncy on a mallet, in C.
  ultimate: {
    bpm: 116, meter: 4, voice: 'mallet', bassStyle: 'root', drums: 'shaker', lilt: 0.3, lead: 'mallet', sing: 0.036, gain: 1.5,
    chords: [[60, 64, 67], [59, 62, 67], [57, 60, 64], [53, 57, 60, 65], [60, 64, 67], [55, 59, 62], [57, 60, 64], [55, 59, 62, 65]],
    bass: [36, 35, 33, 29, 36, 31, 33, 31],
    comp: [[0, 0.035, 0.5], [1.5, 0.03, 0.5], [2.5, 0.03, 0.5]],
    tune: [
      [[0, 79, 0.5], [0.5, 76, 0.5], [1, 72, 0.5], [1.5, 76, 1], [3, 79, 0.5]],
      [[0, 79, 0.5], [0.5, 74, 0.5], [1, 71, 1], [2.5, 74, 0.5], [3, 79, 0.5]],
      [[0, 81, 0.5], [0.5, 76, 0.5], [1, 72, 1], [2.5, 76, 1]],
      [[0, 77, 0.5], [0.5, 72, 0.5], [1, 69, 1], [2.5, 72, 0.5], [3, 77, 0.5]],
      [[0, 76, 0.5], [0.5, 79, 0.5], [1, 84, 1.5], [3, 79, 0.5]],
      [[0, 83, 0.5], [0.5, 79, 0.5], [1, 74, 1.5], [3, 79, 0.5]],
      [[0, 84, 0.5], [0.5, 81, 0.5], [1, 76, 1], [2.5, 72, 1]],
      [[0, 74, 0.5], [0.5, 77, 0.5], [1, 79, 1], [2.5, 83, 1]],
    ],
  },
  // Trivia: a quiz-show clock in G minor, ticking under a plucked figure.
  trivia: {
    bpm: 104, meter: 4, voice: 'pluck', bassStyle: 'pulse', drums: 'tick', lilt: 0.2, lead: 'mallet', sing: 0.034, gain: 2,
    chords: [[55, 58, 62], [51, 55, 58], [48, 51, 55], [50, 54, 57], [55, 58, 62], [53, 57, 60], [51, 55, 58], [50, 54, 57, 60]],
    bass: [31, 27, 36, 26, 31, 29, 27, 26],
    comp: [[0, 0.03, 0.4], [1.5, 0.025, 0.4], [2.5, 0.025, 0.4]],
    tune: [
      [[0, 74, 0.5], [1, 70, 0.5], [1.5, 67, 0.5], [2.5, 70, 0.5], [3, 74, 1]],
      [[0, 75, 0.5], [1, 70, 0.5], [1.5, 67, 1], [3, 70, 1]],
      [[0, 72, 0.5], [1, 67, 0.5], [1.5, 63, 0.5], [2.5, 67, 0.5], [3, 72, 1]],
      [[0, 74, 0.5], [1, 69, 0.5], [1.5, 66, 1], [3, 69, 1]],
      [[0, 79, 0.5], [1, 74, 0.5], [1.5, 70, 0.5], [2.5, 74, 0.5], [3, 79, 1]],
      [[0, 77, 0.5], [1, 72, 0.5], [1.5, 69, 1], [3, 72, 1]],
      [[0, 75, 0.5], [1, 70, 0.5], [1.5, 67, 0.5], [2.5, 70, 0.5], [3, 75, 1]],
      [[0, 74, 1], [1, 78, 1], [2, 81, 1], [3, 78, 1]],
    ],
  },
  // Solitaire: quiet company for one. Long chords, nothing in a hurry.
  solitaire: {
    bpm: 60, meter: 4, voice: 'keys', bassStyle: 'root', drums: 'none', lilt: 0.25, lead: 'keys', sing: 0.035, gain: 1,
    chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59], [53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [55, 59, 62, 65]],
    bass: [41, 40, 38, 36, 41, 40, 38, 31],
    comp: [[0, 0.04, 4]],
    tune: [
      [[0, 72, 2], [2, 76, 2]],
      [[0, 74, 3]],
      [[0, 72, 2], [2, 69, 2]],
      [[0, 67, 3]],
      [[0, 69, 1], [1, 72, 1], [2, 76, 2]],
      [[0, 79, 2], [2, 74, 2]],
      [[0, 77, 2], [2, 74, 2]],
      [[0, 71, 2], [2, 74, 2]],
    ],
  },
}
