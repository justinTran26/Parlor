import { SONGS, type SongId } from './songs'
import { brush, hat, hz, kick, note, pan, room, tone } from './synth'

/** How tense the table is: nothing much, getting close, or down to the wire. */
export type Tension = 0 | 1 | 2

export interface Band {
  /** Writes the music up to this moment on the audio clock. */
  playUntil(time: number): void
  tension(level: Tension): void
  /** Drops the music for a moment so a reveal can be heard. */
  duck(): void
  stop(): void
}

const LEVEL = 0.6

/**
 * Plays one song until it is stopped. A song goes round in passes of its eight bars: the chords
 * first, then the tune twice, then a breather with the drums out. When the table gets tense a
 * second layer comes in over whatever is playing, on the beat, without interrupting it.
 */
export function startBand(ctx: BaseAudioContext, out: AudioNode, id: SongId, begin = ctx.currentTime + 0.1): Band {
  const song = SONGS[id]
  const beat = 60 / song.bpm
  const bus = ctx.createGain()
  bus.gain.setValueAtTime(0.0001, begin)
  bus.gain.exponentialRampToValueAtTime(LEVEL, begin + 1.6)
  bus.connect(out)
  const echo = room(ctx)
  const wet = ctx.createGain()
  wet.gain.value = 0.5
  echo.connect(wet).connect(bus)
  // The chords sit a little to the left, the tune a little to the right with more of the room.
  const place = (side: number, send: number) => {
    const at = ctx.createGain()
    at.gain.value = song.gain
    at.connect(pan(ctx, bus, side))
    const share = ctx.createGain()
    share.gain.value = send
    at.connect(share).connect(echo)
    return at
  }
  const chords = place(-0.22, 0.16)
  const lead = place(0.26, 0.34)
  const low = place(0, 0.03)
  const kit = place(0.08, 0.06)
  const edge = ctx.createGain()
  edge.gain.setValueAtTime(0.0001, begin)
  edge.connect(bus)

  let bar = 0
  let nextBar = begin
  let step = 0
  let nextStep = begin
  let level: Tension = 0

  const playBar = (at: number) => {
    const size = song.chords.length
    const spot = bar % size
    const pass = Math.floor(bar / size) % 4
    const chord = [...song.chords[spot]]
    // Now and then the bottom note moves up an octave, like a hand shifting on the keys.
    if (Math.random() < 0.3) chord.push(chord.shift()! + 12)
    // Once in a while a bar is left to the bass, so the comping breathes.
    const rest = bar > 0 && pass !== 3 && Math.random() < 0.08
    for (const [when, loud, length] of rest ? [] : song.comp) {
      const start = at + when * beat + Math.random() * 0.015
      chord.forEach((midi, index) => note(ctx, chords, song.voice, start + index * 0.008, midi, loud * (0.8 + Math.random() * 0.3), length * beat))
    }
    if (pass === 1 || pass === 2) {
      song.tune[spot].forEach(([when, midi, length], index) => {
        // The second time round a passing note drops out here and there; the first of a bar never does.
        if (pass === 2 && index > 0 && Math.random() < 0.2) return
        note(ctx, lead, song.lead, at + when * beat + Math.random() * 0.012, midi, song.sing * (when % 1 ? 0.85 : 1) * (0.9 + Math.random() * 0.2), length * beat)
      })
    } else if (Math.random() < song.lilt) {
      const midi = chord[Math.floor(Math.random() * chord.length)] + 12
      const when = Math.floor(Math.random() * song.meter * 2) / 2
      note(ctx, lead, song.lead, at + when * beat, midi, song.sing * 0.8, beat * 1.5)
    }
    const root = song.bass[spot]
    const nextRoot = song.bass[(bar + 1) % size]
    if (song.bassStyle === 'walk') {
      const third = song.chords[spot].some((midi) => (midi - root) % 12 === 3) ? 3 : 4
      const walk = [root, root + 7, root + third, nextRoot + (nextRoot > root ? -1 : 1)]
      walk.forEach((midi, index) => tone(ctx, low, at + index * beat, hz(midi), 0.07, beat * 0.9, 'triangle'))
    } else if (song.bassStyle === 'root') {
      tone(ctx, low, at, hz(root), 0.07, beat * (song.meter === 3 ? 0.9 : 1.8), 'triangle')
      if (song.meter === 4) tone(ctx, low, at + 2 * beat, hz(Math.random() < 0.5 ? root + 7 : root), 0.055, beat * 1.8, 'triangle')
    } else if (song.bassStyle === 'pulse') {
      for (let half = 0; half < song.meter * 2; half++) tone(ctx, low, at + (half * beat) / 2, hz(root), half % 2 ? 0.035 : 0.05, beat * 0.4, 'triangle')
    } else {
      tone(ctx, low, at, hz(root), 0.06, beat * song.meter, 'triangle')
    }
    for (let count = 0; count < song.meter && pass !== 3; count++) {
      const on = at + count * beat
      if (song.drums === 'brush') {
        brush(ctx, kit, on, count % 2 ? 0.02 : 0.012)
        brush(ctx, kit, on + beat * 0.62, 0.008)
      } else if (song.drums === 'shaker') {
        brush(ctx, kit, on, 0.01, 8000)
        brush(ctx, kit, on + beat / 2, 0.014, 8000)
      } else if (song.drums === 'tick') {
        brush(ctx, kit, on + beat / 2, 0.012, 9000)
      }
    }
    bar += 1
  }

  /** Half a beat of the tense layer: a tick and a low pulse, then a heartbeat and running sixteenths. */
  const playStep = (at: number) => {
    const root = song.bass[Math.floor(step / (song.meter * 2)) % song.bass.length] + 12
    const down = step % 2 === 0
    if (level > 0) {
      hat(ctx, edge, at, down ? 0.03 : 0.045)
      tone(ctx, edge, at, hz(root), down ? 0.05 : 0.035, beat * 0.3, 'triangle')
    }
    if (level === 2) {
      if (down) kick(ctx, edge, at, 0.24)
      hat(ctx, edge, at + beat / 4, 0.028)
      tone(ctx, edge, at, hz(root + (down ? 12 : 19)), 0.022, beat * 0.22, 'sawtooth')
    }
    step += 1
  }

  return {
    playUntil(time) {
      while (nextBar < time) {
        playBar(nextBar)
        nextBar += beat * song.meter
      }
      // The tense layer is written much closer to the moment, so it can come in at once.
      const near = Math.min(time, Math.max(ctx.currentTime + 0.4, time - 1.1))
      while (nextStep < near) {
        playStep(nextStep)
        nextStep += beat / 2
      }
    },
    tension(wanted) {
      if (wanted === level) return
      const now = ctx.currentTime
      edge.gain.cancelScheduledValues(now)
      edge.gain.setValueAtTime(Math.max(0.0001, edge.gain.value), now)
      edge.gain.exponentialRampToValueAtTime(wanted === 0 ? 0.0001 : wanted === 1 ? 0.5 : 0.85, now + (wanted > level ? 0.25 : 0.9))
      level = wanted
    },
    duck() {
      const now = ctx.currentTime
      bus.gain.cancelScheduledValues(now)
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now)
      bus.gain.exponentialRampToValueAtTime(0.2, now + 0.15)
      bus.gain.exponentialRampToValueAtTime(LEVEL, now + 1.8)
    },
    stop() {
      const now = ctx.currentTime
      bus.gain.cancelScheduledValues(now)
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now)
      bus.gain.exponentialRampToValueAtTime(0.0001, now + 0.6)
      if (typeof window !== 'undefined') window.setTimeout(() => bus.disconnect(), 800)
    },
  }
}
