import { useSyncExternalStore } from 'react'

/**
 * Putting Parlor on the Home Screen. For now this is for iPhones only: they have no install button,
 * so they get Safari's three steps.
 */

const HIDDEN = 'parlor-install-hidden'
const ASKED = 'parlor-install-asked'
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function read(key: string) {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function write(key: string) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    // Private mode: it lasts for this visit.
  }
}

/** Already opened from the Home Screen. */
export function standalone() {
  if (typeof window === 'undefined') return false
  return matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
}

/** An iPhone or iPad. iPads on iPadOS report as a Mac with touch. */
function iOS() {
  if (typeof navigator === 'undefined') return false
  const agent = navigator.userAgent
  return /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
}

/** An iPhone in the browser, where a Home Screen icon makes sense. */
export function canAdd() {
  return iOS() && !standalone()
}

/**
 * The lobby card only shows on the first visit from this phone's Safari: the first time Parlor is
 * opened there, it's marked as seen for every visit after. A reload during that first visit
 * still shows it.
 */
const SEEN = 'parlor-install-seen'
const FIRST = 'parlor-install-first'
let firstVisit = false
if (typeof window !== 'undefined' && canAdd()) {
  try {
    if (!localStorage.getItem(SEEN)) {
      localStorage.setItem(SEEN, '1')
      sessionStorage.setItem(FIRST, '1')
    }
    firstVisit = sessionStorage.getItem(FIRST) === '1'
  } catch {
    // Private mode: nothing is remembered, so treat every visit as the first.
    firstVisit = true
  }
}

/** Asks the app to open the Add to Home Screen sheet, from anywhere. */
export function openInstall() {
  window.dispatchEvent(new Event('parlor:install'))
}

export function hideInstallCard() {
  write(HIDDEN)
  emit()
}

/** The one ask after a first win: true the first time, false after. */
export function takeWinAsk() {
  if (read(ASKED) || !canAdd()) return false
  write(ASKED)
  return true
}

export function useInstall() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    // "Hidden" covers the card's ✕ and every visit after the first.
    () => `${canAdd()}:${read(HIDDEN) || !firstVisit}`,
    () => 'false:false',
  )
    .split(':')
    .map((part) => part === 'true') as [canAdd: boolean, hidden: boolean]
}
