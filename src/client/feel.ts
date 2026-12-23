import { useSyncExternalStore } from 'react'

/**
 * Sound, music, and haptics. On by default, starting with the first tap; one master switch
 * covers all three and stays visible in the header. The choice is remembered on this device.
 * Sounds are synthesized with Web Audio, so there are no audio files to license or load. The
 * music is written the same way: a song for the lobby and one for each game.
 */
export type Cue = 'tap' | 'open' | 'shuffle' | 'deal' | 'snap' | 'chip' | 'flip' | 'pop' | 'turn' | 'win' | 'lose' | 'right' | 'streak' | 'wrong' | 'tick' | 'error'

interface Settings {
  sound: boolean
  music: boolean
}

const KEY = 'parlor-feel'
const listeners = new Set<() => void>()
let settings: Settings = read()

function read(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    // On unless the player turned it off. Browsers still wait for a first tap to play anything.
    return { sound: saved.sound !== false, music: saved.music !== false }
  } catch {
    return { sound: true, music: true }
  }
}

function save(next: Settings) {
  settings = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
  for (const listener of listeners) listener()
}

export function useFeel(): Settings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => settings,
  )
}

/** Must run inside a tap or click: browsers only start audio from a gesture. */
export function setSound(on: boolean) {
  if (on) wake()
  save({ ...settings, sound: on })
  if (!on) stopMusic()
  else {
    // A quick pop confirms sound is on.
    cue('pop')
    if (settings.music) startMusic()
  }
}

export function setMusic(on: boolean) {
  if (on) wake()
  save({ ...settings, music: on })
  if (on && settings.sound) startMusic()
  else stopMusic()
}

let context: AudioContext | null = null
let master: GainNode | null = null

function wake() {
  // iPhones mute web audio with the ring/silent switch unless the page asks for playback.
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (session && session.type !== 'playback') session.type = 'playback'
  if (!context) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    context = new Ctor()
    master = context.createGain()
    master.gain.value = 0.9
    master.connect(context.destination)
  }
  if (context.state === 'suspended') void context.resume()
}

function noise(ctx: AudioContext, seconds: number) {
  const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const source = ctx.createBufferSource()
  source.buffer = buffer
  return source
}

function envelope(ctx: AudioContext, at: number, peak: number, attack: number, decay: number) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
  return gain
}

function snap(ctx: AudioContext, out: AudioNode, at: number, level = 0.35) {
  const source = noise(ctx, 0.08)
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 2400 + Math.random() * 900
  filter.Q.value = 1.4
  const gain = envelope(ctx, at, level, 0.003, 0.06)
  source.connect(filter).connect(gain).connect(out)
  source.start(at)
  source.stop(at + 0.1)
}

function tone(ctx: AudioContext, out: AudioNode, at: number, freq: number, level: number, decay: number, type: OscillatorType = 'sine', glideTo?: number) {
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, at + decay)
  const gain = envelope(ctx, at, level, 0.005, decay)
  osc.connect(gain).connect(out)
  osc.start(at)
  osc.stop(at + decay + 0.05)
}

const HAPTIC: Partial<Record<Cue, number | number[]>> = { tap: 4, deal: 8, snap: 8, chip: 6, pop: 8, turn: [10, 40, 10], right: [12, 50, 22], streak: [12, 40, 12, 40, 30], wrong: 45, win: [15, 60, 15, 60, 40], error: [30, 30, 30] }

/** Plays a short, quiet sound and a light vibration. Silent unless the player turned sound on. */
export function cue(name: Cue) {
  // Nothing plays from a tab you've left.
  if (!settings.sound || (typeof document !== 'undefined' && document.hidden)) return
  const pattern = HAPTIC[name]
  // Phones only allow a buzz after the player has touched the page.
  const touched = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true
  if (pattern && touched && 'vibrate' in navigator && !matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate(pattern)
  wake()
  const ctx = context
  const out = master
  if (!ctx || !out) return
  // The context can still be waking up; play as soon as it is.
  if (ctx.state !== 'running') {
    void ctx.resume().then(() => play(ctx, out, name))
    return
  }
  play(ctx, out, name)
}

function play(ctx: AudioContext, out: AudioNode, name: Cue) {
  const now = ctx.currentTime + 0.01
  // A soft knock for ordinary taps, and a paper slide for a sheet opening.
  if (name === 'tap') snap(ctx, out, now, 0.12)
  if (name === 'open') {
    const source = noise(ctx, 0.22)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(900, now)
    filter.frequency.exponentialRampToValueAtTime(2600, now + 0.2)
    source.connect(filter).connect(envelope(ctx, now, 0.14, 0.04, 0.17)).connect(out)
    source.start(now)
    source.stop(now + 0.23)
  }
  if (name === 'snap' || name === 'deal') snap(ctx, out, now)
  if (name === 'shuffle') for (let i = 0; i < 7; i++) snap(ctx, out, now + i * 0.045, 0.18)
  if (name === 'chip') {
    tone(ctx, out, now, 2350, 0.12, 0.09, 'triangle')
    tone(ctx, out, now + 0.035, 3100, 0.08, 0.07, 'triangle')
  }
  if (name === 'flip') {
    const source = noise(ctx, 0.14)
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.setValueAtTime(600, now)
    filter.frequency.exponentialRampToValueAtTime(5000, now + 0.12)
    source.connect(filter).connect(envelope(ctx, now, 0.2, 0.01, 0.11)).connect(out)
    source.start(now)
    source.stop(now + 0.15)
  }
  if (name === 'pop') tone(ctx, out, now, 880, 0.18, 0.08, 'sine', 420)
  if (name === 'turn') {
    tone(ctx, out, now, 659, 0.1, 0.25)
    tone(ctx, out, now + 0.09, 988, 0.08, 0.3)
  }
  if (name === 'win') [523, 659, 784, 1047].forEach((freq, index) => tone(ctx, out, now + index * 0.09, freq, 0.1, 0.4, 'triangle'))
  // Right: two bright notes up. A run of them climbs higher. Wrong: a soft slide down. Never a buzzer.
  if (name === 'right') [784, 1175].forEach((freq, index) => tone(ctx, out, now + index * 0.08, freq, 0.13, 0.3, 'triangle'))
  if (name === 'streak') [784, 988, 1175, 1568].forEach((freq, index) => tone(ctx, out, now + index * 0.07, freq, 0.12, 0.34, 'triangle'))
  if (name === 'wrong') {
    tone(ctx, out, now, 294, 0.13, 0.22, 'triangle', 247)
    tone(ctx, out, now + 0.16, 233, 0.13, 0.4, 'triangle', 175)
  }
  if (name === 'lose') [392, 370, 349, 294].forEach((freq, index) => tone(ctx, out, now + index * 0.15, freq, 0.08, index === 3 ? 0.6 : 0.2, 'triangle'))
  if (name === 'tick') tone(ctx, out, now, 1320, 0.05, 0.04, 'square')
  if (name === 'error') tone(ctx, out, now, 196, 0.12, 0.16, 'square', 150)
  if (name === 'win' || name === 'lose' || name === 'right' || name === 'streak' || name === 'wrong' || name === 'flip') duck()
}

// Music: a song for the lobby and one for each game, written as chord charts and played bar by
// bar, so no two passes through a song sound quite the same.

type Voice = 'keys' | 'pluck' | 'pad' | 'mallet'
type Bass = 'walk' | 'root' | 'pulse' | 'drone'
type Drums = 'brush' | 'shaker' | 'tick' | 'none'

interface Song {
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
  /** Odds of a stray melody note in a bar, which keeps a loop from sounding like one. */
  lilt: number
}

export type SongId = 'lobby' | 'president' | 'signal' | 'poker' | 'blank' | 'ultimate' | 'solitaire' | 'trivia'

const SONGS: Record<SongId, Song> = {
  // The lobby: a soft lounge ii-V-I on electric piano with brushes.
  lobby: {
    bpm: 76, meter: 4, voice: 'keys', bassStyle: 'walk', drums: 'brush', lilt: 0.3,
    chords: [[50, 57, 60, 64, 65], [43, 53, 57, 59, 64], [48, 55, 59, 62, 64], [45, 55, 58, 61, 64], [50, 57, 60, 64, 65], [43, 53, 57, 59, 64], [52, 55, 59, 62, 67], [45, 55, 57, 61, 64]],
    bass: [38, 31, 36, 33, 38, 31, 40, 33],
    comp: [[0, 0.05, 1.6], [1.62, 0.035, 1.6]],
  },
  // President: a little minuet in D minor, plucked like a harpsichord, in three.
  president: {
    bpm: 112, meter: 3, voice: 'pluck', bassStyle: 'root', drums: 'none', lilt: 0.45,
    chords: [[62, 65, 69], [60, 64, 67], [58, 62, 65], [57, 61, 64], [62, 65, 69], [55, 58, 62], [57, 61, 64, 67], [62, 65, 69]],
    bass: [38, 36, 34, 33, 38, 31, 33, 38],
    comp: [[1, 0.04, 0.8], [2, 0.035, 0.8]],
  },
  // Codeword: a thinking-music ostinato in A minor, ticking along.
  signal: {
    bpm: 96, meter: 4, voice: 'pluck', bassStyle: 'pulse', drums: 'tick', lilt: 0.2,
    chords: [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59], [57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59, 62]],
    bass: [33, 29, 26, 28, 33, 29, 31, 28],
    comp: [[0, 0.03, 0.4], [1.5, 0.025, 0.4], [3, 0.028, 0.4]],
  },
  // Poker: a slow smoky blues in E, swung, with a walking bass.
  poker: {
    bpm: 66, meter: 4, voice: 'keys', bassStyle: 'walk', drums: 'brush', lilt: 0.35,
    chords: [[52, 56, 59, 62], [57, 61, 64, 67], [52, 56, 59, 62], [52, 56, 59, 62], [57, 61, 64, 67], [57, 61, 64, 67], [52, 56, 59, 62], [59, 63, 66, 69]],
    bass: [40, 45, 40, 40, 45, 45, 40, 35],
    comp: [[0, 0.045, 1.2], [2.62, 0.035, 1.2]],
  },
  // Imposter: something isn't right. Slow pads in E minor over a held low note.
  blank: {
    bpm: 72, meter: 4, voice: 'pad', bassStyle: 'drone', drums: 'none', lilt: 0.5,
    chords: [[52, 59, 62, 66], [48, 55, 59, 64], [45, 52, 55, 60], [47, 54, 57, 63], [52, 59, 62, 66], [48, 55, 59, 64], [50, 57, 60, 64], [47, 51, 54, 57]],
    bass: [28, 24, 21, 23, 28, 24, 26, 23],
    comp: [[0, 0.03, 3.8]],
  },
  // Ultimate: bright and bouncy on a mallet, in C.
  ultimate: {
    bpm: 116, meter: 4, voice: 'mallet', bassStyle: 'root', drums: 'shaker', lilt: 0.4,
    chords: [[60, 64, 67], [59, 62, 67], [57, 60, 64], [53, 57, 60, 65], [60, 64, 67], [55, 59, 62], [57, 60, 64], [55, 59, 62, 65]],
    bass: [36, 35, 33, 29, 36, 31, 33, 31],
    comp: [[0, 0.035, 0.5], [1.5, 0.03, 0.5], [2.5, 0.03, 0.5]],
  },
  // Trivia: a quiz-show clock in G minor, ticking under a plucked figure.
  trivia: {
    bpm: 104, meter: 4, voice: 'pluck', bassStyle: 'pulse', drums: 'tick', lilt: 0.3,
    chords: [[55, 58, 62], [51, 55, 58], [48, 51, 55], [50, 54, 57], [55, 58, 62], [53, 57, 60], [51, 55, 58], [50, 54, 57, 60]],
    bass: [31, 27, 36, 26, 31, 29, 27, 26],
    comp: [[0, 0.03, 0.4], [1.5, 0.025, 0.4], [2.5, 0.025, 0.4]],
  },
  // Solitaire: quiet company for one. Long chords, nothing in a hurry.
  solitaire: {
    bpm: 60, meter: 4, voice: 'keys', bassStyle: 'root', drums: 'none', lilt: 0.25,
    chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59], [53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [55, 59, 62, 65]],
    bass: [41, 40, 38, 36, 41, 40, 38, 31],
    comp: [[0, 0.04, 3.6]],
  },
}

let musicGain: GainNode | null = null
let musicTimer: number | undefined
let nextBar = 0
let bar = 0
let song: SongId = 'lobby'

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

function keys(ctx: AudioContext, out: AudioNode, at: number, midi: number, level: number, length: number) {
  const body = ctx.createOscillator()
  body.frequency.value = hz(midi)
  const bell = ctx.createOscillator()
  bell.frequency.value = hz(midi) * 3
  const bellGain = ctx.createGain()
  bellGain.gain.setValueAtTime(level * 0.25, at)
  bellGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.6)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(level, at + 0.02)
  gain.gain.exponentialRampToValueAtTime(level * 0.35, at + 0.8)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  body.connect(gain)
  bell.connect(bellGain).connect(gain)
  gain.connect(out)
  body.start(at)
  bell.start(at)
  body.stop(at + length + 0.1)
  bell.stop(at + length + 0.1)
}

function pluck(ctx: AudioContext, out: AudioNode, at: number, midi: number, level: number) {
  const osc = ctx.createOscillator()
  osc.type = 'sawtooth'
  osc.frequency.value = hz(midi)
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(2600, at)
  filter.frequency.exponentialRampToValueAtTime(500, at + 0.35)
  osc.connect(filter).connect(envelope(ctx, at, level * 0.7, 0.004, 0.45)).connect(out)
  osc.start(at)
  osc.stop(at + 0.5)
}

function pad(ctx: AudioContext, out: AudioNode, at: number, midi: number, level: number, length: number) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(level, at + length * 0.35)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  gain.connect(out)
  for (const cents of [-6, 6]) {
    const osc = ctx.createOscillator()
    osc.frequency.value = hz(midi)
    osc.detune.value = cents
    osc.connect(gain)
    osc.start(at)
    osc.stop(at + length + 0.1)
  }
}

function mallet(ctx: AudioContext, out: AudioNode, at: number, midi: number, level: number) {
  tone(ctx, out, at, hz(midi), level, 0.5)
  tone(ctx, out, at, hz(midi) * 4, level * 0.18, 0.08)
}

function voiceNote(ctx: AudioContext, out: AudioNode, voice: Voice, at: number, midi: number, level: number, length: number) {
  if (voice === 'keys') keys(ctx, out, at, midi, level, length)
  else if (voice === 'pluck') pluck(ctx, out, at, midi, level)
  else if (voice === 'pad') pad(ctx, out, at, midi, level, length)
  else mallet(ctx, out, at, midi, level)
}

function brush(ctx: AudioContext, out: AudioNode, at: number, level: number, pitch = 5200) {
  const source = noise(ctx, 0.25)
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = pitch
  filter.Q.value = 0.7
  source.connect(filter).connect(envelope(ctx, at, level, 0.02, 0.18)).connect(out)
  source.start(at)
  source.stop(at + 0.26)
}

function scheduleBar(ctx: AudioContext, out: AudioNode, at: number) {
  const tune = SONGS[song]
  const beat = 60 / tune.bpm
  const chord = [...tune.chords[bar % tune.chords.length]]
  // Now and then the bottom note moves up an octave, like a hand shifting on the keys.
  if (Math.random() < 0.3) chord.push(chord.shift()! + 12)
  // Once in a while a bar is left to the bass, so the comping breathes.
  const rest = bar > 0 && Math.random() < 0.08
  for (const [when, level, length] of rest ? [] : tune.comp) {
    const start = at + when * beat + Math.random() * 0.015
    chord.forEach((note, index) => voiceNote(ctx, out, tune.voice, start + index * 0.008, note, level * (0.8 + Math.random() * 0.3), length * beat))
  }
  if (Math.random() < tune.lilt) {
    const note = chord[Math.floor(Math.random() * chord.length)] + 12
    const when = Math.floor(Math.random() * tune.meter * 2) / 2
    voiceNote(ctx, out, tune.voice === 'pad' ? 'mallet' : tune.voice, at + when * beat, note, 0.025, beat * 1.5)
  }
  const root = tune.bass[bar % tune.bass.length]
  const nextRoot = tune.bass[(bar + 1) % tune.bass.length]
  if (tune.bassStyle === 'walk') {
    const walk = [root, root + 7, root + (Math.random() < 0.5 ? 4 : 3), nextRoot + (nextRoot > root ? -1 : 1)]
    walk.forEach((note, step) => tone(ctx, out, at + step * beat, hz(note), 0.07, beat * 0.9, 'triangle'))
  } else if (tune.bassStyle === 'root') {
    tone(ctx, out, at, hz(root), 0.07, beat * (tune.meter === 3 ? 0.9 : 1.8), 'triangle')
    if (tune.meter === 4) tone(ctx, out, at + 2 * beat, hz(Math.random() < 0.5 ? root + 7 : root), 0.055, beat * 1.8, 'triangle')
  } else if (tune.bassStyle === 'pulse') {
    for (let step = 0; step < tune.meter * 2; step++) tone(ctx, out, at + (step * beat) / 2, hz(root), step % 2 ? 0.035 : 0.05, beat * 0.4, 'triangle')
  } else {
    tone(ctx, out, at, hz(root), 0.06, beat * tune.meter, 'triangle')
  }
  for (let step = 0; step < tune.meter; step++) {
    const on = at + step * beat
    if (tune.drums === 'brush') {
      brush(ctx, out, on, step % 2 ? 0.02 : 0.012)
      brush(ctx, out, on + beat * 0.62, 0.008)
    } else if (tune.drums === 'shaker') {
      brush(ctx, out, on, 0.01, 8000)
      brush(ctx, out, on + beat / 2, 0.014, 8000)
    } else if (tune.drums === 'tick') {
      brush(ctx, out, on + beat / 2, 0.012, 9000)
    }
  }
  bar += 1
}

function startMusic() {
  wake()
  const ctx = context
  if (!ctx || !master || musicTimer !== undefined) return
  musicGain = ctx.createGain()
  musicGain.gain.setValueAtTime(0.0001, ctx.currentTime)
  musicGain.gain.exponentialRampToValueAtTime(0.6, ctx.currentTime + 2)
  musicGain.connect(master)
  nextBar = ctx.currentTime + 0.1
  bar = 0
  const tick = () => {
    if (!context || !musicGain) return
    while (nextBar < context.currentTime + 1.5) {
      scheduleBar(context, musicGain, nextBar)
      const tune = SONGS[song]
      nextBar += (60 / tune.bpm) * tune.meter
    }
  }
  tick()
  musicTimer = window.setInterval(tick, 500)
}

function stopMusic() {
  window.clearInterval(musicTimer)
  musicTimer = undefined
  const gain = musicGain
  musicGain = null
  if (gain && context) {
    gain.gain.cancelScheduledValues(context.currentTime)
    gain.gain.setValueAtTime(gain.gain.value, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.6)
    window.setTimeout(() => gain.disconnect(), 800)
  }
}

/** Changes the song: the lobby's, or a game's. If music is playing, the old song fades out first. */
export function setSong(wanted: string) {
  const next: SongId = wanted in SONGS ? (wanted as SongId) : 'lobby'
  if (next === song) return
  song = next
  if (musicTimer === undefined) return
  stopMusic()
  window.setTimeout(() => {
    if (settings.sound && settings.music && musicTimer === undefined && !document.hidden) startMusic()
  }, 700)
}

/** Lowers the music for a moment so a reveal can be heard. */
export function duck() {
  if (!context || !musicGain) return
  const now = context.currentTime
  musicGain.gain.cancelScheduledValues(now)
  musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), now)
  musicGain.gain.exponentialRampToValueAtTime(0.2, now + 0.15)
  musicGain.gain.exponentialRampToValueAtTime(0.6, now + 1.8)
}

// Browsers only start audio inside a tap. After a reload the saved setting says "on", so the
// first tap anywhere wakes the audio for every sound after it.
if (typeof window !== 'undefined') {
  const unlock = () => {
    if (settings.sound && (!context || context.state !== 'running')) wake()
  }
  window.addEventListener('pointerdown', unlock, true)
  window.addEventListener('keydown', unlock, true)
}

// Leaving the app (another tab, the home screen, a locked phone) stops the music at once;
// coming back starts it again, or on the next tap if the browser wants one first.
if (typeof document !== 'undefined') {
  const away = () => {
    if (musicTimer !== undefined) stopMusic()
    void context?.suspend()
  }
  const back = () => {
    if (document.visibilityState !== 'visible' || !settings.sound || !settings.music || musicTimer !== undefined) return
    if (!context) return
    void context.resume().then(
      () => {
        if (context?.state === 'running') startMusic()
        else resumeOnGesture()
      },
      () => resumeOnGesture(),
    )
  }
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? away() : back()))
  window.addEventListener('pagehide', away)
  window.addEventListener('pageshow', back)
}

/** Resumes music after a reload, once the player taps anything. */
export function resumeOnGesture() {
  if (!settings.sound || !settings.music) return
  const start = () => {
    window.removeEventListener('pointerdown', start)
    window.removeEventListener('keydown', start)
    startMusic()
  }
  window.addEventListener('pointerdown', start)
  window.addEventListener('keydown', start)
}
