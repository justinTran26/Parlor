import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import type { GameAction, GameId } from '../shared/actions'
import { menuGames, menuItem } from '../shared/games/menu'
import { IMPOSTER_CATEGORIES } from '../shared/games/imposter-words'
import { TRIVIA_COUNTS, TRIVIA_LEVELS, TRIVIA_TOPICS, type Count, type Level, type TopicId } from '../shared/games/trivia-topics'
import { STACKS, STARTING_CHIPS, startingStack } from '../shared/games/poker'
import { teamName } from '../shared/games/signal'
import type { TriviaView } from '../shared/games/trivia'
import type { ClientMessage, Pace, RoomView, ServerMessage, TablePeek } from '../shared/protocol'
import { Board, ChangeGame, SOLITAIRE_UNDO, TableScore, useHeldMove } from './boards'
import { cue, resumeOnGesture, setMood, setMusic, setSong, setSound, setVolume, useFeel } from './feel'
import { GameMark } from './marks'
import { describeEnd, forgetLast, lastGame, noteFor, remember } from './records'
import { backToLobby, go, slugFor, useRoute, type Route } from './route'
import { PALETTES, setMotion, setPalette, setTheme, useMotion, usePalette, useTheme, type Motion, type ThemeChoice } from './theme'
import { hideInstallCard, openInstall, useInstall } from './install'
import { moodOf } from './mood'
import { PassPlay, UltimateHere } from './passplay'
import { ReactButton, ReactLayer } from './reacts'
import { BackButton, CodeInput, Dialog, DialogClose, Reveal, SoundToggle } from './ui'
import { foldAway, reduced } from './fx'

const NEXT = JSON.stringify({ type: 'action', action: { type: 'continue' } })
const TOKEN = 'parlor-token'
const NAME = 'parlor-name'
/** Deal and Join give up after this long without an answer, so the button never hangs. */
const ANSWER_MS = 8000
/** The last finished game this tab has added to your record. */
const REMEMBERED = 'parlor-remembered'
/** A refusal this soon after a repeated tap is about the repeat, which nobody meant. */
const REPEAT_MS = 1500
/** The page checks the table is still there this often, and after every move. */
const CHECK_MS = 10_000
/** No answer to a check for this long means the connection is dead, whatever the browser says. */
const SILENCE_MS = 5000
/** How long your friends wait on you before you hear about it again. */
const NUDGE_MS = 20_000
/** Reconnect attempts at a table before showing Rejoin. The seat is kept either way. */
const RECONNECTS = 6
/** Games played with a deck say "Deal"; the rest say "Start". */
const CARD_GAMES: ReadonlySet<GameId> = new Set(['president', 'poker', 'solitaire', 'rummy', 'cascade'])

function socketUrl() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
  return `${protocol}://${location.host}/api/ws`
}

/** Leaves a seat the page no longer has a socket for, so it does not hold up the table. */
/** How far into a table's chat you have read, kept on this device so a reload or a new tab doesn't bring back old news. */
const SEEN = 'parlor-chat-seen'
function readSeen(): { code: string; id: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(SEEN) ?? 'null') as { code: string; id: number } | null
    return saved && typeof saved.code === 'string' && typeof saved.id === 'number' ? saved : { code: '', id: 0 }
  } catch {
    return { code: '', id: 0 }
  }
}
function saveSeen(seen: { code: string; id: number }) {
  try {
    localStorage.setItem(SEEN, JSON.stringify(seen))
  } catch {
    // Private mode: it lasts for this visit.
  }
  return seen
}

const SAT_AT = 'parlor-sat-at'
function readSatAt() {
  try {
    return new Set<string>(JSON.parse(sessionStorage.getItem(SAT_AT) ?? '[]') as string[])
  } catch {
    return new Set<string>()
  }
}
function saveSatAt(codes: Set<string>) {
  try {
    sessionStorage.setItem(SAT_AT, JSON.stringify([...codes].slice(-20)))
  } catch {
    // Private mode: it lasts for this visit.
  }
}

/** Asks the server whether a code has a seat for you, on a socket of its own, without sitting down. */
function peek(code: string, name: string): Promise<{ error: string | null; table?: TablePeek }> {
  return new Promise((resolve) => {
    const ws = new WebSocket(socketUrl())
    const done = (error: string | null, table?: TablePeek) => {
      window.clearTimeout(stop)
      ws.onclose = null
      ws.close()
      resolve({ error, table })
    }
    const stop = window.setTimeout(() => done('The server didn’t answer. Try again.'), ANSWER_MS)
    ws.onopen = () => ws.send(JSON.stringify({ type: 'peek', code, name } satisfies ClientMessage))
    ws.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as ServerMessage
      if (message.type === 'peeked') done(message.error, message.table)
    }
    ws.onclose = () => done('Could not reach the table.')
  })
}

function farewell(token: string) {
  const ws = new WebSocket(socketUrl())
  const stop = window.setTimeout(() => ws.close(), ANSWER_MS)
  ws.onopen = () => ws.send(JSON.stringify({ type: 'resume', token } satisfies ClientMessage))
  ws.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as ServerMessage
    if (message.type === 'view') ws.send(JSON.stringify({ type: 'leave' } satisfies ClientMessage))
    if (message.type === 'left' || message.type === 'error') {
      window.clearTimeout(stop)
      ws.close()
    }
  }
}

function titleFor(route: Route, view: RoomView | null, move: { text: string; yours: boolean }) {
  if (route.screen === 'setup') return `${menuItem(route.game).name} at Parlor`
  // In another tab, the title is the only thing that can tell you it's your turn.
  if (route.screen === 'table' && view) return move.yours ? `${move.text}, ${view.gameName}` : `${view.gameName}, table ${view.code}`
  if (route.screen === 'join') return `Join table ${route.code}`
  if (route.screen === 'missing') return 'Page not found'
  return 'Parlor'
}

export function App() {
  const route = useRoute()
  const routeRef = useRef(route)
  routeRef.current = route
  const socket = useRef<WebSocket | null>(null)
  const atTable = useRef(false)
  const pending = useRef<ClientMessage[]>([])
  /** The table has answered on this socket. Until it does, moves wait their turn. */
  const ready = useRef(false)
  /** The table as last shown, and the last move sent from it, until the table answers that move. */
  const shownTable = useRef('')
  const unsure = useRef<{ message: ClientMessage; table: string } | null>(null)
  const silence = useRef<number | undefined>(undefined)
  /** The seat this page sits in, so another tab leaving or joining a table doesn't touch it. */
  const seat = useRef<string | null>(null)
  /** The last action sent, and whether it was a second tap on the same thing. */
  const lastSent = useRef({ text: '', at: 0, repeat: false })
  const retry = useRef(0)
  const dealingLock = useRef(false)
  const answerTimer = useRef<number | undefined>(undefined)
  /** Tables this page has sat at. Their addresses lead back to the lobby, never to an invite. */
  // Tables you've sat at in this tab, kept through a reload, so Back to one you left goes to the lobby.
  const satAt = useRef(readSatAt())
  const [view, setView] = useState<RoomView | null>(null)
  const [name, setName] = useState(() => localStorage.getItem(NAME)?.trim() ?? '')
  const [nameDraft, setNameDraft] = useState('')
  const [nameError, setNameError] = useState('')
  const [editingName, setEditingName] = useState(false)
  const [dealing, setDealing] = useState(false)
  const [resuming, setResuming] = useState(() => Boolean(localStorage.getItem(TOKEN)))
  const [code, setCode] = useState(() => (route.screen === 'join' ? route.code : ''))
  const [codeError, setCodeError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [offline, setOffline] = useState(false)
  const [failed, setFailed] = useState<'deal' | 'join' | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [restarting, setRestarting] = useState(false)
  /** Picking another game for the table you're at, and whether it goes on that table or a new one. */
  const [changing, setChanging] = useState(false)
  const [keepTable, setKeepTable] = useState(true)
  const [draft, setDraft] = useState('')
  const [talking, setTalking] = useState(false)
  const [chatLeaving, setChatLeaving] = useState(false)
  const [seen, setSeen] = useState(() => readSeen())
  /** A table closing says why on the lobby it sends you to: the move there must not clear it. */
  const keepError = useRef(false)
  const [chatTab, setChatTab] = useState<'chat' | undefined>(undefined)
  const [copied, setCopied] = useState(false)
  const [seats, setSeats] = useState(2)
  const [bots, setBots] = useState(true)
  /** Imposter passed round the table, or Ultimate taken in turns, on this one phone. */
  const [phone, setPhone] = useState(false)
  const [names, setNames] = useState<string[]>([])
  const [passing, setPassing] = useState<{ game: GameId; names: string[]; category: string } | null>(null)
  const [role, setRole] = useState<'lead' | 'guess'>('lead')
  const [category, setCategory] = useState(IMPOSTER_CATEGORIES[0].id)
  /** Trivia's topics. None picked means all of them. */
  const [topics, setTopics] = useState<TopicId[]>([])
  const [level, setLevel] = useState<Level>('hard')
  const [count, setCount] = useState<Count>(10)
  const categoryFor = (game: GameId) => (game === 'blank' ? category : game === 'trivia' ? [level, count, ...topics].join(',') : undefined)
  // Poker's starting stack, remembered for the next table you open.
  const [chips, setChipsState] = useState(() => {
    try {
      return startingStack(Number(localStorage.getItem(CHIPS_KEY)))
    } catch {
      return STARTING_CHIPS
    }
  })
  const setChips = (next: number) => {
    setChipsState(next)
    try {
      localStorage.setItem(CHIPS_KEY, String(next))
    } catch {
      // Private mode: it lasts for this visit.
    }
  }
  // How quickly the bots play at a table you open, remembered for next time.
  const [pace, setPaceState] = useState<Pace>(() => {
    try {
      const saved = localStorage.getItem(PACE_KEY)
      return saved === 'relaxed' || saved === 'quick' ? saved : 'normal'
    } catch {
      return 'normal'
    }
  })
  const setPace = (next: Pace) => {
    setPaceState(next)
    // A table you opened picks the new speed up straight away.
    if (view?.canRestart) send({ type: 'pace', pace: next })
    try {
      localStorage.setItem(PACE_KEY, next)
    } catch {
      // Private mode: it lasts for this visit.
    }
  }
  const [last, setLast] = useState(lastGame)
  const [joinSheet, setJoinSheet] = useState(false)
  const [settings, setSettings] = useState(false)
  // Add to Home Screen: opened from the lobby card, Settings, or the ask after a first win.
  const [installing, setInstalling] = useState(false)
  useEffect(() => {
    const open = () => setInstalling(true)
    window.addEventListener('parlor:install', open)
    return () => window.removeEventListener('parlor:install', open)
  }, [])
  const installSheet = installing && <InstallSheet onClose={() => setInstalling(false)} />

  function dropTable(message: string) {
    atTable.current = false
    pending.current = []
    unsure.current = null
    retry.current = 0
    localStorage.removeItem(TOKEN)
    setView(null)
    setTalking(false)
    setOffline(false)
    setNotice('')
    setResuming(false)
    settle()
    setError(message)
    if (routeRef.current.screen === 'table') {
      keepError.current = true
      go({ screen: 'lobby' }, 'replace')
    }
  }

  /** Ends a Deal or Join wait, whether it worked or not. */
  function settle(failure: 'deal' | 'join' | null = null) {
    window.clearTimeout(answerTimer.current)
    answerTimer.current = undefined
    dealingLock.current = false
    setDealing(false)
    setFailed(failure)
  }

  function awaitAnswer(kind: 'deal' | 'join') {
    window.clearTimeout(answerTimer.current)
    answerTimer.current = window.setTimeout(() => {
      const ws = socket.current
      socket.current = null
      ws?.close()
      settle(kind)
      setError('The server didn’t answer. Try again.')
    }, ANSWER_MS)
  }

  function rejoin() {
    const token = localStorage.getItem(TOKEN)
    if (!token) {
      dropTable('Lost the connection. Start a new game.')
      return
    }
    retry.current = 0
    setOffline(false)
    if (atTable.current) setNotice('Reconnecting')
    connect({ type: 'resume', token }, atTable.current)
  }

  /**
   * Asks the table for a sign of life. A connection can die without the browser noticing, and
   * then the table looks fine but nothing you tap gets there. No answer means start a new one.
   */
  function check() {
    const ws = socket.current
    if (!ws || ws.readyState !== WebSocket.OPEN || !ready.current) return
    ws.send(JSON.stringify({ type: 'ping', hidden: document.visibilityState === 'hidden' } satisfies ClientMessage))
    if (silence.current !== undefined) return
    silence.current = window.setTimeout(() => {
      silence.current = undefined
      if (socket.current === ws) giveUp(ws)
    }, SILENCE_MS)
  }

  /** Treats a socket as closed now, without waiting for the browser to agree. */
  function giveUp(ws: WebSocket) {
    ws.onclose?.(new CloseEvent('close'))
    ws.close()
  }

  function send(message: ClientMessage) {
    const ws = socket.current
    if (ws && ws.readyState === WebSocket.OPEN && ready.current) {
      if (message.type === 'action') {
        unsure.current = { message, table: shownTable.current }
        const text = JSON.stringify(message)
        const now = Date.now()
        lastSent.current = { text, at: now, repeat: text === lastSent.current.text && now - lastSent.current.at < REPEAT_MS }
      }
      ws.send(JSON.stringify(message))
      check()
      return
    }
    // Tapping again while the connection comes back is one move, not two.
    const text = JSON.stringify(message)
    const answers = (item: ClientMessage) => item.type === 'action' && item.action.type === 'answer'
    // Changing your mind before the answer has gone anywhere is allowed: the last tap is the one that counts.
    if (answers(message)) pending.current = pending.current.filter((item) => !answers(item))
    if (!pending.current.some((item) => JSON.stringify(item) === text)) pending.current.push(message)
    const token = localStorage.getItem(TOKEN)
    if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) return
    if (!token) {
      dropTable('Lost the connection. Start a new game.')
      return
    }
    setOffline(false)
    setNotice('Reconnecting')
    connect({ type: 'resume', token }, true)
  }

  /** Puts the address in step with the table the server just sent. */
  function arrive(next: RoomView, asked: boolean) {
    const current = routeRef.current
    const table: Route = { screen: 'table', code: next.code }
    // The sheet or invite that led here is done; Back from the table goes to the lobby.
    if (asked) return go(table, current.screen === 'join' || current.screen === 'setup' ? 'replace' : 'push')
    else if (current.screen === 'join' && current.code === next.code) go(table, 'replace')
    // A table link for a room you do not sit at becomes an invite to it.
    else if (current.screen === 'table' && current.code !== next.code) go({ screen: 'join', code: current.code }, 'replace')
  }

  function connect(first: ClientMessage, keepPending = false) {
    if (!keepPending) pending.current = []
    const previous = socket.current
    socket.current = null
    previous?.close()
    const ws = new WebSocket(socketUrl())
    socket.current = ws
    ready.current = false
    seat.current = first.type === 'resume' ? first.token : null
    window.clearTimeout(silence.current)
    silence.current = undefined
    let opened = false
    // A resume at page load is quiet: if the old seat is gone, the player just sees the lobby.
    // Once the table answers, errors on this socket are shown like any other.
    let background = first.type === 'resume' && !keepPending
    ws.onopen = () => {
      opened = true
      ws.send(JSON.stringify(first))
    }
    // Coming back to a seat is tried again if nothing answers. Deal and Join have their own wait.
    if (first.type === 'resume') {
      window.setTimeout(() => {
        if (socket.current === ws && !ready.current) giveUp(ws)
      }, ANSWER_MS)
    }
    ws.onmessage = (event) => {
      if (socket.current !== ws) return
      window.clearTimeout(silence.current)
      silence.current = undefined
      const message = JSON.parse(String(event.data)) as ServerMessage
      if (message.type === 'hello') {
        seat.current = message.token
        localStorage.setItem(TOKEN, message.token)
      }
      if (message.type === 'view') {
        const arrived = !atTable.current
        const asked = dealingLock.current
        atTable.current = true
        retry.current = 0
        background = false
        setView(message.view)
        satAt.current.add(message.view.code)
        saveSatAt(satAt.current)
        setResuming(false)
        setNotice('')
        setOffline(false)
        if (arrived) {
          setError('')
          // The sheet keeps saying "Shuffling" until the table has taken its place, so its last
          // frame never flips back to Deal on the way out.
          const there = arrive(message.view, asked)
          if (there) there.then(() => settle())
          else settle()
        } else settle()
        const back = !ready.current
        ready.current = true
        // Poker's countdown to the next blinds ticks by itself; it isn't a change to the table.
        shownTable.current = JSON.stringify(message.view.table, (key, value) => (key === 'blindsLeft' ? undefined : value))
        // A move the old connection may have lost. If the table hasn't changed since, it never
        // arrived, so it goes again; if it has, the player can see where things stand.
        // A quiz changes under you all the time, but its moves say which question they are for.
        const again = unsure.current
        const same = again !== null && (quizUnheard(again.message, message.view.table) ?? again.table === shownTable.current)
        if (back || !same) unsure.current = null
        const queued = pending.current.splice(0)
        if (again && back && same && queued.length === 0) queued.push(again.message)
        for (const next of queued) send(next)
      }
      if (message.type === 'error') {
        unsure.current = null
        // Two taps on one button, or two people dealing the next hand at once: the first did it.
        const sent = lastSent.current
        if (Date.now() - sent.at < REPEAT_MS && (sent.repeat || sent.text === NEXT) && ready.current) return
        const lost = message.message.includes('gone')
        // The table is there but couldn't seat us just now (it was busy, say). The seat is still
        // ours, so keep it and try again.
        const unseated = first.type === 'resume' && !ready.current
        if (!lost && (unseated || message.message.includes('at a table first'))) {
          giveUp(ws)
          return
        }
        pending.current = []
        if (lost && (atTable.current || !background)) dropTable(message.message)
        else if (lost) {
          localStorage.removeItem(TOKEN)
          setResuming(false)
        } else if (!background) {
          // The table answered, so Retry would get the same answer. Only a timeout or a lost
          // connection offers Retry.
          if (dealingLock.current) settle()
          if (first.type === 'join' && !atTable.current) setCodeError(message.message)
          else setError(message.message)
          cue('error')
        }
      }
      if (message.type === 'left') {
        atTable.current = false
        pending.current = []
        unsure.current = null
        if (localStorage.getItem(TOKEN) === seat.current) localStorage.removeItem(TOKEN)
        setView(null)
        setTalking(false)
        if (routeRef.current.screen === 'table') {
          keepError.current = true
          go({ screen: 'lobby' }, 'replace')
        }
      }
    }
    ws.onclose = () => {
      if (socket.current !== ws) return
      socket.current = null
      ready.current = false
      window.clearTimeout(silence.current)
      silence.current = undefined
      if (!atTable.current && !background) {
        if (!opened && retry.current < 1) {
          retry.current += 1
          window.setTimeout(() => {
            if (socket.current) return
            connect(first, keepPending)
          }, 400)
          return
        }
        if (dealingLock.current) settle(first.type === 'join' ? 'join' : 'deal')
        setError('Could not reach the table.')
        return
      }
      const token = localStorage.getItem(TOKEN)
      if (!token) {
        if (background) setResuming(false)
        else dropTable('The connection dropped.')
        return
      }
      // Whether at the table or on the way back to it after a reload, only the table saying the
      // seat is gone gives it up. A connection that won't open just gets another try.
      retry.current += 1
      if (retry.current > RECONNECTS) {
        // Keep the token: the seat waits on the server, and a bot covers it after a minute.
        setNotice('')
        setOffline(true)
        return
      }
      if (atTable.current) setNotice('Reconnecting')
      window.setTimeout(() => {
        if (socket.current || localStorage.getItem(TOKEN) !== token) return
        connect({ type: 'resume', token }, atTable.current)
      }, Math.min(3000, 400 * retry.current))
    }
  }

  useEffect(() => {
    // Wait a tick: React's dev double-mount would otherwise close a socket mid-handshake.
    const start = window.setTimeout(() => {
      const token = localStorage.getItem(TOKEN)
      if (token) connect({ type: 'resume', token })
    })
    resumeOnGesture()
    return () => {
      window.clearTimeout(start)
      const ws = socket.current
      socket.current = null
      ws?.close()
    }
  }, [])

  useEffect(() => {
    const beat = window.setInterval(check, CHECK_MS)
    return () => window.clearInterval(beat)
  }, [])

  // Back online, or back to this tab: try the seat again instead of waiting for a tap.
  useEffect(() => {
    function wake() {
      // Leaving for another app or tab tells the table this page is about to slow down.
      if (socket.current) return check()
      if (document.visibilityState !== 'visible') return
      if (atTable.current || (resuming && localStorage.getItem(TOKEN))) rejoin()
    }
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  })

  // Table errors ("Wait for your turn.") stay long enough to read, then clear. A note that
  // followed you back to the lobby (a table that packed up) gets a little longer.
  useEffect(() => {
    if (!error || (route.screen !== 'table' && route.screen !== 'lobby')) return
    const timer = window.setTimeout(() => setError(''), route.screen === 'table' ? 4000 : 8000)
    return () => window.clearTimeout(timer)
  }, [error, route.screen])

  // A note about the last deal ("Too close to Strike") doesn't follow you into a new one.
  useEffect(() => {
    if (view) setError('')
  }, [view?.code, view?.deal])

  // Each screen starts clean: no stale errors, closed forms, and fresh setup choices.
  const screenKey = route.screen === 'setup' ? `setup:${route.game}` : route.screen === 'join' ? `join:${route.code}` : route.screen
  useEffect(() => {
    if (route.screen !== 'table') {
      if (keepError.current) keepError.current = false
      else setError('')
    }
    if (route.screen === 'lobby') setLast(lastGame())
    setJoinSheet(false)
    setChanging(false)
    setLeaving(false)
    setRestarting(false)
    setCodeError('')
    setEditingName(false)
    setNameError('')
    // The code boxes start empty in the lobby, and hold the code only on an invite.
    setCode(route.screen === 'join' ? route.code : '')
    if (route.screen === 'setup') {
      setKeepTable(true)
      setSeats(Math.max(menuItem(route.game).min, Math.min(menuItem(route.game).max, company.length + 1)))
      setBots(true)
      setPhone(false)
      setRole('lead')
      setCategory(IMPOSTER_CATEGORIES[0].id)
    }
  }, [screenKey])

  // The table hears when you go to look at the lobby and when you are back, so the others know,
  // and a bot covers you if you are gone for more than a minute.
  const atIt = route.screen === 'table' && view?.code === route.code
  const steppedOut = view?.players.find((player) => player.id === view.youId)?.out ?? false
  useEffect(() => {
    if (!view || offline || dealing || steppedOut === !atIt) return
    send({ type: 'out', out: !atIt })
    // Only when you move: two tabs at one table must not keep answering each other.
  }, [view?.code, atIt, offline, dealing])

  // A table address with no seat behind it becomes an invite once we know there is no seat.
  // An address for a table you just left goes to the lobby; one you never sat at is an invite.
  useEffect(() => {
    if (route.screen !== 'table' || view || resuming || dealing) return
    go(satAt.current.has(route.code) ? { screen: 'lobby' } : { screen: 'join', code: route.code }, 'replace')
  }, [route, view, resuming, dealing])

  // When a game ends, remember how it went for you, for the lobby's "Last time" line.
  // Kept with the page, so a refresh on the last screen doesn't count the same win again.
  const remembered = useRef(sessionStorage.getItem(REMEMBERED) ?? '')
  useEffect(() => {
    if (!view?.table) return
    const you = view.players.find((player) => player.id === view.youId)
    const end = describeEnd(view.table as Record<string, unknown>, view.youId, you?.name ?? '')
    const table = view.table as { round?: number; handNo?: number }
    // A game under way clears the note, so a rematch with the same result still counts.
    if (!end) {
      remembered.current = ''
      sessionStorage.removeItem(REMEMBERED)
      return
    }
    const key = `${view.code}:${view.deal}:${table.round ?? table.handNo ?? ''}:${end.line}`
    if (remembered.current !== key) {
      remembered.current = key
      sessionStorage.setItem(REMEMBERED, key)
      remember(view.game, end)
    }
  }, [view])

  // While a card is in the air the board still shows the turn it came from; the header agrees.
  const held = useHeldMove()
  const move = view ? (view.status === 'playing' && held) || moveLine(view) : { text: '', yours: false }
  useEffect(() => {
    document.title = titleFor(route, view, move)
  }, [route, view?.code, view?.game, move.text, move.yours])
  // The table you had when the sheet opened: once Deal sits you at a new one, the sheet closes
  // without warning that dealing leaves it.
  const tableAtSheet = useRef<string | null>(null)
  if (route.screen !== 'setup') tableAtSheet.current = view?.code ?? null
  const wasYours = useRef(false)
  useEffect(() => {
    // President sounds your turn itself, once the card before it has landed.
    if (move.yours && !wasYours.current && route.screen === 'table' && view?.game !== 'president') cue('turn')
    wasYours.current = move.yours
  }, [move.yours, route.screen])

  // The music follows how close the game is.
  const mood = route.screen === 'table' && view && view.code === route.code ? moodOf(view) : 0
  useEffect(() => setMood(mood), [mood])

  function commitName(event: FormEvent) {
    event.preventDefault()
    const next = nameDraft.replace(/\s+/g, ' ').trim()
    if (!next) {
      setNameError('Enter a name first.')
      cue('error')
      return
    }
    localStorage.setItem(NAME, next)
    setName(next)
    setEditingName(false)
    setNameError('')
    return next
  }

  // The other people at your table, and whether the game being set up can go on that table.
  const company = view ? view.players.filter((player) => !player.bot && player.id !== view.youId).map((player) => player.name) : []
  const setupGame = route.screen === 'setup' ? menuItem(route.game) : null
  const canKeep = Boolean(view && setupGame && setupGame.max > 1 && view.isHost && (company.length > 0 || view.status === 'lobby'))
  const tooMany = setupGame !== null && company.length + 1 > setupGame.max
  const keeping = canKeep && !tooMany && keepTable

  function deal() {
    if (route.screen !== 'setup' || dealingLock.current) return
    const setup = route.game
    if (keeping && view) {
      cue('shuffle')
      send({ type: 'setup', game: setup, seats, category: categoryFor(setup), chips: setup === 'poker' ? chips : undefined })
      go({ screen: 'table', code: view.code }, 'replace')
      return
    }
    if (ONE_PHONE.has(setup) && phone) {
      // A field shows your name until you change it; one left empty plays as its placeholder.
      const seated = Array.from({ length: seats }, (_, index) => (index === 0 ? names[0] ?? name : names[index])?.replace(/\s+/g, ' ').trim() || `Player ${index + 1}`)
        .map((each) => each.charAt(0).toUpperCase() + each.slice(1))
      cue('shuffle')
      setPassing({ game: setup, names: uniqueNames(seated), category })
      return
    }
    if (view) leaveTable()
    retry.current = 0
    dealingLock.current = true
    setDealing(true)
    setFailed(null)
    setError('')
    awaitAnswer('deal')
    cue('shuffle')
    const game = menuItem(setup)
    connect({
      type: 'create',
      name: name.trim(),
      game: setup,
      seats,
      bots: game.max === 1 ? true : bots,
      category: categoryFor(setup),
      chips: setup === 'poker' ? chips : undefined,
      role: setup === 'signal' && bots ? role : undefined,
      pace,
    })
  }

  function join(nextCode = code, asName = name) {
    if (dealingLock.current) return
    if (nextCode.length !== 4) {
      setCodeError('Codes are four characters.')
      cue('error')
      return
    }
    const wanted = nextCode.toUpperCase()
    if (view && view.code === wanted) {
      // That's the table you're already at.
      setJoinSheet(false)
      go({ screen: 'table', code: view.code })
      return
    }
    dealingLock.current = true
    setDealing(true)
    setFailed(null)
    setError('')
    setCodeError('')
    const sitDown = () => {
      if (view) leaveTable()
      retry.current = 0
      dealingLock.current = true
      setDealing(true)
      awaitAnswer('join')
      connect({ type: 'join', name: asName.trim(), code: wanted })
    }
    if (!view) {
      sitDown()
      return
    }
    // You're at a table: make sure the code has a seat before giving yours up.
    peek(wanted, asName.trim()).then(({ error: problem }) => {
      if (problem) {
        settle()
        setCodeError(problem)
        cue('error')
        return
      }
      sitDown()
    })
  }

  /**
   * Gives up the seat. The socket is detached before `leave` goes out, so the server's late
   * `left` reply cannot undo whatever the player taps next.
   */
  function leaveTable() {
    atTable.current = false
    pending.current = []
    unsure.current = null
    retry.current = 0
    const ws = socket.current
    socket.current = null
    const token = localStorage.getItem(TOKEN)
    localStorage.removeItem(TOKEN)
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'leave' } satisfies ClientMessage))
      ws.close()
    } else {
      ws?.close()
      if (token) farewell(token)
    }
    setTalking(false)
    setOffline(false)
    setNotice('')
    setLeaving(false)
    settle()
    setView(null)
  }

  /** Giving up the seat asks first, unless there is nothing left to lose. */
  function askToLeave() {
    if (view && company.length === 0 && gameOver(view)) confirmLeave()
    else setLeaving(true)
  }

  /** To the lobby with the seat kept. Your own finished game has nothing to come back to. */
  function toLobby() {
    if (view && company.length === 0 && gameOver(view)) return confirmLeave()
    go({ screen: 'lobby' })
  }

  const confirmLeave = useCallback(() => {
    leaveTable()
    setError('')
    if (routeRef.current.screen === 'table') go({ screen: 'lobby' }, 'replace')
  }, [])

  async function share(room: string) {
    const link = `${location.origin}/join/${room}`
    const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> }
    try {
      if (nav.share && matchMedia('(pointer: coarse)').matches) {
        await nav.share({ title: 'Join my Parlor table', text: `Table ${room}`, url: link })
        return
      }
      await navigator.clipboard.writeText(link)
      cue('pop')
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Dismissed share sheets land here too; nothing to report.
    }
  }

  // Each game has its own song; everywhere else plays the lobby's.
  const playing = route.screen === 'table' && view && view.code === route.code ? view.game : 'lobby'
  useEffect(() => setSong(playing), [playing])

  // Only people talking counts as new; seats filling and games starting don't.
  const yourName = view?.players.find((player) => player.id === view.youId)?.name
  // Someone new in the waiting room gets a brief wash of brass on their row.
  const known = useRef<{ code: string; ids: Set<string> }>({ code: '', ids: new Set() })
  const [arrivals, setArrivals] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!view) return
    const ids = view.players.map((player) => player.id)
    const before = known.current
    known.current = { code: view.code, ids: new Set(ids) }
    if (before.code !== view.code) return
    const fresh = ids.filter((id) => !before.ids.has(id) && id !== view.youId)
    if (fresh.length === 0) return
    setArrivals(new Set(fresh))
    const timer = window.setTimeout(() => setArrivals(new Set()), 1400)
    return () => window.clearTimeout(timer)
  }, [view?.players.map((player) => player.id).join()])

  // Comings and goings at the table show for a moment over the felt, not only in the chat.
  // An invite looks the table up first, so it can say whose table it is and which game.
  const [invitation, setInvitation] = useState<{ code: string; table?: TablePeek; error: string | null } | null>(null)
  const inviteCode = route.screen === 'join' ? route.code : null
  useEffect(() => {
    if (!inviteCode) return
    let live = true
    peek(inviteCode, name.trim()).then((answer) => {
      if (!live) return
      setInvitation({ code: inviteCode, ...answer })
      // A full or finished table says so before you try to sit.
      if (answer.error) setCodeError(answer.error)
    })
    return () => {
      live = false
    }
  }, [inviteCode])
  const invitedTo = invitation && invitation.code === inviteCode ? invitation : null

  // Friends are waiting and nothing has happened for a while: one more word that it's you.
  const [nudged, setNudged] = useState(false)
  const waitedOn = move.yours && atIt && company.length > 0 && view?.game !== 'trivia'
  useEffect(() => {
    setNudged(false)
    if (!waitedOn) return
    const timer = window.setTimeout(() => {
      setNudged(true)
      cue('nudge')
    }, NUDGE_MS)
    return () => window.clearTimeout(timer)
  }, [waitedOn, view?.table])

  const [reacting, setReacting] = useState(false)
  const [heads, setHeads] = useState<{ id: number; text: string } | null>(null)
  const headsSeen = useRef<{ code: string; id: number }>({ code: '', id: 0 })
  useEffect(() => {
    if (!view) return
    const last = view.chat.at(-1)?.id ?? 0
    const before = headsSeen.current
    headsSeen.current = { code: view.code, id: last }
    // Lines from before you sat down (or from a reload) are old news.
    if (before.code !== view.code) return
    const you = view.players.find((player) => player.id === view.youId)?.name
    const news = view.chat.filter((line) => line.id > before.id && line.system && COMINGS.test(line.text) && !(you && line.text.startsWith(`${you} `))).at(-1)
    if (!news) return
    cue('pop')
    // In the waiting room the list of people already shows who sat down.
    if (view.status !== 'playing' && !SWITCHED.test(news.text)) return
    setHeads(news)
    const timer = window.setTimeout(() => setHeads((current) => (current?.id === news.id ? null : current)), 4500)
    return () => window.clearTimeout(timer)
  }, [view?.chat.at(-1)?.id, view?.code])

  const unread = view ? view.chat.filter((line) => line.id > (seen.code === view.code ? seen.id : 0) && !line.system && line.name !== yourName).length : 0
  const solo = view ? menuItem(view.game).max === 1 : false

  function markRead() {
    if (view) setSeen(saveSeen({ code: view.code, id: view.chat.at(-1)?.id ?? 0 }))
  }

  function openChat() {
    setChatTab(unread > 0 ? 'chat' : undefined)
    markRead()
    setTalking(true)
  }

  // Whatever arrived while the chat was open has been read. The sheet slides down, then goes.
  function closeChat() {
    markRead()
    if (chatLeaving) return
    setChatLeaving(true)
    window.setTimeout(() => {
      setTalking(false)
      setChatLeaving(false)
    }, reduced() ? 0 : 200)
  }

  const leaveDialog = leaving && view && (
    <Dialog title="Leave this table?" onClose={() => setLeaving(false)}>
      <p>{leaveCopy(view)}</p>
      <div className="dialog-actions">
        <DialogClose className="btn" data-autofocus>Stay</DialogClose>
        <button className="btn danger" type="button" onClick={confirmLeave}>Leave table</button>
      </div>
    </Dialog>
  )

  const restartDialog = restarting && view?.canRestart && (
    <Dialog title="Restart the game?" onClose={() => setRestarting(false)}>
      <p>{restartCopy(view)}</p>
      <div className="dialog-actions">
        <DialogClose className="btn" data-autofocus>Keep playing</DialogClose>
        <button className="btn primary" type="button" onClick={() => { setRestarting(false); cue('shuffle'); send({ type: 'restart' }) }}>Restart</button>
      </div>
      {company.length > 0 && <button className="link restart-other" type="button" onClick={() => { setRestarting(false); setChanging(true) }}>Play a different game instead</button>}
    </Dialog>
  )

  const changeSheet = changing && view?.isHost && (
    <Sheet className="change-sheet" label="change-title" onClose={() => setChanging(false)}>
      <SheetHead id="change-title" mark={<GameMark id={view.game} />} title="Change the game" line={`Everyone stays at table ${view.code}.`} onClose={() => setChanging(false)} />
      <GameList group onPick={(game) => { cue('open'); go({ screen: 'setup', game }) }} />
    </Sheet>
  )

  if (passing) {
    // The fields keep what was typed, not the numbered names the game made from it.
    const exit = () => { setPassing(null); go({ screen: 'lobby' }, 'replace') }
    if (passing.game === 'ultimate') return <UltimateHere names={passing.names} onExit={exit} />
    return <PassPlay names={passing.names} category={passing.category} onExit={exit} />
  }

  if (route.screen === 'missing') {
    return (
      <main className="shell home">
        <header className="band">
          <span className="wordmark">Parlor</span>
        </header>
        <div className="missing">
          <p className="eyebrow">404</p>
          <h1 className="display">No table here.</h1>
          <p className="lede">Wrong link, or that game is over.</p>
          <button className="btn primary" type="button" onClick={() => go({ screen: 'lobby' })}>Back to the lobby</button>
        </div>
      </main>
    )
  }

  if (!name.trim()) {
    const invited = route.screen === 'join' ? route.code : null
    return (
      <main key="welcome" className="shell home welcome">
        <header className="band">
          <span className="wordmark">Parlor</span>
        </header>
        <form
          className="welcome-body"
          onSubmit={(event) => {
            const next = commitName(event)
            // From an invite, one tap names you and sits you down.
            if (next && invited && !invitedTo?.error) join(invited, next)
          }}
          noValidate
        >
          <h1 className="display">{invitedTo?.table ? `${invitedTo.table.host} saved you a seat.` : invited ? `A seat’s open at table ${invited}.` : 'Pull up a chair.'}</h1>
          <p className="lede">
            {invitedTo?.table
              ? inviteLine(invitedTo.table)
              : invitedTo?.error ?? 'Card and party games for a few friends. Bots fill any empty seats.'}
          </p>
          <label className="field-label" htmlFor="name">What should we call you?</label>
          <div className="inline-row">
            <input
              id="name"
              className={`field${nameError ? ' invalid shake' : ''}`}
              value={nameDraft}
              onChange={(event) => { setNameDraft(event.target.value); if (nameError) setNameError('') }}
              placeholder="Your name"
              autoComplete="nickname"
              maxLength={16}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? 'name-error' : undefined}
              autoFocus
            />
            <button className="btn primary" type="submit">Sit down</button>
          </div>
          {nameError && <p className="field-error" id="name-error" role="alert">{nameError}</p>}
          <div className="behind" aria-hidden="true">
            <GameList onPick={() => undefined} />
          </div>
        </form>
      </main>
    )
  }

  if (route.screen === 'table' && view && view.code === route.code) {
    return (
      <main className={`shell ${view.game}${solo ? ' solo' : ''}`} data-game={view.game}>
        <div className="table-col">
          <header className="bar">
            <BackButton label="Back to the lobby" onClick={toLobby} />
            <div className="bar-title">
              <strong>{view.gameName}</strong>
              <span className={move.yours && !offline ? (nudged ? 'yours nudged' : 'yours') : ''} aria-live="polite">{offline ? 'Reconnecting' : move.text}</span>
            </div>
            <div className="bar-end">
              {view.game === 'solitaire' && (view.table as { phase?: string } | null)?.phase === 'play' && (
                <button className="icon-btn" type="button" aria-label="Take back the last move" disabled={!(view.table as { canUndo?: boolean }).canUndo} onClick={() => window.dispatchEvent(new Event(SOLITAIRE_UNDO))}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></g></svg>
                </button>
              )}
              {/* Solitaire deals again from its own dock, so it has no second restart up here. */}
              {view.canRestart && view.game !== 'solitaire' && (
                <button className="icon-btn" type="button" aria-label="Restart the game" onClick={() => { cue('tap'); setRestarting(true) }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4.5v4h-4" /></g></svg>
                </button>
              )}
              <SoundToggle />
              {!solo && <ReactButton open={reacting} onOpen={setReacting} canReact={!offline && view.canReact !== false} onReact={(mark) => send({ type: 'react', mark })} />}
              {!solo && (
                <button className="icon-btn chat-toggle" type="button" onClick={openChat} aria-label={unread > 0 ? `Table, ${unread} new` : 'Table'}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
                  {unread > 0 && <i className="unread">{unread}</i>}
                </button>
              )}
            </div>
          </header>
          {/* Notes float over the top of the table, so nothing under your finger moves. */}
          <div className="toasts">
            {offline ? (
              <div className="toast notice" role="status">
                <span>Connection lost. Your seat is held, and a bot plays it after a minute.</span>
                <button className="link" type="button" onClick={rejoin}>Rejoin</button>
              </div>
            ) : notice ? (
              <p className="toast notice" role="status">{notice}</p>
            ) : heads ? (
              <p key={heads.id} className="toast notice" role="status">{heads.text}</p>
            ) : null}
            {error && <p className="toast" role="alert">{error}</p>}
          </div>
          {view.status === 'playing' && view.game !== 'ultimate' && view.game !== 'trivia' && <p className="upright">Turn your phone upright to see the whole table.</p>}
          {view.status === 'lobby' ? (
            <section className="lobby">
              <div className="invite">
                <p className="eyebrow">Table code</p>
                <div className="code-tiles" aria-label={`Code ${view.code.split('').join(' ')}`}>
                  {view.code.split('').map((letter, index) => <span key={index}>{letter}</span>)}
                </div>
                <button className="btn invite-btn" type="button" onClick={() => share(view.code)}>{copied ? '✓ Link copied' : SHARES ? 'Send the invite' : 'Copy invite link'}</button>
              </div>
              <div className="people">
                {view.players.map((player) => (
                  <div key={player.id} data-seat={player.id} className={`person${player.connected ? '' : ' off'}${player.id === view.youId ? ' you' : ''}${arrivals.has(player.id) ? ' arrived' : ''}`}>
                    <b>{player.name}</b>
                    <span className="person-tags">
                      {player.wins > 0 && <small className="tag wins">{player.wins === 1 ? '1 win' : `${player.wins} wins`}</small>}
                      {player.id === view.youId && <small className="tag">You</small>}
                      {player.bot && (
                        <button className="link quiet" type="button" aria-label={`Remove ${player.name}`} onClick={() => { cue('tap'); send({ type: 'unbot', target: player.id }) }}>
                          Remove
                        </button>
                      )}
                      {!player.connected ? <small className="tag">Away</small> : player.out && <small className="tag">In the lobby</small>}
                      {!player.connected && !player.bot && view.isHost && (
                        <button className="link quiet" type="button" aria-label={`Remove ${player.name}`} onClick={() => { cue('tap'); send({ type: 'unbot', target: player.id }) }}>
                          Remove
                        </button>
                      )}
                      {view.teams && <small className={`tag ${player.team === 'a' ? 'red' : 'blue'}`}>{teamName(player.team)}{player.lead ? ', gives clues' : ''}</small>}
                    </span>
                  </div>
                ))}
                {Array.from({ length: Math.max(0, view.wanted - view.players.length) }, (_, index) => (
                  <div key={`open-${index}`} className="person open">
                    <b>Open seat</b>
                    <button className="link" type="button" onClick={() => send({ type: 'bot' })}>Add a bot</button>
                  </div>
                ))}
              </div>
              {view.teams && <Teams view={view} send={send} />}
              <HowToPlay rules={view.rules} />
              {view.isHost && <button className="link change-game" type="button" onClick={() => { cue('open'); setChanging(true) }}>Change the game</button>}
              <p className="hint" aria-live="polite">{view.startHint}</p>
              <div className="dock">
                {view.players.length < view.wanted && (
                  <button className="btn" type="button" onClick={() => send({ type: 'fill' })}>Fill with bots</button>
                )}
                <button className="btn primary" type="button" disabled={!view.canStart && !enough(view)} onClick={() => send(view.canStart ? { type: 'start' } : { type: 'start', short: true })}>
                  {CARD_GAMES.has(view.game) ? 'Deal' : 'Start'}{!view.canStart && enough(view) ? ` with ${view.players.length}` : ''}
                </button>
              </div>
            </section>
          ) : (
            <section className={`play${offline ? ' stale' : ''}`} aria-busy={offline}>
              {!view.table && (
                <div className="sit-out">
                  <h2>You’re in from the next deal.</h2>
                  <p>{company.length > 0 ? `${listOf(company)} ${company.length > 1 ? 'are' : 'is'} mid-game.` : 'The others have gone.'} Your seat is kept.</p>
                  {view.canRestart && <button className="btn primary" type="button" onClick={() => { cue('shuffle'); send({ type: 'restart' }) }}>Deal a new game</button>}
                </div>
              )}
              {view.table && (
                <TableScore.Provider value={view}>
                <ChangeGame.Provider value={view.isHost && company.length > 0 ? () => { cue('open'); setChanging(true) } : null}>
                <Board
                  key={view.deal}
                  table={view.table}
                  players={view.players}
                  youId={view.youId}
                  onAction={(action: GameAction) => send({ type: 'action', action })}
                  onLobby={toLobby}
                />
                </ChangeGame.Provider>
                </TableScore.Provider>
              )}
            </section>
          )}
        </div>
        {!solo && (
          <aside className="side-chat" aria-label="Table">
            <ChatPanel view={view} draft={draft} setDraft={setDraft} send={send} />
          </aside>
        )}
        {talking && (
          <div className={`sheet${chatLeaving ? ' leaving' : ''}`} onClick={closeChat}>
            <ChatPanel view={view} draft={draft} setDraft={setDraft} send={send} onClose={closeChat} startOn={chatTab} />
          </div>
        )}
        {!solo && <ReactLayer view={view} />}
        {restartDialog}
        {changeSheet}
        {installSheet}
      </main>
    )
  }

  if (route.screen === 'table') {
    return (
      <main className="shell home waiting">
        {offline ? (
          <>
            <p className="lede" role="status">Can’t reach your table. Your seat is held.</p>
            <button className="btn primary" type="button" onClick={rejoin}>Try again</button>
            <button className="link" type="button" onClick={() => go({ screen: 'lobby' }, 'replace')}>Back to the lobby</button>
          </>
        ) : (
          <p className="lede" role="status">Finding your table</p>
        )}
      </main>
    )
  }

  // The lobby, an invite, or the lobby with a game's sheet open over it.
  const invite = route.screen === 'join' ? route.code : null
  // Sitting down anywhere else gives up the seat you have, invited or not.
  const elsewhere = view && view.code !== invite ? view : null
  const sheetGame = route.screen === 'setup' ? menuItem(route.game) : null
  const others = view ? view.players.filter((player) => player.id !== view.youId).map((player) => player.name) : []
  return (
    <main key="lobby" className="shell home lobby-shell">
      {/* The lobby scrolls inside the shell, so the sheets (fixed to the shell) always line up
          with the screen, however far down the list you were. */}
      <div className="home-scroll">
      <header className="band">
        <span className="wordmark">Parlor</span>
        <span className="band-end">
          {!editingName && (
            <button className="greeting" type="button" onClick={() => { setNameDraft(name); setEditingName(true); setNameError(''); cue('tap') }} aria-label={`${greeting(name)} Change your name`}>
              {greeting(name)}
            </button>
          )}
          <button className="icon-btn band-btn" type="button" aria-label="Settings" onClick={() => { cue('open'); setSettings(true) }}>
            {GEAR}
          </button>
        </span>
      </header>
      <Reveal open={editingName}>
        <form className="rename" onSubmit={commitName} onKeyDown={(event) => event.key === 'Escape' && setEditingName(false)} noValidate>
          <label className="field-label" htmlFor="rename">What should we call you?</label>
          <div className="inline-row">
            <input id="rename" className={`field${nameError ? ' invalid shake' : ''}`} value={nameDraft} maxLength={16} onChange={(event) => { setNameDraft(event.target.value); if (nameError) setNameError('') }} aria-invalid={Boolean(nameError)} autoFocus />
            <button className="btn primary" type="submit">Save</button>
            <button className="link quiet" type="button" onClick={() => { setEditingName(false); setNameError('') }}>Cancel</button>
          </div>
          {nameError && <p className="field-error" role="alert">{nameError}</p>}
        </form>
      </Reveal>
      <section className="lobby-body">
        <button className="join-btn" type="button" onClick={() => { cue('open'); setJoinSheet(true) }}>
          <span className="join-btn-mark" aria-hidden="true">{TICKET}</span>
          <span>Got a code from a friend?</span>
          <span className="join-btn-go">Join</span>
        </button>
        <InstallCard />
        {view ? (
          <div className="tag-card" data-game={view.game}>
            <p className="ticket-head">
              <span className="tag-mark"><GameMark id={view.game} /></span>
              Table {view.code}
            </p>
            <p className="lead-line">
              {view.status === 'lobby'
                ? `Your ${view.gameName} table is filling up.`
                : gameOver(view)
                  ? `Your ${view.gameName} game has wrapped up.`
                  : move.yours && others.length
                    ? `${others.length > 2 ? `${others.slice(0, 2).join(', ')} and the rest` : others.join(' and ')} ${others.length > 1 ? 'are' : 'is'} waiting on you.`
                    : `Your ${view.gameName} table is still going.`}
            </p>
            <div className="tag-foot">
              <span className="aside tag-status">
                <span>
                  {view.status === 'lobby' ? `${view.players.length} of ${view.wanted} seated` : move.yours ? `Your turn${detailFor(view)}` : move.text}
                </span>
                <button className="link quiet" type="button" onClick={askToLeave}>Leave</button>
              </span>
              <button className="btn primary" type="button" onClick={() => { cue('tap'); go({ screen: 'table', code: view.code }) }}>Back to it</button>
            </div>
          </div>
        ) : last ? (
          <div className="tag-card last" data-game={last.game}>
            <p className="ticket-head">Last time</p>
            <button className="icon-btn tag-close" type="button" aria-label="Dismiss" onClick={(event) => { cue('tap'); foldAway(event.currentTarget.closest('.tag-card'), () => { forgetLast(); setLast(null) }) }}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            </button>
            <p className="lead-line">{capitalize(last.line)}.</p>
            {last.nudge && <p className="aside">{last.nudge}</p>}
            <button className="btn primary tag-again" type="button" onClick={() => { cue('open'); go({ screen: 'setup', game: last.game }) }}>Deal me in again</button>
          </div>
        ) : null}
        {error && <p className="toast" role="alert">{error}</p>}
        <p className="menu-rule"><span>Games</span></p>
        <GameList onPick={(game) => { cue('open'); go({ screen: 'setup', game }) }} />
      </section>
      </div>
      {installSheet}
      {settings && <SettingsSheet pace={pace} onPace={setPace} name={name} onName={(next) => { localStorage.setItem(NAME, next); setName(next); setNameDraft(next); setEditingName(false); setNameError('') }} onClose={() => setSettings(false)} />}
      {(joinSheet || invite) && (
        <JoinSheet
          invited={invite}
          table={invitedTo?.table}
          closed={Boolean(invitedTo?.error)}
          onClose={() => {
            setJoinSheet(false)
            setCodeError('')
            if (!invite) setCode('')
            if (invite) backToLobby()
          }}
        >
          {elsewhere && <p className="aside">Sitting down leaves your {elsewhere.gameName} table.</p>}
          <form
            className="join-form"
            onSubmit={(event) => {
              event.preventDefault()
              join()
            }}
          >
            <CodeInput value={code} invalid={Boolean(codeError)} onChange={(next) => { setCode(next); setCodeError('') }} onComplete={invite ? undefined : (next) => join(next)} />
            {codeError && <p className="field-error" role="alert">{codeError}{failed === 'join' && <> <button className="link" type="button" onClick={() => join()}>Try again</button></>}</p>}
            <button className="btn primary deal-btn" type="submit" disabled={dealing || code.length !== 4} aria-busy={dealing}>{dealing ? 'Sitting down' : 'Sit down'}</button>
          </form>
        </JoinSheet>
      )}
      {sheetGame && !joinSheet && (
        <GameSheet
          game={sheetGame}
          onClose={backToLobby}
        >
          {canKeep && view && !dealing && (
            <div className="sheet-block">
              <p className="field-label">Which table?</p>
              <div className="choice" role="radiogroup" aria-label="Which table">
                <button className={`choice-btn${keeping ? ' on' : ''}`} type="button" role="radio" aria-checked={keeping} disabled={tooMany} onClick={() => { setKeepTable(true); setPhone(false) }}>
                  <strong>Your table, {view.code}</strong>
                  <small>{tooMany ? `${sheetGame.name} seats ${sheetGame.max}, and there are ${company.length + 1} of you` : company.length > 0 ? `${listOf(company)} ${company.length > 1 ? 'come' : 'comes'} along` : 'Same code, same link'}</small>
                </button>
                <button className={`choice-btn${keeping ? '' : ' on'}`} type="button" role="radio" aria-checked={!keeping} onClick={() => setKeepTable(false)}>
                  <strong>A new table</strong>
                  <small>You leave {view.code}</small>
                </button>
              </div>
              {keeping && view.status === 'playing' && !gameOver(view) && <p className="aside">This ends the {view.gameName} game for everyone.</p>}
            </div>
          )}
          {!canKeep && view && view.code === tableAtSheet.current && !dealing && !(ONE_PHONE.has(sheetGame.id) && phone) && (
            <p className="aside">
              {company.length > 0 && !view.isHost && `Only ${view.hostName} can change the game at table ${view.code}. `}Dealing here leaves your {view.gameName} table.
            </p>
          )}
          {!keeping && sheetGame.max > 1 && (
            <div className="sheet-block">
              <p className="field-label">Who’s playing?</p>
              <div className={`choice${ONE_PHONE.has(sheetGame.id) ? ' three' : ''}`} role="radiogroup" aria-label="Who’s playing">
                <button className={`choice-btn${bots && !phone ? ' on' : ''}`} type="button" role="radio" aria-checked={bots && !phone} onClick={() => { setBots(true); setPhone(false) }}>
                  <strong>Just me</strong>
                  <small>Bots take the other seats</small>
                </button>
                <button className={`choice-btn${!bots && !phone ? ' on' : ''}`} type="button" role="radio" aria-checked={!bots && !phone} onClick={() => { setBots(false); setPhone(false) }}>
                  <strong>Friends</strong>
                  <small>You get a link to send</small>
                </button>
                {ONE_PHONE.has(sheetGame.id) && (
                  <button className={`choice-btn${phone ? ' on' : ''}`} type="button" role="radio" aria-checked={phone} onClick={() => setPhone(true)}>
                    <strong>One phone</strong>
                    <small>{sheetGame.id === 'ultimate' ? 'Take turns on this one' : 'Pass it round and play out loud'}</small>
                  </button>
                )}
              </div>
            </div>
          )}
          {sheetGame.max > 1 && sheetGame.min !== sheetGame.max && (
            <div className="sheet-block seat-count">
              <p className="field-label" id="seat-label">Players</p>
              <div className="counts" role="radiogroup" aria-labelledby="seat-label">
                {Array.from({ length: sheetGame.max - sheetGame.min + 1 }, (_, index) => sheetGame.min + index).map((count) => (
                  <button key={count} className={`count${seats === count ? ' on' : ''}`} type="button" role="radio" aria-checked={seats === count} disabled={keeping && count <= company.length} onClick={() => setSeats(count)}>
                    {count}
                  </button>
                ))}
              </div>
            </div>
          )}
          {ONE_PHONE.has(sheetGame.id) && (
            <Reveal open={phone}>
            <div className="sheet-block">
              <p className="field-label">{sheetGame.id === 'ultimate' ? 'Names' : 'Names, in seating order'}</p>
              <div className="pass-names">
                {Array.from({ length: seats }, (_, index) => {
                  const field = (
                  <input
                    key={index}
                    className="field"
                    value={names[index] ?? (index === 0 ? name : '')}
                    maxLength={16}
                    placeholder={`Player ${index + 1}`}
                    aria-label={sheetGame.id === 'ultimate' ? `Player ${index + 1}, ${index === 0 ? 'X, goes first' : 'O'}` : `Player ${index + 1}`}
                    autoCapitalize="words"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint={index === seats - 1 ? 'done' : 'next'}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return
                      event.preventDefault()
                      const next = event.currentTarget.closest('.pass-names')?.querySelectorAll('input')[index + 1]
                      if (next instanceof HTMLInputElement) next.focus()
                      else event.currentTarget.blur()
                    }}
                    onChange={(event) => {
                      const next = [...names]
                      next[index] = event.target.value
                      setNames(next)
                    }}
                  />
                  )
                  // Ultimate: each name wears its mark, so who is X (and goes first) is plain.
                  if (sheetGame.id !== 'ultimate') return field
                  return (
                    <label key={index} className="pass-field">
                      <i className={`mark-badge ${index === 0 ? 'x' : 'o'}`} aria-hidden="true">{index === 0 ? 'X' : 'O'}</i>
                      {field}
                    </label>
                  )
                })}
              </div>
            </div>
            </Reveal>
          )}
          {!keeping && sheetGame.id === 'signal' && bots && (
            <div className="sheet-block">
              <p className="field-label">Your job</p>
              <div className="choice" role="radiogroup" aria-label="Your job">
                <button className={`choice-btn${role === 'lead' ? ' on' : ''}`} type="button" role="radio" aria-checked={role === 'lead'} onClick={() => setRole('lead')}>
                  <strong>Give the clues</strong>
                  <small>You see whose words are whose</small>
                </button>
                <button className={`choice-btn${role === 'guess' ? ' on' : ''}`} type="button" role="radio" aria-checked={role === 'guess'} onClick={() => setRole('guess')}>
                  <strong>Guess</strong>
                  <small>A bot gives your team clues</small>
                </button>
              </div>
            </div>
          )}
          {sheetGame.id === 'poker' && (
            <div className="sheet-block">
              <p className="field-label">Starting chips</p>
              <div className="choice four" role="radiogroup" aria-label="Starting chips">
                {STACKS.map((stack) => (
                  <button key={stack} className={`choice-btn${chips === stack ? ' on' : ''}`} type="button" role="radio" aria-checked={chips === stack} onClick={() => { if (chips !== stack) cue('tap'); setChips(stack) }}>
                    <strong>{stack.toLocaleString('en-US')}</strong>
                    <small>{STACK_LABEL[stack]}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
          {sheetGame.id === 'blank' && (
            <div className="sheet-block">
              <p className="field-label">Words from</p>
              <div className="pills">
                {IMPOSTER_CATEGORIES.map((item) => (
                  <button key={item.id} className={`pill-btn${category === item.id ? ' on' : ''}`} type="button" aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {sheetGame.id === 'trivia' && (
            <div className="sheet-block">
              <p className="field-label">Difficulty</p>
              <div className="choice" role="radiogroup" aria-label="Difficulty">
                {TRIVIA_LEVELS.map((item) => (
                  <button key={item.id} className={`choice-btn${level === item.id ? ' on' : ''}`} type="button" role="radio" aria-checked={level === item.id} onClick={() => { if (level !== item.id) cue('tap'); setLevel(item.id) }}>
                    <strong>{item.name}</strong>
                    <small>Up to {item.points} points each</small>
                  </button>
                ))}
              </div>
            </div>
          )}
          {sheetGame.id === 'trivia' && (
            <div className="sheet-block">
              <p className="field-label">How many questions</p>
              <div className="choice" role="radiogroup" aria-label="How many questions">
                {TRIVIA_COUNTS.map((item) => (
                  <button key={item.id} className={`choice-btn${count === item.id ? ' on' : ''}`} type="button" role="radio" aria-checked={count === item.id} onClick={() => { if (count !== item.id) cue('tap'); setCount(item.id) }}>
                    <strong>{item.id}</strong>
                    <small>{item.note}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
          {sheetGame.id === 'trivia' && (
            <div className="sheet-block">
              <p className="field-label">Questions about</p>
              <div className="pills">
                <button className={`pill-btn all${topics.length === 0 ? ' on' : ''}`} type="button" aria-pressed={topics.length === 0} onClick={() => setTopics([])}>Everything</button>
                {TRIVIA_TOPICS.map((item) => (
                  <button key={item.id} className={`pill-btn${topics.includes(item.id) ? ' on' : ''}`} type="button" aria-pressed={topics.includes(item.id)} onClick={() => setTopics((now) => {
                    const next = now.includes(item.id) ? now.filter((id) => id !== item.id) : [...now, item.id]
                    return next.length === TRIVIA_TOPICS.length ? [] : next
                  })}>
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <HowToPlay rules={sheetGame.rules} />
          {error && (
            <div className="toast" role="alert">
              <span>{error}</span>
              {failed === 'deal' && <button className="link" type="button" onClick={deal}>Try again</button>}
            </div>
          )}
          <div className="sheet-foot">
            <button className="btn primary deal-btn" type="button" disabled={dealing} aria-busy={dealing} onClick={deal}>
              {dealing ? (CARD_GAMES.has(sheetGame.id) ? 'Shuffling' : 'Setting up') : keeping ? (company.length > 0 ? 'Bring everyone over' : 'Change the game') : sheetGame.max === 1 || bots || (ONE_PHONE.has(sheetGame.id) && phone) ? (CARD_GAMES.has(sheetGame.id) ? 'Deal' : 'Start') : 'Open the table'}
            </button>
            {!keeping && sheetGame.max > 1 && (
              // Hidden, not removed, on one phone, so the Deal button doesn't jump.
              <p className="sheet-join" style={ONE_PHONE.has(sheetGame.id) && phone ? { visibility: 'hidden' } : undefined}>
                Got a code? <button className="link" type="button" onClick={() => { cue('open'); setJoinSheet(true) }}>Join a friend’s table</button>
              </p>
            )}
          </div>
        </GameSheet>
      )}
      {leaveDialog}
    </main>
  )
}

/** Phones hand the invite to the share sheet; elsewhere it goes on the clipboard. */
const SHARES = typeof navigator !== 'undefined' && 'share' in navigator && typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

/** Table lines worth a moment over the felt: people arriving, leaving, dropping out, coming back. */
const COMINGS = / (sat down|is back|lost the connection|stepped out|left|leaves the table|restarted the game|is in from the next deal|switched the table|set the table)\b/
const SWITCHED = / (switched|set) the table\b/

/** Games that can be played on a single phone, handed between players. */
const ONE_PHONE = new Set<GameId>(['blank', 'ultimate'])

/** Two players can't share a name on one phone either: the second Sam is "Sam 2", and a "Sam 2" already at the table pushes it on to "Sam 3". */
function uniqueNames(list: string[]) {
  const taken = new Set<string>()
  return list.map((item) => {
    let next = item
    for (let count = 2; taken.has(next.toLowerCase()); count++) {
      const suffix = ` ${count}`
      // Count characters, not UTF-16 units, so an emoji is never cut in half.
      next = Array.from(item).slice(0, 16 - suffix.length).join('').trimEnd() + suffix
    }
    taken.add(next.toLowerCase())
    return next
  })
}

function listOf(names: string[]) {
  if (names.length > 3) return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/** Whether the people here could play now, without the seats still empty. */
function enough(view: RoomView) {
  if (view.players.length >= view.wanted || view.players.length < menuItem(view.game).min) return false
  return !view.teams || (['a', 'b'] as const).every((team) => view.players.filter((player) => player.team === team).length > 1)
}

/** What an invite says about the table, and where you would sit. */
function inviteLine(table: TablePeek) {
  const game = menuItem(table.game).name
  if (table.place === 'yours') return `${game}. Your old seat is still here.`
  if (table.place === 'bot') return `${game} is under way. You take over from a bot.`
  if (table.place === 'next') return `${game} is under way. You’re in from the next deal.`
  return `${game}, with ${table.seated} of ${table.wanted} seated.`
}

/** What a restart throws away, in the game's own terms. */
function restartCopy(view: RoomView) {
  const solo = view.players.filter((player) => !player.bot).length <= 1
  const who = solo ? 'You start' : 'Everyone starts'
  if (view.game === 'poker') return `${who} again with ${(((view.table as { stack?: number } | null)?.stack) ?? 1000).toLocaleString('en-US')} chips and the blinds back at 10/20.`
  if (view.game === 'president') return `${who} again with a fresh deal, and nobody keeps a title.`
  if (view.game === 'blank') return `${who} again with a new word and a new Imposter.`
  if (view.game === 'signal') return `${who} again on a fresh board.`
  if (view.game === 'ultimate') return `${who} again on an empty board.`
  if (view.game === 'trivia') return `${who} again from zero with ${(view.table as { total?: number } | null)?.total ?? 10} questions.`
  return `${who} again from a fresh deal.`
}

/** Greets by the hour, the way a host would. */
function greeting(name: string) {
  const hour = new Date().getHours()
  if (hour < 4) return `Still up, ${name}?`
  if (hour < 12) return `Morning, ${name}.`
  if (hour < 18) return `Afternoon, ${name}.`
  return `Evening, ${name}.`
}

/** What each game is, the way you'd say it to someone at the table. */
const BLURB: Partial<Record<GameId, string>> = {
  president: 'Shed your cards. Last one out is the Asshole.',
  signal: 'Two teams, one-word clues.',
  poker: 'Texas hold’em with fake chips.',
  blank: 'Everyone gets the word except one.',
  ultimate: 'Tic-tac-toe, but nine boards.',
  trivia: 'Tough questions. Fast answers score more.',
  solitaire: 'Klondike, just you and the deck.',
}

function GameList({ onPick, group = false }: { onPick: (game: GameId) => void; group?: boolean }) {
  return (
    <nav className="games" aria-label="Games">
      {menuGames().filter((game) => !group || game.max > 1).map((game) => {
        const note = noteFor(game.id)
        return (
          <a
            key={game.id}
            className="game"
            data-game={game.id}
            href={`/play/${slugFor(game.id)}`}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return
              event.preventDefault()
              onPick(game.id)
            }}
          >
            <span className="game-mark"><GameMark id={game.id} /></span>
            <span className="game-copy">
              <span className="game-line">
                <strong>{game.name}</strong>
                <i className="leader" aria-hidden="true" />
                <span className="game-count">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><circle cx="6" cy="5.2" r="2.3" /><path d="M1.8 13.2c.5-2.4 2.2-3.7 4.2-3.7s3.7 1.3 4.2 3.7" />{game.players !== '1' && <><path d="M10.6 3.2a2.2 2.2 0 1 1 .6 4.3" /><path d="M12.2 9.7c1 .5 1.7 1.6 2 3.1" /></>}</g></svg>
                  {game.players}
                  <span className="sr-only"> {game.players === '1' ? 'player' : 'players'}</span>
                </span>
              </span>
              <em className={note ? 'mine' : ''}>{note ?? BLURB[game.id] ?? game.blurb}</em>
            </span>
          </a>
        )
      })}
    </nav>
  )
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** A little more about your turn, where the table says it: cards left, or your chip stack. */
function detailFor(view: RoomView) {
  const table = view.table as { kind?: string; yourHand?: unknown[]; seats?: { id: string; chips?: number }[] } | null
  if (table?.kind === 'president' && table.yourHand) return `, ${table.yourHand.length} card${table.yourHand.length === 1 ? '' : 's'} left`
  if (table?.kind === 'poker') {
    const you = table.seats?.find((seat) => seat.id === view.youId)
    if (you?.chips !== undefined) return `, ${you.chips} chips`
  }
  return ''
}

/**
 * A sheet that slides up over the lobby, inside the app's frame. Close it with the cross,
 * Escape, a tap outside, a tap on the handle, or by dragging the handle down.
 */
/** Closes the sheet a control sits in, sliding it away first. */
const SheetClose = createContext<(() => void) | null>(null)

function Sheet({ className, label, accent, onClose, children }: { className: string; label: string; accent?: GameId; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; dy: number; id: number } | null>(null)
  const closing = useRef(false)
  // The sheet takes the keyboard while it is up: focus moves into it, the lobby behind can't be
  // tabbed to, and focus goes back to whatever opened it.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    // Into the sheet itself, not onto its close button, which would open wearing a focus box.
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current
    first?.focus({ preventScroll: true })
    const behind = document.querySelector('.home-scroll')
    behind?.setAttribute('inert', '')
    return () => {
      behind?.removeAttribute('inert')
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') release(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function release(dismiss: boolean) {
    const el = panel.current
    const scrim = el?.parentElement
    drag.current = null
    if (!el || !scrim) return
    el.style.transition = `transform ${dismiss ? 220 : 260}ms ${dismiss ? 'cubic-bezier(0.4, 0, 1, 1)' : 'cubic-bezier(0.2, 0.8, 0.2, 1)'}`
    scrim.style.transition = 'background-color 220ms ease'
    if (dismiss) {
      if (closing.current) return
      closing.current = true
      el.style.transform = 'translateY(100%)'
      scrim.style.backgroundColor = 'transparent'
      window.setTimeout(onClose, 210)
    } else {
      el.style.transform = ''
      scrim.style.backgroundColor = ''
    }
  }
  const dismiss = () => release(true)

  return (
    <div className="scrim sheet-scrim" onClick={dismiss}>
      <div className={`game-sheet ${className}`} ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={label} data-game={accent} onClick={(event) => event.stopPropagation()}>
        <button
          className="sheet-handle"
          type="button"
          aria-label="Close"
          onPointerDown={(event) => {
            drag.current = { y: event.clientY, dy: 0, id: event.pointerId }
            event.currentTarget.setPointerCapture(event.pointerId)
            if (panel.current) panel.current.style.transition = 'none'
          }}
          onPointerMove={(event) => {
            const current = drag.current
            if (!current || !panel.current) return
            current.dy = Math.max(0, event.clientY - current.y)
            panel.current.style.transform = `translateY(${current.dy}px)`
            // The lobby comes back into view as the sheet is pulled down.
            const scrim = panel.current.parentElement
            if (scrim) scrim.style.backgroundColor = `rgba(28, 22, 16, ${Math.max(0, 0.55 - current.dy / 900).toFixed(3)})`
          }}
          onPointerUp={() => {
            const current = drag.current
            if (!current) return
            // A tap closes; a short drag springs back; a long one dismisses.
            release(current.dy < 6 || current.dy > 90)
          }}
          onPointerCancel={() => release(false)}
        />
        <SheetClose.Provider value={dismiss}>{children}</SheetClose.Provider>
      </div>
    </div>
  )
}

function SheetHead({ id, mark, title, line, onClose }: { id: string; mark: ReactNode; title: string; line: string; onClose: () => void }) {
  const close = useContext(SheetClose) ?? onClose
  return (
    <div className="sheet-head">
      <span className="sheet-mark">{mark}</span>
      <div>
        <h2 id={id}>{title}</h2>
        <p className="aside">{line}</p>
      </div>
      <button className="icon-btn" type="button" aria-label="Close" onClick={close}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
    </div>
  )
}

/** A game's options, slid up over the lobby instead of a separate screen. */
function GameSheet({ game, onClose, children }: { game: ReturnType<typeof menuItem>; onClose: () => void; children: ReactNode }) {
  return (
    <Sheet className="game-options" label="sheet-title" accent={game.id} onClose={onClose}>
      <SheetHead id="sheet-title" mark={<GameMark id={game.id} />} title={game.name} line={BLURB[game.id] ?? game.blurb} onClose={onClose} />
      {children}
    </Sheet>
  )
}

const GEAR = (
  <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></g></svg>
)

const TICKET = (
  <svg viewBox="0 0 32 32" className="mark" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 9.5h22v4a2.6 2.6 0 0 0 0 5v4H5v-4a2.6 2.6 0 0 0 0-5z" /><path d="M20 9.5v13" strokeDasharray="1.5 2.6" /></g></svg>
)

/** Joining by code, slid up from the bottom. An invite link opens it with the code filled in. */
function JoinSheet({ invited, table, closed, onClose, children }: { invited: string | null; table?: TablePeek; closed?: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Sheet className="join-sheet" label="join-title" onClose={onClose}>
      <SheetHead
        id="join-title"
        mark={table ? <GameMark id={table.game} /> : TICKET}
        title={table?.place === 'yours' ? 'Welcome back' : table ? `${table.host} saved you a seat` : invited && !closed ? `A seat at table ${invited}` : invited ? `Table ${invited}` : 'Join a table'}
        line={table ? inviteLine(table) : invited && !closed ? 'Your friend saved you a seat.' : invited ? 'Ask your friend for a fresh link, or try another code.' : 'Enter the code your friend sent.'}
        onClose={onClose}
      />
      {children}
    </Sheet>
  )
}

const MODE_LABEL: Record<ThemeChoice, string> = { system: 'Auto', light: 'Light', dark: 'Dark' }
const PACE_KEY = 'parlor-pace'
const CHIPS_KEY = 'parlor-chips'
/** How long a game each stack makes, with blinds starting at 10/20. */
const STACK_LABEL: Record<number, string> = { 500: 'Quick', 1000: 'Standard', 2500: 'Long', 5000: 'Marathon' }
const PACE_LABEL: Record<Pace, string> = { relaxed: 'Slow', normal: 'Standard', quick: 'Fast' }
const MOTION_LABEL: Record<Motion, string> = { calm: 'Calm', normal: 'Normal', snappy: 'Snappy' }

function Toggle({ label, line, on, onChange }: { label: string; line: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button className="toggle-row" type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>
        <strong>{label}</strong>
        <small>{line}</small>
      </span>
      <i className={`toggle-switch${on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  )
}

/** Everything you can set, in one place: your name, sound, and how the room looks. Each change shows at once. */
function SettingsSheet({ name, onName, pace, onPace, onClose }: { name: string; onName: (name: string) => void; pace: Pace; onPace: (pace: Pace) => void; onClose: () => void }) {
  const [canAddHome] = useInstall()
  const motionChoice = useMotion()
  const feel = useFeel()
  const theme = useTheme()
  const palette = usePalette()
  const [draft, setDraft] = useState(name)
  const [nameNote, setNameNote] = useState<{ error: boolean; text: string } | null>(null)
  function saveName(event: FormEvent) {
    event.preventDefault()
    const next = draft.replace(/\s+/g, ' ').trim()
    if (!next) {
      setNameNote({ error: true, text: 'Enter a name first.' })
      cue('error')
      return
    }
    onName(next)
    setDraft(next)
    setNameNote({ error: false, text: 'Saved.' })
    cue('tap')
  }
  return (
    <Sheet className="settings-sheet" label="settings-title" onClose={onClose}>
      <SheetHead id="settings-title" mark={GEAR} title="Settings" line="Saved on this device." onClose={onClose} />
      <form className="sheet-block" onSubmit={saveName} noValidate>
        <label className="field-label" htmlFor="settings-name">Your name</label>
        <div className="inline-row">
          <input
            id="settings-name"
            className={`field${nameNote?.error ? ' invalid shake' : ''}`}
            value={draft}
            maxLength={16}
            onChange={(event) => { setDraft(event.target.value); setNameNote(null) }}
            aria-invalid={Boolean(nameNote?.error)}
          />
          <button className="btn" type="submit" disabled={draft.trim() === name}>Save</button>
        </div>
        {nameNote && <p className={nameNote.error ? 'field-error' : 'aside'} role={nameNote.error ? 'alert' : 'status'}>{nameNote.text}</p>}
      </form>
      <div className="sheet-block">
        <p className="field-label">Sound</p>
        <div className="toggles">
          <Toggle label="Sound effects" line="Cards, chips, and your turn" on={feel.sound} onChange={setSound} />
          <Toggle label="Music" line={feel.sound ? 'A song for each game' : 'Turns sound effects on too'} on={feel.sound && feel.music} onChange={(on) => { if (on && !feel.sound) setSound(true); setMusic(on) }} />
          <label className="toggle-row volume">
            <strong>Volume</strong>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={Math.round(feel.volume * 100)}
              disabled={!feel.sound}
              style={{ '--at': `${((feel.volume * 100 - 10) / 90) * 100}%` } as CSSProperties}
              onChange={(event) => setVolume(Number(event.target.value) / 100)}
              onPointerUp={() => cue('pop')}
              onKeyUp={() => cue('pop')}
            />
          </label>
        </div>
      </div>
      {canAddHome && (
        <div className="sheet-block">
          <p className="field-label">Home Screen</p>
          <div className="toggles">
            <button className="toggle-row" type="button" onClick={() => { cue('open'); onClose(); openInstall() }}>
              <span>
                <strong>Add Parlor to your Home Screen</strong>
                <small>Opens full screen, without the browser.</small>
              </span>
              <svg className="row-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
        </div>
      )}
      <div className="sheet-block">
        <p className="field-label" id="mode-label">Light or dark</p>
        <div className="counts modes" role="radiogroup" aria-labelledby="mode-label">
          {(['system', 'light', 'dark'] as const).map((mode) => (
            <button key={mode} className={`count${theme === mode ? ' on' : ''}`} type="button" role="radio" aria-checked={theme === mode} onClick={() => { cue('tap'); setTheme(mode) }}>
              {MODE_LABEL[mode]}
            </button>
          ))}
        </div>
      </div>
      <div className="sheet-block">
        <p className="field-label" id="pace-label">Bot speed</p>
        <div className="counts modes" role="radiogroup" aria-labelledby="pace-label">
          {(['relaxed', 'normal', 'quick'] as const).map((item) => (
            <button key={item} className={`count${pace === item ? ' on' : ''}`} type="button" role="radio" aria-checked={pace === item} onClick={() => { onPace(item); cue('tap') }}>
              {PACE_LABEL[item]}
            </button>
          ))}
        </div>
      </div>
      <div className="sheet-block">
        <p className="field-label" id="motion-label">Animations</p>
        <div className="counts modes" role="radiogroup" aria-labelledby="motion-label">
          {(['calm', 'normal', 'snappy'] as const).map((item) => (
            <button key={item} className={`count${motionChoice === item ? ' on' : ''}`} type="button" role="radio" aria-checked={motionChoice === item} onClick={() => { setMotion(item); cue('tap') }}>
              {MOTION_LABEL[item]}
            </button>
          ))}
        </div>
      </div>
      <div className="sheet-block">
        <p className="field-label" id="palette-label">Colors</p>
        <div className="palettes" role="radiogroup" aria-labelledby="palette-label">
          {PALETTES.map((item) => (
            <button key={item.id} className={`palette${palette === item.id ? ' on' : ''}`} type="button" role="radio" aria-checked={palette === item.id} onClick={() => { cue('tap'); setPalette(item.id) }}>
              <span className="palette-swatches" aria-hidden="true">
                {item.swatches.map((colour, index) => <i key={index} style={{ background: colour }} />)}
              </span>
              <strong>{item.name}</strong>
              <small>{item.line}</small>
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  )
}

const SHARE_ICON = <svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3M8 7l4-4 4 4" /><path d="M7 10H5v11h14V10h-2" /></g></svg>
const ADD_ICON = <svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M12 8v8M8 12h8" /></g></svg>

/** The lobby's nudge to keep Parlor on the Home Screen. Phones in the browser only; ✕ hides it for good. */
function InstallCard() {
  const [canAddHome, hidden] = useInstall()
  if (!canAddHome || hidden) return null
  return (
    <div className="install-card">
      <button className="icon-btn tag-close" type="button" aria-label="Don’t show again" onClick={(event) => { cue('tap'); foldAway(event.currentTarget.closest('.install-card'), hideInstallCard) }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </button>
      <div className="install-head">
        <img className="install-icon" src="/icon-192.png" alt="" width="40" height="40" />
        <span>
          <strong>Play full screen</strong>
          <span className="aside">Put Parlor on your Home Screen.</span>
        </span>
      </div>
      <button className="btn primary" type="button" onClick={() => { cue('open'); openInstall() }}>Show me how</button>
    </div>
  )
}

/** Safari's three steps for putting Parlor on an iPhone's Home Screen. */
function InstallSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet className="install-sheet" label="install-title" onClose={onClose}>
      <SheetHead id="install-title" mark={<img className="install-icon small" src="/icon-192.png" alt="" width="28" height="28" />} title="Add Parlor to your phone" line="One tap from your Home Screen, full screen, no browser bar." onClose={onClose} />
      <div className="sheet-block">
        <ol className="install-steps">
          <li><span className="install-key">{SHARE_ICON}</span><span>Tap <b>Share</b> in Safari’s toolbar.</span></li>
          <li><span className="install-key">{ADD_ICON}</span><span>Scroll down and tap <b>Add to Home Screen</b>.</span></li>
          <li><span className="install-key install-p">P</span><span>Tap <b>Add</b>. Parlor’s on your phone.</span></li>
        </ol>
        <p className="aside">This only works in Safari.</p>
      </div>
    </Sheet>
  )
}

function HowToPlay({ rules, startOpen = false }: { rules: string[]; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen)
  return (
    <div className="how">
      <button className="how-toggle" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span>How to play</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
      <Reveal open={open}>
        <ul>
          {rules.map((rule) => <li key={rule}>{rule}</li>)}
        </ul>
      </Reveal>
    </div>
  )
}

function ChatPanel({
  view,
  draft,
  setDraft,
  send,
  onClose,
  startOn,
}: {
  view: RoomView
  draft: string
  setDraft: (value: string) => void
  send: (message: ClientMessage) => void
  onClose?: () => void
  /** Which tab to open on; new messages open the chat, otherwise play opens on the moves. */
  startOn?: 'moves' | 'chat'
}) {
  const moves = ((view.table as { log?: string[] } | null)?.log ?? []).slice().reverse()
  const [tab, setTab] = useState<'moves' | 'chat'>(startOn ?? (view.status === 'playing' ? 'moves' : 'chat'))
  const end = useRef<HTMLDivElement>(null)
  // Someone mid-sentence when chat closes keeps the box and the cursor: what they type next goes
  // nowhere, instead of to the game behind it.
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [view.chat.length, tab])
  return (
    <div className="chat" onClick={(event) => event.stopPropagation()}>
      {onClose && <button className="sheet-handle" type="button" aria-label="Close" onClick={onClose} />}
      <div className="chat-top">
        {view.status === 'playing' ? (
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'moves'} type="button" onClick={() => setTab('moves')}>Moves</button>
            <button role="tab" aria-selected={tab === 'chat'} type="button" onClick={() => setTab('chat')}>Chat</button>
          </div>
        ) : (
          // Before the deal there are no moves, so there is nothing to switch between.
          <h2 className="chat-title">Chat</h2>
        )}
        {onClose && (
          <button className="icon-btn" type="button" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        )}
      </div>
      {tab === 'moves' && view.status === 'playing' ? (
        <ol className="chat-log moves">
          {moves.length === 0 && <li className="system">No moves yet.</li>}
          {moves.map((line, index) => <li key={`${moves.length - index}-${line}`}>{line}</li>)}
        </ol>
      ) : (
        <>
          <div className="chat-log" aria-live="polite">
            {view.chat.length === 0 && <p className="system">No messages yet.</p>}
            {view.chat.map((line) => (
              <p key={line.id} className={line.system ? 'system' : ''}>
                {line.system ? line.text : <><b>{line.name}</b> {line.text}</>}
              </p>
            ))}
            <div ref={end} />
          </div>
          {view.chatOpen || typing ? (
            <form
              className="chat-form"
              onSubmit={(event) => {
                event.preventDefault()
                if (!draft.trim() || !view.chatOpen) return
                send({ type: 'chat', text: draft })
                setDraft('')
              }}
            >
              <input
                className="field"
                value={draft}
                readOnly={!view.chatOpen}
                onFocus={() => setTyping(true)}
                onBlur={() => setTyping(false)}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={view.chatOpen ? 'Say something' : view.chatNote}
                aria-label="Chat"
              />
              <button className="btn primary" type="submit" disabled={!draft.trim() || !view.chatOpen}>Send</button>
            </form>
          ) : (
            <p className="hint">{view.chatNote}</p>
          )}
        </>
      )}
    </div>
  )
}

/**
 * For a quiz move that may have been lost on the way: true if the table still hasn't heard it, false
 * if it has or the question is gone. Null for any other move.
 */
export function quizUnheard(message: ClientMessage, view: unknown): boolean | null {
  if (message.type !== 'action' || (message.action.type !== 'answer' && message.action.type !== 'next')) return null
  const table = view as Partial<TriviaView> | null
  if (table?.kind !== 'trivia' || table.number !== message.action.number) return false
  if (message.action.type === 'answer') return table.phase === 'ask' && table.yourChoice === null
  return table.phase === 'reveal' && !table.players?.find((player) => player.you)?.ready
}

function gameOver(view: RoomView) {
  const table = view.table as Record<string, unknown> | null
  if (!table) return false
  return table.phase === 'over' || table.phase === 'match-over' || table.between === true
}

function leaveCopy(view: RoomView) {
  const others = view.players.filter((player) => !player.bot && player.id !== view.youId).length
  if (others === 0) return view.status === 'lobby' ? `Nobody else is here yet, so table ${view.code} closes and its link stops working.` : 'This ends the game.'
  return view.status === 'lobby' ? 'Your seat opens up. The link brings you back.' : 'A bot takes your seat and the others play on. The link brings you back.'
}

function moveLine(view: RoomView): { text: string; yours: boolean } {
  if (view.status !== 'playing') return { text: `${view.players.length} of ${view.wanted} seated`, yours: false }
  if (!view.table) return { text: 'In from the next deal', yours: false }
  const table = view.table as Record<string, unknown> | null
  if (table?.kind === 'solitaire') {
    if (table.phase === 'over') return { text: 'Solved', yours: false }
    if (table.stuck) return { text: 'Out of moves', yours: false }
    const moves = typeof table.moves === 'number' ? table.moves : 0
    return { text: moves === 0 ? 'Fresh deal' : `${moves} ${moves === 1 ? 'move' : 'moves'}`, yours: false }
  }
  if (table?.kind === 'signal') {
    if (table.phase === 'over') return { text: 'Board over', yours: false }
    const yours = Boolean(table.canClue || table.canGuess || table.canEnd)
    const team = teamName(table.turn === 'a' ? 'a' : 'b')
    return yours ? { text: table.canClue ? 'Your clue' : 'Your guess', yours: true } : { text: `${team}’s turn`, yours: false }
  }
  if (table?.kind === 'blank') {
    if (table.phase === 'vote') return table.canVote ? { text: 'Your vote', yours: true } : { text: 'Waiting on votes', yours: false }
    if (table.phase === 'guess') return table.canGuess ? { text: 'Your guess', yours: true } : { text: 'The Imposter guesses', yours: false }
    if (table.phase === 'over') return { text: 'Round over', yours: false }
    if (table.canHint) return { text: 'Your word', yours: true }
  }
  if (table?.kind === 'trivia') {
    if (table.canAnswer) return { text: 'Your answer', yours: true }
    return { text: table.phase === 'ask' ? 'Locked in' : table.phase === 'over' ? 'Game over' : table.phase === 'ready' ? 'Get ready' : 'The answer', yours: false }
  }
  if (table?.kind === 'president' && table.between) return { text: 'Round over', yours: false }
  // A series: nobody holds the turn while the drops come in.
  if (table?.kind === 'president' && Number(table.dropCount) > 0) return { text: 'Your drop', yours: true }
  if (table?.kind === 'president' && Array.isArray(table.dropWaiting) && table.dropWaiting.length > 0) return { text: 'Series', yours: false }
  if (table?.kind === 'poker' && (table.phase === 'complete' || table.phase === 'match-over')) return { text: 'Hand over', yours: false }
  if (table?.kind === 'ultimate' && table.phase === 'over') return { text: 'Game over', yours: false }
  const lists = [table?.seats, table?.players].filter(Array.isArray) as Record<string, unknown>[][]
  for (const list of lists) {
    const actor = list.find((item) => item.turn === true || item.toAct === true)
    if (!actor || typeof actor.name !== 'string') continue
    const yours = actor.id === view.youId || actor.you === true || actor.self === true
    return yours ? { text: 'Your move', yours: true } : { text: `${actor.name}’s move`, yours: false }
  }
  return { text: '', yours: false }
}

function Teams({ view, send }: { view: RoomView; send: (message: ClientMessage) => void }) {
  const you = view.players.find((player) => player.id === view.youId)
  if (!you) return null
  return (
    <div className="teams">
      <button className={`btn team-a${you.team === 'a' ? ' on' : ''}`} type="button" aria-pressed={you.team === 'a'} onClick={() => send({ type: 'team', team: 'a' })}>Join Red</button>
      <button className={`btn team-b${you.team === 'b' ? ' on' : ''}`} type="button" aria-pressed={you.team === 'b'} onClick={() => send({ type: 'team', team: 'b' })}>Join Blue</button>
      <button className="btn ghost" type="button" disabled={you.lead} onClick={() => send({ type: 'lead' })}>{you.lead ? 'You give the clues' : 'Give the clues'}</button>
    </div>
  )
}
