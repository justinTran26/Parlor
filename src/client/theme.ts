import { useSyncExternalStore } from 'react'

/** Light, dark, or whatever the phone is set to. Remembered on this device. */
export type ThemeChoice = 'system' | 'light' | 'dark'

const KEY = 'parlor-theme'
const listeners = new Set<() => void>()
const media = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-color-scheme: dark)')

function read(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

let choice: ThemeChoice = read()

/** Parlor's own green, and the other rooms you can play in. Each one only swaps tokens (palettes.css). */
export const PALETTES = [
  { id: 'parlor', name: 'Parlor', line: 'Felt green and brass.', swatches: ['#0f4d3a', '#1b4a34', '#fbf8f0', '#e6b54a', '#a0302a'], bar: ['#0f4d3a', '#071d17'] },
  { id: 'riviera', name: 'Riviera', line: 'Sea teal, saffron, terracotta.', swatches: ['#0d4c58', '#0f5562', '#f7f1e6', '#f0b53f', '#b8452a'], bar: ['#0d4c58', '#061a1f'] },
  { id: 'indigo', name: 'Indigo', line: 'Indigo cloth and vermilion.', swatches: ['#1f3557', '#22406a', '#f4efe2', '#c8432a', '#b5321e'], bar: ['#1f3557', '#0b1422'] },
  { id: 'plum', name: 'Plum', line: 'Plum with apricot.', swatches: ['#2e1d40', '#3b2753', '#faf4ee', '#f5a06a', '#c0364a'], bar: ['#2e1d40', '#140c1c'] },
  { id: 'bauhaus', name: 'Bauhaus', line: 'Cobalt, red, and yellow.', swatches: ['#1a1a1a', '#24489a', '#f3ecdc', '#f2b31b', '#d33a26'], bar: ['#1a1a1a', '#0d0d0d'] },
  { id: 'terracotta', name: 'Terracotta', line: 'Clay, sand, and olive.', swatches: ['#b5532f', '#4d5a32', '#f6eee3', '#e58a5f', '#a8361f'], bar: ['#b5532f', '#170f09'] },
  { id: 'ink', name: 'Ink', line: 'Black and white, one green.', swatches: ['#121213', '#2f4858', '#ffffff', '#6aaa64', '#c9302c'], bar: ['#ffffff', '#121213'] },
] as const

export type PaletteId = (typeof PALETTES)[number]['id']

const PALETTE_KEY = 'parlor-palette'

function readPalette(): PaletteId {
  try {
    const saved = localStorage.getItem(PALETTE_KEY)
    return PALETTES.find((palette) => palette.id === saved)?.id ?? 'parlor'
  } catch {
    return 'parlor'
  }
}

let palette: PaletteId = readPalette()

/** How quickly cards fly, flip, and deal on this device. Placards you need to read keep their time. */
export type Motion = 'calm' | 'normal' | 'snappy'
const MOTION_KEY = 'parlor-motion'

function readMotion(): Motion {
  try {
    const saved = localStorage.getItem(MOTION_KEY)
    return saved === 'calm' || saved === 'snappy' ? saved : 'normal'
  } catch {
    return 'normal'
  }
}

let motion: Motion = readMotion()

function apply() {
  const dark = choice === 'dark' || (choice === 'system' && Boolean(media?.matches))
  const root = document.documentElement
  if (motion === 'normal') delete root.dataset.speed
  else root.dataset.speed = motion
  root.dataset.theme = dark ? 'dark' : 'light'
  if (palette === 'parlor') delete root.dataset.palette
  else root.dataset.palette = palette
  // The browser bar matches the header band.
  const bar = PALETTES.find((item) => item.id === palette)!.bar
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? bar[1] : bar[0])
}

apply()
media?.addEventListener('change', () => {
  if (choice === 'system') apply()
  for (const listener of listeners) listener()
})

export function setTheme(next: ThemeChoice) {
  choice = next
  try {
    if (next === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, next)
  } catch {
    // Private mode: the choice lasts for this visit.
  }
  apply()
  for (const listener of listeners) listener()
}

export function setMotion(next: Motion) {
  motion = next
  try {
    if (next === 'normal') localStorage.removeItem(MOTION_KEY)
    else localStorage.setItem(MOTION_KEY, next)
  } catch {
    // Private mode: the choice lasts for this visit.
  }
  apply()
  for (const listener of listeners) listener()
}

export function useMotion(): Motion {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => motion,
  )
}

export function setPalette(next: PaletteId) {
  palette = next
  try {
    if (next === 'parlor') localStorage.removeItem(PALETTE_KEY)
    else localStorage.setItem(PALETTE_KEY, next)
  } catch {
    // Private mode: the choice lasts for this visit.
  }
  apply()
  for (const listener of listeners) listener()
}

export function usePalette(): PaletteId {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => palette,
  )
}

export function useTheme(): ThemeChoice {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => choice,
  )
}
