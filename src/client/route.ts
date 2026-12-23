import { useSyncExternalStore } from 'react'
import type { GameId } from '../shared/actions'
import { listedGames } from '../shared/games/catalog'

/**
 * Every screen has its own address, so Back, refresh, and bookmarks work:
 *   /                lobby (the name screen first, if there is no name yet)
 *   /play/poker      setup for one game
 *   /t/ABCD          a table you sit at
 *   /join/ABCD       an invite
 * Anything else is the 404 screen. Old `/#ABCD` invites turn into `/join/ABCD`.
 */
export type Route =
  | { screen: 'lobby' }
  | { screen: 'setup'; game: GameId }
  | { screen: 'table'; code: string }
  | { screen: 'join'; code: string }
  | { screen: 'missing' }

export function slugFor(game: GameId) {
  return listedGames().find((item) => item.id === game)?.name.toLowerCase() ?? game
}

function gameForSlug(slug: string): GameId | null {
  return listedGames().find((item) => item.name.toLowerCase() === slug.toLowerCase())?.id ?? null
}

const CODE = /^[A-Za-z0-9]{4}$/

export function parse(path: string): Route {
  const parts = path.replace(/\/+$/, '').split('/').filter(Boolean)
  if (parts.length === 0) return { screen: 'lobby' }
  if (parts.length === 2 && parts[0] === 'play') {
    const game = gameForSlug(parts[1])
    return game ? { screen: 'setup', game } : { screen: 'missing' }
  }
  if (parts.length === 2 && parts[0] === 't' && CODE.test(parts[1])) return { screen: 'table', code: parts[1].toUpperCase() }
  if (parts.length === 2 && parts[0] === 'join' && CODE.test(parts[1])) return { screen: 'join', code: parts[1].toUpperCase() }
  return { screen: 'missing' }
}

export function pathFor(route: Route): string {
  if (route.screen === 'setup') return `/play/${slugFor(route.game)}`
  if (route.screen === 'table') return `/t/${route.code}`
  if (route.screen === 'join') return `/join/${route.code}`
  return '/'
}

const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

/**
 * Moves to a screen. Push adds a history entry; replace swaps the current one. Resolves once the
 * new screen is in place, so the old one can be left as it was until then.
 */
export function go(route: Route, mode: 'push' | 'replace' = 'push'): Promise<void> {
  const path = pathFor(route)
  if (path === location.pathname && !location.hash) return Promise.resolve()
  const change = () => {
    // Remember where a pushed screen came from, so closing it can step back only when that is the lobby.
    if (mode === 'push') history.pushState({ from: location.pathname }, '', path)
    else history.replaceState(null, '', path)
    emit()
  }
  // Cross-fade between screens where the browser supports it. A game's setup is a sheet over the
  // lobby that slides in and out on its own, so the lobby never fades under it.
  const doc = document as Document & { startViewTransition?: (update: () => void) => ViewTransition }
  const from = parse(location.pathname).screen
  const overLobby = (screen: Route['screen']) => screen === 'lobby' || screen === 'setup'
  const sheet = overLobby(from) && overLobby(route.screen)
  if (!sheet && doc.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // A newer navigation skips the running fade; that is expected, not an error.
    const fade = doc.startViewTransition(change)
    for (const step of [fade.ready, fade.finished]) step.catch(() => undefined)
    return fade.updateCallbackDone.catch(() => undefined)
  }
  change()
  return Promise.resolve()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('popstate', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('popstate', listener)
  }
}

function snapshot() {
  return location.pathname + location.hash
}

/** The current route. Turns a legacy `/#ABCD` link into `/join/ABCD` on the way in. */
export function useRoute(): Route {
  const key = useSyncExternalStore(subscribe, snapshot)
  const [path, hash] = key.split('#')
  if (path === '/' && hash && CODE.test(hash)) {
    queueMicrotask(() => go({ screen: 'join', code: hash.toUpperCase() }, 'replace'))
    return { screen: 'join', code: hash.toUpperCase() }
  }
  return parse(path)
}

/** Closes an overlay screen: steps back to the lobby or table it was opened from, else goes to the lobby. */
export function backToLobby() {
  const from = (history.state as { from?: string } | null)?.from
  if (from === '/' || from?.startsWith('/t/')) history.back()
  else go({ screen: 'lobby' }, 'replace')
}
