import { useSyncExternalStore } from 'react'
import { startBand, type Band, type Tension } from './band'
import { SONGS, type SongId } from './songs'
import { cymbal, hz, kick, noise, envelope, room, snap, tone, whoosh } from './synth'

export type { SongId, Tension }

/**
 * Sound, music, and haptics. On by default, starting with the first tap; one master switch
 * covers all three and stays visible in the header. The choice is remembered on this device.
 * Sounds are synthesized with Web Audio (synth.ts), so there are no audio files to license or
 * load. The music is written the same way: a song for the lobby and one for each game (songs.ts),
 * played by a small band that follows how tense the table is (band.ts).
 */
export type Cue =
  | 'tap' | 'pick' | 'open' | 'shuffle' | 'deal' | 'snap' | 'chip' | 'flip' | 'pop' | 'react' | 'turn' | 'nudge'
  | 'win' | 'lose' | 'right' | 'streak' | 'wrong' | 'lead' | 'roll' | 'crown' | 'tick' | 'error'

interface Settings {
  sound: boolean
  music: boolean
  /** Everything at once, from 0 to 1. */
  volume: number
}

const KEY = 'parlor-feel'
const VOLUME = 0.8
const listeners = new Set<() => void>()
let settings: Settings = read()

function read(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    // On unless the player turned it off. Browsers still wait for a first tap to play anything.
    const volume = typeof saved.volume === 'number' && saved.volume >= 0.1 && saved.volume <= 1 ? saved.volume : VOLUME
    return { sound: saved.sound !== false, music: saved.music !== false, volume }
  } catch {
    return { sound: true, music: true, volume: VOLUME }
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

export function setVolume(volume: number) {
  save({ ...settings, volume: Math.min(1, Math.max(0.1, volume)) })
  if (context && master) master.gain.setTargetAtTime(loudness(), context.currentTime, 0.03)
}

/** The slider feels even when the gain climbs faster than it does. */
const loudness = () => settings.volume ** 1.6 * 1.3

let context: AudioContext | null = null
let master: GainNode | null = null
/** Where the big moments go, to ring out a little. */
let hall: GainNode | null = null

function wake() {
  // iPhones mute web audio with the ring/silent switch unless the page asks for playback.
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (session && session.type !== 'playback') session.type = 'playback'
  if (!context) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    context = new Ctor()
    const nodes = desk(context, context.destination)
    master = nodes.master
    hall = nodes.hall
    master.gain.value = loudness()
  }
  if (context.state === 'suspended') void context.resume()
}

/** The mixing desk: everything meets at one level, and a limiter keeps a busy moment from crackling. */
export function desk(ctx: BaseAudioContext, out: AudioNode) {
  const master = ctx.createGain()
  const limit = ctx.createDynamicsCompressor()
  limit.threshold.value = -10
  limit.knee.value = 8
  limit.ratio.value = 8
  limit.attack.value = 0.003
  limit.release.value = 0.18
  master.connect(limit).connect(out)
  const hall = ctx.createGain()
  hall.connect(master)
  const send = ctx.createGain()
  send.gain.value = 0.5
  hall.connect(send).connect(room(ctx)).connect(master)
  return { master, hall }
}

const HAPTIC: Partial<Record<Cue, number | number[]>> = { tap: 4, pick: 5, deal: 8, snap: 8, chip: 6, pop: 8, react: 8, turn: [10, 40, 10], nudge: [12, 60, 12], right: [12, 50, 22], streak: [12, 40, 12, 40, 30], lead: [10, 30, 10, 30, 24], wrong: 45, crown: [20, 40, 50], win: [15, 60, 15, 60, 40], error: [30, 30, 30] }

/**
 * Plays a short, quiet sound and a light vibration. Silent unless the player turned sound on.
 * `lift` raises it step by step, so a run of the same thing climbs instead of repeating.
 */
export function cue(name: Cue, lift = 0) {
  // Nothing plays from a tab you've left.
  if (!settings.sound || (typeof document !== 'undefined' && document.hidden)) return
  const pattern = HAPTIC[name]
  // Phones only allow a buzz after the player has touched the page.
  const touched = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true
  if (pattern && touched && 'vibrate' in navigator && !matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate(pattern)
  wake()
  const ctx = context
  const out = master
  const echo = hall
  if (!ctx || !out || !echo) return
  // The context can still be waking up; play as soon as it is. A page nobody has touched yet can't
  // make a sound at all, and what it wanted to play is old news by the first tap.
  if (ctx.state !== 'running') {
    const asked = performance.now()
    void ctx.resume().then(() => performance.now() - asked < STALE_MS && play(ctx, out, echo, name, lift))
    return
  }
  play(ctx, out, echo, name, lift)
  if (LOUD.has(name)) band?.duck()
}

/** A sound later than this belongs to something that has already happened. */
const STALE_MS = 250
/** The music steps back for these. */
const LOUD = new Set<Cue>(['win', 'lose', 'right', 'streak', 'wrong', 'flip', 'crown', 'lead'])
/** Steps of a major scale with nothing sour in it, for anything that climbs. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]
const climb = (lift: number) => SCALE[Math.max(0, Math.min(SCALE.length - 1, Math.round(lift)))]

/** `echo` is the same desk with some of the hall on it. */
export function play(ctx: BaseAudioContext, out: AudioNode, echo: AudioNode, name: Cue, lift = 0, now = ctx.currentTime + 0.01) {
  // A soft knock for ordinary taps, and a paper slide for a sheet opening.
  if (name === 'tap') snap(ctx, out, now, 0.12)
  // Picking cards: each one more is a step higher.
  if (name === 'pick') {
    snap(ctx, out, now, 0.1, lift)
    tone(ctx, out, now, hz(72 + climb(lift)), 0.055, 0.11, 'triangle')
  }
  if (name === 'open') whoosh(ctx, out, now, 900, 2600, 0.21, 0.14)
  if (name === 'snap' || name === 'deal') snap(ctx, out, now, 0.35, lift)
  if (name === 'shuffle') for (let i = 0; i < 9; i++) snap(ctx, out, now + i * 0.038 + Math.random() * 0.008, 0.1 + i * 0.013, i * 0.4)
  if (name === 'chip') {
    // A bigger bet is a taller stack: more chips, each a touch different.
    for (let i = 0; i <= Math.min(5, lift); i++) {
      const at = now + i * 0.052 + Math.random() * 0.01
      tone(ctx, out, at, 2250 + Math.random() * 260, 0.11, 0.09, 'triangle')
      tone(ctx, out, at + 0.032, 3000 + Math.random() * 300, 0.07, 0.07, 'triangle')
    }
  }
  if (name === 'flip') whoosh(ctx, out, now, 600, 5000, 0.12, 0.2, 'highpass')
  if (name === 'pop') tone(ctx, out, now, 880, 0.18, 0.08, 'sine', 420)
  if (name === 'react') {
    tone(ctx, echo, now, hz(74 + climb(lift)), 0.1, 0.1, 'sine', hz(81 + climb(lift)))
    tone(ctx, echo, now + 0.07, hz(81 + climb(lift)), 0.05, 0.14)
  }
  if (name === 'turn') {
    tone(ctx, echo, now, 659, 0.1, 0.25)
    tone(ctx, echo, now + 0.09, 988, 0.08, 0.34)
  }
  // Still your turn: the same two notes, asked as a question.
  if (name === 'nudge') {
    tone(ctx, echo, now, 988, 0.06, 0.2)
    tone(ctx, echo, now + 0.12, 1175, 0.06, 0.3)
  }
  if (name === 'win') {
    // Up the chord, then all of it at once with the lights on.
    ;[523, 659, 784, 1047].forEach((freq, index) => tone(ctx, echo, now + index * 0.085, freq, 0.085, 0.34, 'triangle'))
    ;[262, 523, 659, 784, 1047, 1319].forEach((freq) => tone(ctx, echo, now + 0.36, freq, 0.034, 1.3, 'triangle'))
    ;[1568, 2093, 2637, 2093, 3136].forEach((freq, index) => tone(ctx, echo, now + 0.44 + index * 0.075, freq, 0.018, 0.5))
    kick(ctx, out, now + 0.36, 0.16)
    cymbal(ctx, out, now + 0.36, 0.028)
  }
  // Right: two bright notes up. A run of them climbs higher. Wrong: a soft slide down. Never a buzzer.
  if (name === 'right') {
    ;[784, 1175].forEach((freq, index) => tone(ctx, echo, now + index * 0.08, freq, 0.13, 0.32, 'triangle'))
    tone(ctx, echo, now + 0.12, 2350, 0.025, 0.4)
  }
  if (name === 'streak') {
    const up = 2 ** (Math.min(7, Math.max(0, lift)) / 12)
    ;[784, 988, 1175, 1568].forEach((freq, index) => tone(ctx, echo, now + index * 0.07, freq * up, 0.12, 0.34, 'triangle'))
    tone(ctx, echo, now + 0.26, 3136 * up, 0.025, 0.5)
  }
  if (name === 'wrong') {
    tone(ctx, out, now, 294, 0.13, 0.22, 'triangle', 247)
    tone(ctx, out, now + 0.16, 233, 0.13, 0.4, 'triangle', 175)
  }
  // Into the lead: a quick step up onto a held note.
  if (name === 'lead') [587, 740, 880].forEach((freq, index) => tone(ctx, echo, now + index * 0.1, freq, 0.09, index === 2 ? 0.6 : 0.16, 'triangle'))
  // A drum roll that swells until the winner is named. `lift` is how many tenths of a second it lasts.
  if (name === 'roll') {
    const seconds = Math.max(0.4, lift / 10)
    for (let at = 0, side = 0; at < seconds; at += 0.043, side++) {
      noise(ctx, now + at, 0.05).connect(envelope(ctx, now + at, (0.012 + 0.04 * (at / seconds) ** 2) * (side % 2 ? 0.8 : 1), 0.002, 0.04)).connect(out)
      tone(ctx, out, now + at, 172, 0.007 + 0.014 * (at / seconds) ** 2, 0.05, 'triangle', 130)
    }
  }
  if (name === 'crown') {
    kick(ctx, out, now, 0.18)
    cymbal(ctx, echo, now, 0.03, 1.6)
    ;[392, 523, 659, 784].forEach((freq) => tone(ctx, echo, now, freq, 0.04, 0.9, 'triangle'))
  }
  if (name === 'lose') [392, 370, 349, 294].forEach((freq, index) => tone(ctx, echo, now + index * 0.15, freq, 0.08, index === 3 ? 0.6 : 0.2, 'triangle'))
  if (name === 'tick') tone(ctx, out, now, 1320 * 2 ** (climb(lift) / 12), 0.05, 0.04, 'square')
  if (name === 'error') tone(ctx, out, now, 196, 0.12, 0.16, 'square', 150)
}

let band: Band | null = null
let bandTimer: number | undefined
let song: SongId = 'lobby'
/** What the game says about how close it is, and what a running clock adds on top. */
let mood: Tension = 0
let pressure: Tension = 0

const tense = () => Math.max(mood, pressure) as Tension

function startMusic() {
  wake()
  if (!context || !master || band) return
  const ctx = context
  const playing = startBand(ctx, master, song)
  band = playing
  playing.tension(tense())
  const write = () => playing.playUntil(ctx.currentTime + 1.5)
  write()
  bandTimer = window.setInterval(write, 200)
}

function stopMusic() {
  window.clearInterval(bandTimer)
  band?.stop()
  band = null
}

/** Changes the song: the lobby's, or a game's. If music is playing, the old song fades out first. */
export function setSong(wanted: string) {
  const next: SongId = wanted in SONGS ? (wanted as SongId) : 'lobby'
  if (next === song) return
  song = next
  if (!band) return
  stopMusic()
  window.setTimeout(() => {
    if (settings.sound && settings.music && !band && !document.hidden) startMusic()
  }, 700)
}

/** How tense the game is right now: the music picks it up without missing a beat. */
export function setMood(level: Tension) {
  mood = level
  band?.tension(tense())
}

/** The same for a clock running out, which comes and goes on top of the game's own mood. */
export function setPressure(level: Tension) {
  pressure = level
  band?.tension(tense())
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
    if (band) stopMusic()
    void context?.suspend()
  }
  const back = () => {
    if (document.visibilityState !== 'visible' || !settings.sound || !settings.music || band) return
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
