/** The instruments: every sound in Parlor is made here with Web Audio, so there is nothing to download. */

export type Voice = 'keys' | 'pluck' | 'pad' | 'mallet'

export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

const hiss = new WeakMap<BaseAudioContext, AudioBuffer>()

/** White noise, from one shared second of it: a new buffer for every brush stroke is heavy on a phone. */
export function noise(ctx: BaseAudioContext, at: number, seconds: number) {
  let buffer = hiss.get(ctx)
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    hiss.set(ctx, buffer)
  }
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.start(at, Math.random() * 0.9)
  source.stop(at + seconds)
  return source
}

/** A volume that starts at nothing. A new one starts wide open, and a sound that begins a hair before its first step would click. */
function shut(ctx: BaseAudioContext) {
  const gain = ctx.createGain()
  gain.gain.value = 0
  return gain
}

export function envelope(ctx: BaseAudioContext, at: number, peak: number, attack: number, decay: number) {
  const gain = shut(ctx)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
  return gain
}

function filtered(ctx: BaseAudioContext, type: BiquadFilterType, frequency: number, q = 1) {
  const filter = ctx.createBiquadFilter()
  filter.type = type
  filter.frequency.value = frequency
  filter.Q.value = q
  return filter
}

/** A card put down. `lift` raises it a little, for the next card in a run. */
export function snap(ctx: BaseAudioContext, out: AudioNode, at: number, level = 0.35, lift = 0) {
  noise(ctx, at, 0.1).connect(filtered(ctx, 'bandpass', (2400 + Math.random() * 900) * 1.06 ** lift, 1.4)).connect(envelope(ctx, at, level, 0.003, 0.06)).connect(out)
  // The table under it.
  tone(ctx, out, at, 150 * 1.03 ** lift, level * 0.28, 0.05, 'sine', 90)
}

/** Air moving past: a sheet, or a card turning over. */
export function whoosh(ctx: BaseAudioContext, out: AudioNode, at: number, from: number, to: number, seconds: number, level: number, type: BiquadFilterType = 'bandpass') {
  const filter = filtered(ctx, type, from)
  filter.frequency.setValueAtTime(from, at)
  filter.frequency.exponentialRampToValueAtTime(to, at + seconds)
  noise(ctx, at, seconds + 0.02).connect(filter).connect(envelope(ctx, at, level, seconds * 0.2, seconds * 0.78)).connect(out)
}

export function tone(ctx: BaseAudioContext, out: AudioNode, at: number, freq: number, level: number, decay: number, type: OscillatorType = 'sine', glideTo?: number) {
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, at + decay)
  osc.connect(envelope(ctx, at, level, 0.005, decay)).connect(out)
  osc.start(at)
  osc.stop(at + decay + 0.05)
}

export function brush(ctx: BaseAudioContext, out: AudioNode, at: number, level: number, pitch = 5200) {
  noise(ctx, at, 0.26).connect(filtered(ctx, 'bandpass', pitch, 0.7)).connect(envelope(ctx, at, level, 0.02, 0.18)).connect(out)
}

export function hat(ctx: BaseAudioContext, out: AudioNode, at: number, level: number) {
  noise(ctx, at, 0.06).connect(filtered(ctx, 'highpass', 8500)).connect(envelope(ctx, at, level, 0.002, 0.04)).connect(out)
}

export function kick(ctx: BaseAudioContext, out: AudioNode, at: number, level: number) {
  tone(ctx, out, at, 118, level, 0.17, 'sine', 46)
}

export function cymbal(ctx: BaseAudioContext, out: AudioNode, at: number, level: number, seconds = 1.4) {
  noise(ctx, at, seconds + 0.05).connect(filtered(ctx, 'highpass', 5200)).connect(envelope(ctx, at, level, 0.004, seconds)).connect(out)
}

function keys(ctx: BaseAudioContext, out: AudioNode, at: number, midi: number, level: number, length: number) {
  const body = ctx.createOscillator()
  body.frequency.value = hz(midi)
  const bell = ctx.createOscillator()
  bell.frequency.value = hz(midi) * 3
  const bellGain = shut(ctx)
  bellGain.gain.setValueAtTime(level * 0.25, at)
  bellGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.6)
  const gain = shut(ctx)
  const end = at + Math.max(0.9, length)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(level, at + 0.02)
  gain.gain.exponentialRampToValueAtTime(level * 0.35, Math.min(at + 0.8, end - 0.45))
  // A long chord rings on underneath, and is let go only as the next one comes.
  gain.gain.exponentialRampToValueAtTime(level * (length > 1.5 ? 0.16 : 0.05), end - 0.35)
  gain.gain.exponentialRampToValueAtTime(0.0001, end)
  body.connect(gain)
  bell.connect(bellGain).connect(gain)
  gain.connect(out)
  for (const osc of [body, bell]) {
    osc.start(at)
    osc.stop(end + 0.1)
  }
}

function pluck(ctx: BaseAudioContext, out: AudioNode, at: number, midi: number, level: number) {
  const osc = ctx.createOscillator()
  osc.type = 'sawtooth'
  osc.frequency.value = hz(midi)
  const filter = filtered(ctx, 'lowpass', 2600)
  filter.frequency.setValueAtTime(2600, at)
  filter.frequency.exponentialRampToValueAtTime(500, at + 0.35)
  osc.connect(filter).connect(envelope(ctx, at, level * 0.7, 0.004, 0.45)).connect(out)
  osc.start(at)
  osc.stop(at + 0.5)
}

function pad(ctx: BaseAudioContext, out: AudioNode, at: number, midi: number, level: number, length: number) {
  const gain = shut(ctx)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(level * 0.45, at + length * 0.1)
  gain.gain.exponentialRampToValueAtTime(level, at + length * 0.4)
  gain.gain.exponentialRampToValueAtTime(level * 0.4, at + length * 0.86)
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

export function mallet(ctx: BaseAudioContext, out: AudioNode, at: number, midi: number, level: number, decay = 0.5) {
  tone(ctx, out, at, hz(midi), level, decay)
  tone(ctx, out, at, hz(midi) * 4, level * 0.18, 0.08)
}

export function note(ctx: BaseAudioContext, out: AudioNode, voice: Voice, at: number, midi: number, level: number, length: number) {
  if (voice === 'keys') keys(ctx, out, at, midi, level, length)
  else if (voice === 'pluck') pluck(ctx, out, at, midi, level)
  else if (voice === 'pad') pad(ctx, out, at, midi, level, length)
  else mallet(ctx, out, at, midi, level, Math.max(0.5, length * 0.8))
}

const rooms = new WeakMap<BaseAudioContext, AudioBuffer>()

/** A small room to play in: an echo made from fading noise, a little darker as it dies away. */
export function room(ctx: BaseAudioContext) {
  let echo = rooms.get(ctx)
  if (!echo) {
    const length = Math.floor(ctx.sampleRate * 1.5)
    echo = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let side = 0; side < 2; side++) {
      const data = echo.getChannelData(side)
      let soft = 0
      for (let i = 0; i < length; i++) {
        const part = i / length
        soft += ((Math.random() * 2 - 1) - soft) * (0.55 - 0.4 * part)
        data[i] = soft * (1 - part) ** 3.2
      }
    }
    rooms.set(ctx, echo)
  }
  const reverb = ctx.createConvolver()
  reverb.buffer = echo
  return reverb
}

export function pan(ctx: BaseAudioContext, out: AudioNode, side: number): AudioNode {
  // Older Safari has no stereo panner; the middle is fine there.
  if (!ctx.createStereoPanner) return out
  const panner = ctx.createStereoPanner()
  panner.pan.value = side
  panner.connect(out)
  return panner
}
