import { createContext, lazy, Suspense, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from 'react'
import type { GameAction } from '../shared/actions'
import type { Card, Suit } from '../shared/cards'
import { cardKey, JOKER, SUITS } from '../shared/cards'
import { hintError, type BlankView } from '../shared/games/blank'
import { chipText, type PokerView } from '../shared/games/poker'
import { bestOf, handName, handShort } from '../shared/games/pokerScore'
import type { PresidentView } from '../shared/games/president'
import { clueError, teamName, type SignalView } from '../shared/games/signal'
import type { SolitaireView } from '../shared/games/solitaire'
import { ASK_MS, READY_MS, worth, type TriviaView } from '../shared/games/trivia'
import type { UltimateView } from '../shared/games/ultimate'
import type { PublicSeat, RoomView } from '../shared/protocol'
import { CardBack, PlayingCard } from './cards'
import { cue, setPressure } from './feel'
import { confetti, EASE, flyChip, flyFrom, flyPoints, flyToken, paced, POINTS_LAND, reduced, skipAll, swallowNextTap, useCardRects, useCountUp, useFit, useFresh, useMagnify, usePrevious } from './fx'
import { Ending, type EndingKind } from './endings'
import { handLayout, type HandLayout } from './hand'
import { openInstall, takeWinAsk } from './install'
import { shareResult } from './share'

type Act = (action: GameAction) => void

/** Games off the menu. Nobody can open one, so nobody downloads their boards. */
const Parked = lazy(() => import('./parked'))

/**
 * Whose move the header shows while a play is still in the air. A board that holds its turn
 * until a card lands says so here, so the header holds with it and the two never disagree.
 */
type Move = { text: string; yours: boolean }
let heldMove: Move | null = null
const heldWatchers = new Set<() => void>()
function holdMove(move: Move | null) {
  if (move?.text === heldMove?.text && move?.yours === heldMove?.yours) return
  heldMove = move
  heldWatchers.forEach((watcher) => watcher())
}
export function useHeldMove() {
  return useSyncExternalStore(
    (watcher) => {
      heldWatchers.add(watcher)
      return () => heldWatchers.delete(watcher)
    },
    () => heldMove,
  )
}

interface BoardProps {
  table: { kind: string }
  players: PublicSeat[]
  youId: string
  onAction: Act
  onLobby: () => void
}

/**
 * False until something happens at the table while you watch. A page opened or refreshed on a
 * finished game shows how it ended, without throwing the party again.
 */
const Live = createContext(true)

/** How a game ends on the felt, for anyone who was there to see it. */
function Finish({ ending }: { ending: EndingKind }) {
  const live = useContext(Live)
  const [there] = useState(live)
  return there ? <Ending ending={ending} /> : null
}

/** The table without the clocks that tick by themselves. */
const still = (table: object) => JSON.stringify(table, (key, value) => (key === 'left' || key === 'blindsLeft' ? undefined : value))

export function Board(props: BoardProps) {
  const first = useRef<string | null>(null)
  const live = useRef(false)
  if (!live.current) {
    const now = still(props.table)
    first.current ??= now
    live.current = now !== first.current
  }
  return <Live.Provider value={live.current}><GameBoard {...props} /></Live.Provider>
}

function GameBoard({ table, players, youId, onAction, onLobby }: BoardProps) {
  const away = new Set(players.filter((player) => player.away).map((player) => player.id))
  const common = { onAction, onLobby, away, youId, bots: new Set(players.filter((player) => player.bot).map((player) => player.id)) }
  if (table.kind === 'council' || table.kind === 'cascade' || table.kind === 'rummy') {
    return <Suspense><Parked table={table} onAction={onAction} /></Suspense>
  }
  if (table.kind === 'president') return <President table={table as unknown as PresidentView} {...common} />
  if (table.kind === 'signal') return <Signal table={table as unknown as SignalView} {...common} />
  if (table.kind === 'poker') return <Poker table={table as unknown as PokerView} {...common} />
  if (table.kind === 'blank') return <Blank table={table as unknown as BlankView} {...common} />
  if (table.kind === 'ultimate') return <Ultimate table={table as unknown as UltimateView} {...common} />
  if (table.kind === 'trivia') return <Trivia table={table as unknown as TriviaView} {...common} />
  if (table.kind === 'solitaire') return <Solitaire table={table as unknown as SolitaireView} {...common} />
  return null
}

/** The table the game is on, for the score it keeps from one game to the next. */
export const TableScore = createContext<Pick<RoomView, 'players' | 'youId' | 'played' | 'code'> | null>(null)

/** Games won at this table so far, once there is more than one to count. */
function Night() {
  const table = useContext(TableScore)
  if (!table || !(table.played > 1)) return null
  const ranked = [...table.players].filter((player) => !player.waiting).sort((a, b) => b.wins - a.wins)
  const best = ranked[0]?.wins ?? 0
  if (best === 0) return null
  return (
    <div className="night">
      <p>Wins</p>
      <ol>
        {ranked.map((player) => (
          <li key={player.id} className={player.wins === best ? 'best' : ''}>
            <span>{player.id === table.youId ? 'You' : player.name}</span>
            <b>{player.wins}</b>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Set at a table you run with friends: picks another game for everyone, at the same table. */
export const ChangeGame = createContext<(() => void) | null>(null)

interface GameProps<T> {
  table: T
  onAction: Act
  onLobby: () => void
  away: Set<string>
  youId: string
  /** Seats a bot plays, whoever they belong to. */
  bots?: Set<string>
}

/** The felt: a tap anywhere on it finishes running animations, and the last move is read aloud. */
export function Felt({ kind, children, said, style, data }: { kind: string; children: ReactNode; said?: string; style?: CSSProperties; data?: Record<string, string> }) {
  const ref = useRef<HTMLElement>(null)
  return (
    <section className={`felt ${kind}`} ref={ref} style={style} {...data} onPointerDownCapture={() => skipAll(ref.current)}>
      {children}
      <p className="sr-only" aria-live="polite">{said}</p>
    </section>
  )
}

/** One seat: name, marks, a short status, and who is up. */
function SeatChip({
  name,
  you,
  active,
  sub,
  marks,
  dim,
  away,
  keepSub,
  said,
  onClick,
  picked,
  id,
}: {
  name: string
  you?: boolean
  active?: boolean
  sub?: ReactNode
  marks?: ReactNode
  dim?: boolean
  away?: boolean
  /** Keep the usual line while a bot covers: what was said still matters. */
  keepSub?: boolean
  said?: string | null
  onClick?: () => void
  picked?: boolean
  id: string
}) {
  const className = `seat${active ? ' on' : ''}${you ? ' you' : ''}${dim ? ' dim' : ''}${picked ? ' picked' : ''}${onClick ? ' pickable' : ''}`
  const body = (
    <>
      <b>
        <span className="seat-name">{you ? 'You' : name}</span>
        {marks}
      </b>
      <small>
        {away && !keepSub ? 'Bot is covering' : sub}{away && keepSub ? ' (bot)' : ''}
      </small>
      {said && <i className="said" key={said}>{said}</i>}
    </>
  )
  if (onClick) {
    return (
      <button className={className} data-seat={id} type="button" aria-pressed={picked} onClick={onClick}>
        {body}
      </button>
    )
  }
  return (
    <div className={className} data-seat={id} aria-current={active ? 'true' : undefined}>
      {body}
    </div>
  )
}

/** The end of a hand or a game: who won, a short summary, and what next. */
export function GameOver({
  title,
  tone,
  children,
  primary,
  onPrimary,
  onLobby,
}: {
  title: string
  tone: 'win' | 'lose' | 'neutral' | 'snare'
  children?: ReactNode
  primary: string
  onPrimary: () => void
  onLobby?: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const change = useContext(ChangeGame)
  // After a first win, one gentle word about keeping Parlor on the Home Screen. Never again after.
  const [askHome] = useState(() => tone === 'win' && takeWinAsk())
  const live = useContext(Live)
  useEffect(() => {
    if (!live) return
    cue(tone === 'win' ? 'win' : tone === 'neutral' ? 'flip' : 'lose')
    if (tone === 'win') confetti(null, 90)
  }, [title])
  // Take focus without scrolling the table, and when the next game starts, start it at the top.
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('.btn.primary')?.focus({ preventScroll: true })
    const felt = panel.current?.closest('.felt')
    return () => felt?.scrollTo({ top: 0 })
  }, [])
  return (
    <div className={`game-over ${tone}`} ref={panel} role="dialog" aria-modal="false" aria-labelledby="game-over-title">
      <h2 id="game-over-title">{title}</h2>
      {children && <div className="game-over-body">{children}</div>}
      <Night />
      {askHome && (
        <p className="game-over-home">
          Next time, skip the browser. <button className="link" type="button" onClick={openInstall}>Add Parlor to your Home Screen</button>
        </p>
      )}
      <div className="game-over-actions">
        <button className="btn primary" type="button" onClick={onPrimary}>{primary}</button>
        {change ? <button className="btn ghost light" type="button" onClick={change}>Change game</button> : onLobby && <button className="btn ghost light" type="button" onClick={onLobby}>Back to lobby</button>}
      </div>
    </div>
  )
}

/** True `wait` ms after `on` turns true, so a reveal can play before the end screen covers it. */
function useLater(on: boolean, wait: number) {
  const [ready, setReady] = useState(on && wait === 0)
  useEffect(() => {
    if (!on) {
      setReady(false)
      return
    }
    if (wait === 0 || reduced()) {
      setReady(true)
      return
    }
    const timer = window.setTimeout(() => setReady(true), wait)
    return () => window.clearTimeout(timer)
  }, [on, wait])
  return ready
}

/**
 * The moment before play: a placard over the felt saying who starts, so a new game or hand
 * does not open mid-move. Shows once per `cue` for about two seconds; a tap dismisses it.
 */
function Opening({ cue, title, line, delay = 0 }: { cue: string | null; title: string; line?: string; delay?: number }) {
  const [shown, setShown] = useState<{ title: string; line?: string; cue: string } | null>(null)
  const seen = useRef<string | null>(null)
  useEffect(() => {
    if (!cue || cue === seen.current) return
    seen.current = cue
    setShown({ title, line, cue })
  }, [cue])
  if (!shown) return null
  // The fade runs in CSS, so a slow or backgrounded phone cannot leave it stuck on screen.
  return (
    <div className="opening" role="status" key={shown.cue} style={delay ? { animationDelay: `${delay}ms` } : undefined} onAnimationEnd={(event) => event.target === event.currentTarget && setShown(null)}>
      <div className="opening-card">
        <strong>{shown.title}</strong>
        {shown.line && <span>{shown.line}</span>}
      </div>
    </div>
  )
}

/**
 * What a vote decided, announced once when the last vote lands: the outcome, then who voted
 * for whom. Fades on its own and never blocks the table. Not replayed when you rejoin.
 */
function VoteCall({ table }: { table: BlankView }) {
  const vote = table.lastVote
  const key = vote ? `${vote.id}:${Object.entries(vote.ballots).join()}` : null
  const seen = useRef<string | null>(key)
  const [shown, setShown] = useState<NonNullable<BlankView['lastVote']> | null>(null)
  useEffect(() => {
    if (!vote || !key || key === seen.current) return
    seen.current = key
    setShown(vote)
    cue('flip')
    // A catch is stamped onto the placard a beat after it lands.
    if (vote.outcome !== 'caught') return
    const timer = window.setTimeout(() => cue('snap'), reduced() ? 0 : paced(420))
    return () => window.clearTimeout(timer)
  }, [key])
  if (!shown) return null
  const nameOf = (id: string | null) => {
    const player = table.players.find((item) => item.id === id)
    return player ? (player.you ? 'You' : player.name) : 'Nobody'
  }
  const accused = nameOf(shown.accusedId)
  const title =
    shown.outcome === 'caught'
      ? `${accused} ${accused === 'You' ? 'were' : 'was'} the Imposter`
      : shown.accusedId
        ? `${accused} ${accused === 'You' ? 'were' : 'was'} not the Imposter`
        : 'A tie. Nobody is out'
  const line =
    shown.outcome === 'caught'
      ? accused === 'You' ? 'They caught you. One guess at the word.' : `${accused} gets one guess at the word.`
      : shown.outcome === 'escaped'
        ? 'That was the last round. The Imposter got away.'
        : `Same word. Round ${shown.round + 1} of ${table.rounds}.`
  return (
    <div className="opening announce" role="status" onAnimationEnd={(event) => event.target === event.currentTarget && setShown(null)}>
      <div className={`opening-card ${shown.outcome}`}>
        {shown.outcome === 'caught' && <em className="caught-stamp" aria-hidden="true">Caught</em>}
        <strong>{title}</strong>
        <span>{line}</span>
        <ul className="ballots">
          {Object.entries(shown.ballots).map(([voter, target]) => (
            <li key={voter} className={target === shown.accusedId ? 'hit' : ''}>
              <b>{nameOf(voter)}</b> voted <b>{nameOf(target) === 'You' ? 'you' : nameOf(target)}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** A card that flips over to show who it was, `delay` ms after it appears. */
export function RevealCard({ label, children, delay = 350, onUp }: { label: string; children: ReactNode; delay?: number; onUp?: () => void }) {
  const [up, setUp] = useState(reduced())
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setUp(true)
      onUp?.()
    }, reduced() ? 0 : delay)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div className={`reveal-card${up ? ' up' : ''}`} aria-label={label}>
      <span className="reveal-back">?</span>
      <span className="reveal-face">{children}</span>
    </div>
  )
}

/**
 * True on the render where a new deal arrives: when `key` changes, or on first load if the
 * table is still untouched (`fresh`), so the opening deal animates too.
 */
function useDeal(key: string, fresh = false, hold = 1900) {
  const seen = useRef<string | null>(fresh ? null : key)
  const [on, setOn] = useState(false)
  const changed = seen.current !== key
  // Stay on for the length of the deal, so a re-render mid-deal does not cut it short.
  useLayoutEffect(() => {
    if (seen.current === key) return
    seen.current = key
    setOn(true)
  }, [key])
  // The timer lives on its own so it is armed again if the effect above is replayed: otherwise a
  // card that comes back to the hand later would deal in a second time.
  useEffect(() => {
    if (!on) return
    const timer = window.setTimeout(() => setOn(false), hold)
    return () => window.clearTimeout(timer)
  }, [on])
  return changed || on
}

/** A small, fixed tilt for a card on a pile, so the same card always lands the same way. */
function tilt(card: Card): CSSProperties {
  let hash = 0
  for (const char of cardKey(card)) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return { '--tilt': `${((Math.abs(hash) % 70) / 10 - 3.5).toFixed(1)}deg` } as CSSProperties
}

const rankValue = (rank: number) => (rank === JOKER ? 16 : rank === 2 ? 15 : rank)
const FACE: Record<number, string> = { 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' }
const SET = ['', 'one card', 'a pair', 'three of a kind', 'four of a kind']
const COUNT_WORD = ['', 'one', 'two', 'three', 'four']

/** "Beat it: a pair above 7s, or one 2, or a joker." The way you'd say it across the table. */
function beatLine(count: number, rank: number, value: number) {
  const name = FACE[rank] ?? String(rank)
  const above = count === 1 ? `one card above ${/^[8a]/.test(name) ? 'an' : 'a'} ${name}` : `${SET[count]} above ${name}s`
  const twos = count > 1 && value < 15 ? `, or ${COUNT_WORD[count - 1]} 2${count - 1 > 1 ? 's' : ''}` : ''
  return `Beat it: ${above}${twos}, or a joker.`
}


/**
 * Drag a card up out of the hand and onto the pile to play it. A drag that is mostly upward
 * starts it (a sideways slide stays the magnifier); the card, and any it plays with, follow the
 * finger. Let go over the pile and the play goes in if it's legal; anywhere else, or an illegal
 * set, and the cards slide home.
 */
function useDragToPile(
  hand: { current: HTMLElement | null },
  pile: { current: HTMLElement | null },
  handlers: { carry: (key: string) => string[] | null; start: (keys: string[]) => void; fits: (keys: string[]) => boolean; drop: (keys: string[]) => void },
) {
  const latest = useRef(handlers)
  latest.current = handlers
  useEffect(() => {
    const el = hand.current
    if (!el) return
    let drag: { x: number; y: number; key: string; keys: string[] | null; els: HTMLElement[]; started: boolean } | null = null
    const area = () => pile.current?.closest('.pile-area') as HTMLElement | null
    const over = (x: number, y: number) => {
      const box = area()?.getBoundingClientRect()
      return Boolean(box && x > box.left - 24 && x < box.right + 24 && y > box.top - 24 && y < box.bottom + 24)
    }
    function onDown(event: PointerEvent) {
      if (event.button !== 0) return
      const card = (event.target as HTMLElement).closest<HTMLElement>('[data-card]')
      if (!card || !el!.contains(card)) return
      drag = { x: event.clientX, y: event.clientY, key: card.dataset.card!, keys: null, els: [], started: false }
    }
    function onMove(event: PointerEvent) {
      if (!drag) return
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      if (!drag.started) {
        // Up, or up and across toward the pile; a mostly sideways slide stays the magnifier.
        if (dy > -12 || Math.abs(dy) < Math.abs(dx) * 0.55) return
        const keys = latest.current.carry(drag.key)
        if (!keys) {
          drag = null
          return
        }
        drag.started = true
        drag.keys = keys
        drag.els = keys.map((key) => el!.querySelector<HTMLElement>(`[data-card="${key}"]`)).filter((item): item is HTMLElement => Boolean(item))
        latest.current.start(keys)
        for (const item of drag.els) item.classList.add('dragging')
      }
      for (const item of drag.els) {
        item.style.transform = `translate(${dx}px, ${dy}px)`
        item.style.zIndex = '30'
      }
      area()?.classList.toggle('drop-on', over(event.clientX, event.clientY))
    }
    function onUp(event: PointerEvent) {
      const current = drag
      drag = null
      if (!current?.started || !current.keys) return
      area()?.classList.remove('drop-on')
      swallowNextTap()
      const home = () => {
        for (const item of current.els) {
          const moved = item.style.transform
          item.style.transform = ''
          item.style.zIndex = ''
          item.classList.remove('dragging')
          if (!reduced()) item.animate([{ transform: moved }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', id: 'fx' })
        }
      }
      if (over(event.clientX, event.clientY) && latest.current.fits(current.keys)) {
        // The cards wait where the finger left them until the table takes the play; then they
        // leave the hand and fly onto the pile from there. If the play is refused, they go home.
        latest.current.drop(current.keys)
        window.setTimeout(() => {
          if (current.els.some((item) => item.isConnected)) home()
        }, 2500)
        return
      }
      if (over(event.clientX, event.clientY)) cue('error')
      home()
    }
    function onCancel() {
      if (drag?.started) {
        for (const item of drag.els) {
          item.style.transform = ''
          item.style.zIndex = ''
          item.classList.remove('dragging')
        }
      }
      area()?.classList.remove('drop-on')
      drag = null
    }
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  }, [hand, pile])
}

const SUIT_SIGN: Record<string, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }

/** "7♥", "10♠", "★": a card in a few characters, for a seat's line. */
function shortCard(card: Card) {
  if (card.rank === JOKER) return '★'
  return `${FACE_SHORT[card.rank] ?? card.rank}${SUIT_SIGN[card.suit] ?? ''}`
}
const FACE_SHORT: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }

/**
 * The series house rule, called out over the pile when one lands, once per series. It stays up
 * while the drops come in, then gives everyone a moment to read it and goes; at once if your
 * move comes up. When it names you, the banner names it instead (`quiet`), so nothing sits over
 * the cards you pick from.
 */
function SeriesCall({ series, ready, waiting, quiet, urgent }: { series: PresidentView['series']; ready: boolean; waiting: boolean; quiet: boolean; urgent: boolean }) {
  const seen = useRef(series?.id ?? 0)
  const [shown, setShown] = useState<number | null>(null)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (!series) {
      seen.current = 0
      return
    }
    // It waits for the play that made it to land.
    if (!ready || series.id === seen.current) return
    seen.current = series.id
    cue('pop')
    if (quiet) return
    setShown(series.id)
    setLeaving(false)
  }, [series?.id, ready])
  const mineKey = series?.mine?.map(cardKey).join() ?? ''
  useEffect(() => {
    if (shown === null || (waiting && !urgent)) return
    const stay = urgent ? 0 : paced(1400)
    const timers = [
      window.setTimeout(() => setLeaving(true), stay),
      window.setTimeout(() => setShown(null), stay + paced(300)),
    ]
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [shown, waiting, mineKey, urgent])
  if (!series || shown !== series.id) return null
  return (
    <div className={`series-call${leaving ? ' leaving' : ''}`} role="status" key={series.id}>
      <strong>{series.line}</strong>
      {series.mine && <span>You dropped {series.mine.map(shortCard).join(' ')}.</span>}
    </div>
  )
}

/** Seat titles as small badges beside a name, so the name keeps its room. The full title is its label. */
const SHORT_TITLE: Record<string, string> = { President: 'P', 'Vice President': 'VP', 'Vice Asshole': 'VA', Asshole: 'A' }
const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th']

/** Your title at the end of a round, on the felt: a seal for the top, a shrug for the bottom. */
function presidentEnding(table: PresidentView, youId: string): EndingKind {
  const name = table.seats.find((seat) => seat.id === youId)?.name
  const title = table.places.find((place) => place.name === name)?.title ?? ''
  if (title === 'President') return { kind: 'stamp', title: 'President', crown: true }
  if (title === 'Vice President') return { kind: 'stamp', title: 'Vice President', tone: 'silver' }
  if (title === 'Asshole' || title === 'Vice Asshole') return { kind: 'droop', title, line: 'this round' }
  return { kind: 'dim' }
}

/** The end of a round, said to you: where you finished, how it sounds, and what the next deal asks of you. */
function roundEnd(table: PresidentView, you: string) {
  const title = table.places.find((place) => place.name === you)?.title ?? ''
  const holder = (wanted: string) => table.places.find((place) => place.title === wanted)?.name ?? ''
  const heading =
    title === 'President'
      ? 'You’re President'
      : title === 'Asshole'
        ? 'You’re the Asshole'
        : title
          ? `You’re ${title}`
          : `${table.places[0]?.name ?? 'Nobody'} is President`
  const tone: 'win' | 'lose' | 'neutral' = title === 'President' ? 'win' : title === 'Asshole' || title === 'Vice Asshole' ? 'lose' : 'neutral'
  // The swap only reaches the vice titles at four players or more.
  const vice = table.places.length >= 4
  const next =
    title === 'Asshole'
      ? `Next round, you give ${holder('President')} your 2 best cards.`
      : title === 'President'
        ? `Next round, ${holder('Asshole')} gives you their 2 best cards.`
        : title === 'Vice Asshole' && vice
          ? `Next round, you give ${holder('Vice President')} your best card.`
          : title === 'Vice President' && vice
            ? `Next round, ${holder('Vice Asshole')} gives you their best card.`
            : ''
  return { heading, tone, next }
}

/** Your hand in the order the table deals it: low to high, jokers last. */
function arrangeHand(cards: Card[]) {
  return [...cards].sort((a, b) => rankValue(a.rank) - rankValue(b.rank) || a.suit.localeCompare(b.suit))
}

/** A card-sized box in the middle of a seat chip, where cards leave from and land. */
function seatSpot(root: HTMLElement | null, name: string) {
  const chip = root?.querySelector(`[data-seat-name="${CSS.escape(name)}"] .seat`)?.getBoundingClientRect()
  return chip ? new DOMRect(chip.left + chip.width / 2 - 15, chip.top + chip.height / 2 - 21, 30, 42) : undefined
}

interface Flight {
  id: string
  card: Card
  from: DOMRect
  to: DOMRect
  delay: number
}

/**
 * A card crossing the table face up on its own: one you give away in the swap, or drop for a
 * series. It leaves from where it sat and shrinks into where it goes.
 */
function FlyCard({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || reduced()) {
      onDone()
      return
    }
    // The shell may be the box this is fixed to, not the window: find where 0,0 sits, then place it.
    const origin = el.getBoundingClientRect()
    const { from, to } = flight
    el.style.left = `${from.left - origin.left}px`
    el.style.top = `${from.top - origin.top}px`
    el.style.visibility = 'visible'
    const dx = to.left + to.width / 2 - (from.left + from.width / 2)
    const dy = to.top + to.height / 2 - (from.top + from.height / 2)
    const scale = Math.min(1, to.height / from.height)
    const run = el.animate(
      [
        { transform: 'none', opacity: 1 },
        { opacity: 1, offset: 0.75 },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0 },
      ],
      { duration: paced(560), delay: paced(flight.delay), easing: EASE, fill: 'both', id: 'fx' },
    )
    run.onfinish = onDone
    run.oncancel = onDone
  }, [])
  return (
    <div className="fly-card" ref={ref} style={{ width: flight.from.width, height: flight.from.height }} aria-hidden="true">
      <PlayingCard card={flight.card} />
    </div>
  )
}

/** The tap hints show for your first few turns in a session, then get out of the way. */
const HINT_TURNS = 3
function hintTurns() {
  try {
    return Number(sessionStorage.getItem('parlor-president-hints')) || 0
  } catch {
    return 0
  }
}
function countHintTurn() {
  try {
    sessionStorage.setItem('parlor-president-hints', String(hintTurns() + 1))
  } catch {
    // Without storage the hints just stay.
  }
}

/**
 * When each community card turns over, in ms from the first one this view: the flop's three
 * together (a beat apart), then the turn, then the river. An all-in runout plays street by street.
 */
const streetAt = (index: number) => (index < 3 ? index * 120 : index === 3 ? 820 : 1520)

/** President's deal on screen: the riffle, then the cards going out. The placard waits for both. */
const SHUFFLE_MS = 900
const DEALT_MS = 1200
/** The deal is done when the last card of your hand has landed. */
const DEAL_MS = 1700
/** One trade in the swap after another, so each can be followed. */
const SWAP_GAP = 700
/** How long a play takes to fly onto the pile. */
const FLIGHT_MS = 440

function President({ table, onAction, onLobby, away, youId }: GameProps<PresidentView>) {
  const [picked, setPicked] = useState<string[]>([])
  const handBox = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const stageBox = useRef<HTMLDivElement>(null)
  // On a short screen there is little room above the hand: picked cards still wait in the middle,
  // smaller, and dip into the top of the hand rather than cover the pile you're trying to beat.
  const [tight, setTight] = useState(false)
  /** The hand's width, and the height it shares with the space above it, however it is laid out. */
  const [area, setArea] = useState({ width: 0, room: 0 })
  useLayoutEffect(() => {
    const box = stageBox.current
    const held = handBox.current
    if (!box || !held) return
    const check = () => {
      setTight(box.clientHeight < 104)
      const width = held.clientWidth
      const room = box.clientHeight + held.offsetHeight
      setArea((was) => (was.width === width && was.room === room ? was : { width, room }))
      // The room between the pile and the hand, so the picked cards can sit in it.
      box.style.setProperty('--room', `${box.clientHeight}px`)
    }
    check()
    const watch = new ResizeObserver(check)
    watch.observe(box)
    watch.observe(held)
    return () => watch.disconnect()
  }, [])
  const feltRef = useRef<HTMLDivElement>(null)
  const pileRef = useRef<HTMLDivElement>(null)
  const rects = useCardRects(feltRef)
  const youName = table.seats.find((seat) => seat.id === youId)?.name ?? ''
  const nameOf = (name: string) => (name === youName ? 'You' : name)

  // The swap plays out one trade at a time after the deal. Until a trade is shown, your hand and
  // the seat counts read as if it hadn't happened yet, so nothing changes hands off screen.
  const [revealed, setRevealed] = useState(table.swaps.length)
  const pending = table.swaps.slice(revealed)
  let shownHand = table.yourHand
  for (const swap of [...pending].reverse()) {
    if (!swap.cards) continue
    const keys = new Set(swap.cards.map(cardKey))
    if (swap.to === youName) shownHand = shownHand.filter((card) => !keys.has(cardKey(card)))
    if (swap.from === youName) shownHand = [...shownHand, ...swap.cards]
  }
  if (pending.length) shownHand = arrangeHand(shownHand)
  const countOf = (seat: PresidentView['seats'][number]) =>
    seat.cards + pending.reduce((sum, swap) => sum + (swap.from === seat.name ? swap.count : 0) - (swap.to === seat.name ? swap.count : 0), 0)

  // Before the first play of a round the whole deck is still held.
  const untouched = !table.trick && !table.between && table.seats.reduce((sum, seat) => sum + seat.cards, 0) >= 52
  // A big hand splits into two rows, so every card keeps a strip wide enough to tap: always on a
  // phone, and on a wider screen when there is the height for it.
  const onPhone = typeof innerWidth !== 'undefined' && innerWidth < 540
  const laid = useRef<{ window: string; layout: HandLayout }>({ window: '', layout: 'one' })
  const size = typeof innerWidth === 'undefined' ? '' : `${innerWidth}x${innerHeight}`
  const layout = onPhone
    ? shownHand.length > 9 ? 'small' : 'one'
    : area.room === 0 ? laid.current.layout : handLayout(shownHand.length, area.width, area.room, untouched || laid.current.window !== size ? undefined : laid.current.layout)
  useLayoutEffect(() => {
    if (area.room > 0) laid.current = { window: size, layout }
  })
  const compact = layout === 'small'
  const half = layout === 'one' ? shownHand.length : Math.ceil(shownHand.length / 2)
  // Picked cards leave the hand for the space above it. The others stay in their own row, so
  // nothing changes places under your finger.
  const rows = (layout === 'one' ? [shownHand] : [shownHand.slice(0, half), shownHand.slice(half)]).map((row) => row.filter((card) => !picked.includes(cardKey(card))))
  const space = useFit(handBox, Math.max(...rows.map((row) => row.length)), compact ? 56 : 68, 6, 14)
  useMagnify(handBox)
  // One deal per round. `untouched` only says whether this screen saw the deal happen (not a
  // rejoin mid-round); it must not be part of the key, or the first card played would deal again.
  const dealing = useDeal(String(table.round), untouched, paced(DEAL_MS))
  const lastTrick = usePrevious(table.trick)
  const lastSeats = usePrevious(table.seats)
  const [sweep, setSweep] = useState<Card[] | null>(null)
  // Earlier plays on this pile stay underneath, so everyone sees what the new play beat. The
  // fourth one down fades out before it goes.
  const [under, setUnder] = useState<Card[][]>([])
  const [shuffling, setShuffling] = useState(false)
  const seatsRef = useRef<HTMLDivElement>(null)
  const lastCleared = useRef<string | null>(null)
  const clearedByJoker = useRef(false)
  const [flying, setFlying] = useState<Flight[]>([])
  const fly = (flights: Flight[]) => {
    if (flights.length) setFlying((current) => [...current, ...flights])
  }

  // A fresh turn, a swap, or a series to drop for starts with nothing picked.
  const dropping = table.dropCount > 0
  const pileKey = `${table.trick?.cards.map(cardKey).join() ?? ''}:${table.cleared?.seq ?? 0}`
  useEffect(() => {
    setPicked([])
  }, [table.round, pileKey, table.giving, table.canPlay, table.dropCount])

  // The play that cleared the pile stays on top for a moment, so everyone sees it land, then the
  // whole pile turns over and goes.
  const [closing, setClosing] = useState<{ name: string; cards: Card[] } | null>(null)
  const top = table.trick ?? closing
  const topKey = top ? top.cards.map(cardKey).join() : ''
  const lastTopKey = usePrevious(topKey)
  // The last play lands and the pile turns over before the round's end comes up over it.
  const roundIn = useLater(Boolean(table.between) && !closing && !sweep, paced(150))

  // A play is in the air until it lands: the turn passes when it does, not as it sets off.
  const [landing, setLanding] = useState(false)

  // A play flies from your hand, or from the player's seat, onto the pile.
  useLayoutEffect(() => {
    const pile = pileRef.current
    if (!pile || !top || topKey === lastTopKey) return
    // From someone else's seat, a card-sized start in the middle of their name, not the whole chip.
    const seat = seatSpot(feltRef.current, top.name)
    const cards = pile.querySelectorAll<HTMLElement>('.pile-top [data-card]')
    cards.forEach((el, index) => {
      const from = rects.take(el.dataset.card!) ?? seat
      if (from) flyFrom(el, from, FLIGHT_MS, index * 70)
    })
    // Each card laid on the same pile lands a little higher than the last.
    cue('snap', Math.min(6, under.length + 1))
    if (reduced()) return
    const lands = paced(FLIGHT_MS + 70 * Math.max(0, cards.length - 1))
    setLanding(true)
    const timers = [window.setTimeout(() => setLanding(false), lands)]
    // A joker gets a beat of its own: it lands, swells, and the table hears it.
    if (top.cards.length === 1 && top.cards[0].rank === JOKER) {
      cards[0]?.animate([{ scale: '1' }, { scale: '1.16', offset: 0.4 }, { scale: '1' }], { duration: paced(420), delay: lands, easing: EASE, id: 'fx' })
      timers.push(window.setTimeout(() => cue('pop'), lands))
    }
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
      setLanding(false)
    }
  }, [topKey])

  // Each new play pushes the one it beat underneath.
  useEffect(() => {
    if (lastTrick && table.trick && lastTrick.cards.map(cardKey).join() !== table.trick.cards.map(cardKey).join()) {
      setUnder((current) => [...current, lastTrick.cards].slice(-4))
    }
  }, [table.trick])

  // What each seat last said on the pile stays a moment when it clears, then fades, so the
  // bubbles don't all vanish at once. The pass that ended the pile gets its say too.
  const [fading, setFading] = useState<Record<string, string>>({})
  const fadeTimer = useRef<number | undefined>(undefined)

  // The pile clears: show the play that closed it, if it hasn't been seen yet, then sweep.
  const clearedSeq = table.cleared?.seq ?? 0
  const seenClear = useRef(clearedSeq)
  const closeTimer = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    const cleared = table.cleared
    if (!cleared || cleared.seq === seenClear.current) return
    seenClear.current = cleared.seq
    window.clearTimeout(closeTimer.current)
    lastCleared.current = cleared.name
    clearedByJoker.current = cleared.byJoker
    const said: Record<string, string> = {}
    for (const seat of lastSeats) {
      const line = seat.passed ? 'Passed' : seat.played ? seat.played.map(shortCard).join(' ') : ''
      if (line) said[seat.id] = line
      if (seat.turn && !cleared.byJoker && seat.name !== cleared.name) said[seat.id] = 'Passed'
    }
    if (!reduced()) {
      setFading(said)
      window.clearTimeout(fadeTimer.current)
      fadeTimer.current = window.setTimeout(() => setFading({}), paced(900))
    }
    const shown = lastTrick?.cards ?? []
    const piled = under
    if (shown.map(cardKey).join() === cleared.cards.map(cardKey).join()) {
      setSweep([...piled.flat(), ...shown])
      setUnder([])
      return
    }
    setUnder(shown.length ? [...piled, shown].slice(-4) : piled)
    setClosing({ name: cleared.name, cards: cleared.cards })
    // A joker is held up longer: it's the biggest play there is.
    closeTimer.current = window.setTimeout(() => {
      setClosing(null)
      setSweep([...piled.flat(), ...shown, ...cleared.cards])
      setUnder([])
    }, reduced() ? 300 : paced(cleared.byJoker ? 1100 : 600) + paced(FLIGHT_MS))
  }, [clearedSeq])
  useEffect(() => () => {
    window.clearTimeout(closeTimer.current)
    window.clearTimeout(fadeTimer.current)
  }, [])

  // The pile goes once its last card has finished sliding away.
  useEffect(() => {
    if (!sweep) return
    const timer = window.setTimeout(() => setSweep(null), reduced() ? 900 : paced(1200 + 40 * (sweep.length - 1)) + 60)
    return () => window.clearTimeout(timer)
  }, [sweep])

  // A new round: the deck is split and riffled together on the pile, then dealt: card backs
  // travel to the other seats while your hand comes in.
  const shuffleMs = paced(SHUFFLE_MS)
  useLayoutEffect(() => {
    if (!dealing) return
    const quick = reduced()
    setShuffling(!quick)
    setRevealed(0)
    const timers = [
      window.setTimeout(() => cue('shuffle'), quick ? 0 : paced(380)),
      window.setTimeout(() => setShuffling(false), quick ? 0 : shuffleMs),
      window.setTimeout(() => cue('deal'), quick ? 0 : shuffleMs),
    ]
    const pile = pileRef.current
    const flights: (() => void)[] = []
    seatsRef.current?.querySelectorAll('[data-seat]').forEach((seat, index) => {
      if (seat.classList.contains('you')) return
      // flyToken paces these itself.
      flights.push(flyToken(pile, seat, 'card-fly', 3, { delay: SHUFFLE_MS + index * 60, gap: 110, duration: 380 }))
    })
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
      flights.forEach((cancel) => cancel())
    }
  }, [dealing])

  /** Where every card in your hand and on the stage sits, so a change can slide cards to their new places. */
  const before = useRef<Map<string, DOMRect> | null>(null)
  function places() {
    const found = new Map<string, DOMRect>()
    for (const box of [handBox.current, stageRef.current]) {
      box?.querySelectorAll<HTMLElement>('[data-card]').forEach((el) => found.set(el.dataset.card!, el.getBoundingClientRect()))
    }
    return found
  }
  function snapshot() {
    before.current = places()
  }

  // The swap, one trade at a time once the deal is in: your cards leave for the other seat face
  // up, theirs fly into your hand, and trades between others go across as card backs.
  const lastReveal = useRef(0)
  const arriving = useRef<{ keys: string[]; from: DOMRect | undefined } | null>(null)
  useLayoutEffect(() => {
    if (revealed > table.swaps.length) {
      setRevealed(table.swaps.length)
      return
    }
    if (dealing || revealed >= table.swaps.length) return
    const step = () => {
      const swap = table.swaps[revealed]
      const root = feltRef.current
      lastReveal.current = performance.now()
      cue('deal')
      if (swap.cards && swap.from === youName) {
        const at = places()
        const to = seatSpot(root, swap.to)
        if (to) fly(swap.cards.flatMap((card, index) => {
          const from = at.get(cardKey(card)) ?? rects.take(cardKey(card))
          return from ? [{ id: `swap-${table.round}-${revealed}-${cardKey(card)}`, card, from, to, delay: index * 90 }] : []
        }))
      } else if (swap.cards && swap.to === youName) {
        arriving.current = { keys: swap.cards.map(cardKey), from: seatSpot(root, swap.from) }
      } else {
        const giver = root?.querySelector(`[data-seat-name="${CSS.escape(swap.from)}"] .seat`) ?? null
        const taker = root?.querySelector(`[data-seat-name="${CSS.escape(swap.to)}"] .seat`) ?? null
        flyToken(giver, taker, 'card-fly', swap.count, { gap: 90, duration: 520 })
      }
      snapshot()
      setRevealed(revealed + 1)
    }
    // A card you just gave back goes at once; otherwise each trade waits for the one before.
    const wait = paced(SWAP_GAP) - (performance.now() - lastReveal.current)
    if (wait <= 0 || reduced()) {
      step()
      return
    }
    const timer = window.setTimeout(step, wait)
    return () => window.clearTimeout(timer)
  }, [revealed, table.swaps.length, dealing])

  // Cards slide to their new places when you pick one, or when the swap changes your hand. Cards
  // you're given fly in from the seat that gave them.
  useLayoutEffect(() => {
    const was = before.current
    before.current = null
    const coming = arriving.current
    arriving.current = null
    if (!was || reduced()) return
    for (const box of [handBox.current, stageRef.current]) {
      box?.querySelectorAll<HTMLElement>('[data-card]').forEach((el) => {
        const key = el.dataset.card!
        const index = coming?.keys.indexOf(key) ?? -1
        if (index >= 0 && coming?.from) flyFrom(el, coming.from, 560, index * 90)
        else {
          const from = was.get(key)
          if (from) flyFrom(el, from, 300)
        }
      })
    }
  }, [picked, revealed])

  // Who goes out, and in what place, once their last card lands. Going out first is a moment.
  const [outShown, setOutShown] = useState<string[]>(() => table.seats.filter((seat) => seat.out).map((seat) => seat.id))
  const [outNow, setOutNow] = useState<string[]>([])
  const [firstOut, setFirstOut] = useState<number | null>(null)
  const counts = useRef(new Map<string, number>())
  useEffect(() => setOutShown([]), [table.round])
  useEffect(() => {
    if (table.between) return
    const fresh = table.seats.filter((seat) => seat.out && !outShown.includes(seat.id))
    if (!fresh.length) return
    const timer = window.setTimeout(() => {
      setOutShown((list) => [...list, ...fresh.map((seat) => seat.id)])
      setOutNow(fresh.map((seat) => seat.id))
      const you = fresh.find((seat) => seat.id === youId)
      if (you?.place === 1) setFirstOut(table.round)
      cue(you?.place === 1 ? 'win' : 'pop')
    }, reduced() ? 0 : paced(FLIGHT_MS + 20))
    return () => window.clearTimeout(timer)
  }, [table.seats, table.between])
  useEffect(() => {
    if (!outNow.length) return
    const timer = window.setTimeout(() => setOutNow([]), paced(1800))
    return () => window.clearTimeout(timer)
  }, [outNow])

  // Series drops leave the seats for the pile as they come in: card backs from the others, your
  // own cards face up.
  const lastWaiting = usePrevious(table.dropWaiting)
  useLayoutEffect(() => {
    const done = lastWaiting.filter((name) => !table.dropWaiting.includes(name))
    for (const name of done) {
      if (name === youName) {
        const to = pileRef.current?.getBoundingClientRect()
        if (to) fly((table.series?.mine ?? []).flatMap((card, index) => {
          const from = rects.take(cardKey(card))
          return from ? [{ id: `drop-${table.series?.id}-${cardKey(card)}`, card, from, to, delay: index * 80 }] : []
        }))
        continue
      }
      const was = lastSeats.find((seat) => seat.name === name)?.cards ?? 0
      const now = table.seats.find((seat) => seat.name === name)?.cards ?? 0
      const chip = feltRef.current?.querySelector(`[data-seat-name="${CSS.escape(name)}"] .seat`) ?? null
      flyToken(chip, pileRef.current, 'card-fly', Math.max(1, was - now), { gap: 90, duration: 460 })
    }
  }, [table.dropWaiting.join()])

  /**
   * Tapping a card: a picked card comes back out; another card of the same rank joins the set
   * while there is room for it; anything else starts a fresh pick with just that card.
   */
  const toggle = (card: Card) => {
    const key = cardKey(card)
    snapshot()
    const same = table.yourHand.find((item) => cardKey(item) === picked[0])?.rank === card.rank
    if (picked.includes(key)) cue('tap')
    else cue('pick', same || table.giving || dropping ? picked.length : 0)
    setPicked((current) => {
      if (current.includes(key)) return current.filter((item) => item !== key)
      if (table.giving) return current.length < table.giveCount ? [...current, key] : [...current.slice(1), key]
      if (dropping) return current.length < table.dropCount ? [...current, key] : [...current.slice(1), key]
      const first = table.yourHand.find((item) => cardKey(item) === current[0])
      const room = table.trick ? table.trick.cards.length : 4
      if (first && first.rank === card.rank && card.rank !== JOKER && current.length < room) return [...current, key]
      return [key]
    })
  }

  // The table is yours to act on once the deal and the swap are in and the last play has landed.
  // Until then the cards stay put: nothing to tap under the shuffle.
  const swapShown = revealed >= table.swaps.length
  // A play that has only just arrived is in the air from this very render on.
  const inFlight = landing || Boolean(top && topKey !== lastTopKey && !reduced())
  const live = !dealing && swapShown && !inFlight
  const yourMove = table.canPlay && live
  const trickCount = table.trick?.cards.length ?? null
  const topValue = table.trick ? rankValue(table.trick.cards[0].rank) : 0
  /** Whether these cards, as a set, make a play (or a gift) the table would take. */
  const readyFor = (keys: string[]) => {
    const set = table.yourHand.filter((card) => keys.includes(cardKey(card)))
    if (set.length !== keys.length || set.length === 0) return false
    if (table.giving) return set.length === table.giveCount
    if (dropping) return set.length === table.dropCount
    if (set.length === 1 && set[0].rank === JOKER) return true
    if (set.some((card) => card.rank !== set[0].rank)) return false
    // One fewer 2s than the pile's count beats a bigger set (one 2 beats a pair).
    if (trickCount && trickCount >= 2 && topValue < 15 && set.length === trickCount - 1 && set[0].rank === 2) return true
    if (trickCount) return set.length === trickCount && rankValue(set[0].rank) > topValue
    return set.length <= 4
  }
  const chosen = table.yourHand.filter((card) => picked.includes(cardKey(card)))
  const pickedJoker = chosen.length === 1 && chosen[0].rank === JOKER
  const twosOverSet = Boolean(trickCount && trickCount >= 2 && topValue < 15 && chosen.length === trickCount - 1 && chosen.every((card) => card.rank === 2))
  const ready = readyFor(picked)
  /** Whether this card can be part of a play right now, whatever is already picked. */
  const legal = (card: Card) => {
    if (dropping) return true
    if (!table.canPlay) return false
    if (table.giving) return true
    // A joker goes on its own, any time.
    if (card.rank === JOKER) return true
    if (!table.trick) return true
    const value = rankValue(card.rank)
    const twos = table.yourHand.filter((item) => item.rank === 2).length
    if (card.rank === 2 && topValue < 15 && table.trick.cards.length >= 2 && twos >= table.trick.cards.length - 1) return true
    if (value <= topValue) return false
    return table.yourHand.filter((item) => item.rank === card.rank).length >= table.trick.cards.length
  }
  // Nothing in your hand can go on this pile: Pass becomes the button to press.
  const stuck = Boolean(table.canPlay && table.canPass && !table.giving && table.trick && !table.yourHand.some(legal))

  // Your turn sounds when it really starts: the card before has landed and the buttons are up.
  const yourCue = (yourMove || (dropping && live)) && !table.between
  const hadCue = useRef(false)
  const [hinting, setHinting] = useState(false)
  useEffect(() => {
    if (yourCue && !hadCue.current) {
      cue('turn')
      // Decided once per turn, so the hint doesn't vanish halfway through one.
      setHinting(hintTurns() < HINT_TURNS)
      countHintTurn()
    }
    hadCue.current = yourCue
  }, [yourCue])

  // The caption is about the pile: what's on it, or why it just cleared and who leads now.
  function pileCaption() {
    if (table.between) return ''
    if (table.trick) return `${nameOf(table.trick.name)} played`
    if (closing) {
      const who = nameOf(closing.name)
      return clearedByJoker.current ? `${who} ${who === 'You' ? 'play' : 'plays'} the joker. It takes the pile.` : `${who} played last.`
    }
    const leader = table.seats.find((seat) => seat.turn)
    if (sweep && lastCleared.current && leader) {
      // "Everyone's had a turn. Cho played last, so Cho leads." Or "you", when it's you.
      const leaderName = leader.id === youId ? 'you' : leader.name
      const who = leaderName === 'you' ? 'you lead' : `${leaderName} leads`
      if (clearedByJoker.current) return `The joker takes the pile. ${leaderName === 'you' ? 'You lead' : `${leaderName} leads`}.`
      const played = lastCleared.current === leader.name ? `${leaderName === 'you' ? 'You' : lastCleared.current} played last, so ${who}.` : `${who.charAt(0).toUpperCase()}${who.slice(1)}.`
      return `Everyone’s had a turn. ${played}`
    }
    return ''
  }

  // The cards stay where they are until the table takes the play: then they leave your hand and
  // fly from exactly there onto the pile. (A refused play leaves them picked, to try again.)
  function play(keys = picked) {
    rects.remember()
    onAction({ type: 'play', cards: keys })
  }

  /** What a drag from this card carries: the picked set it belongs to, or the set it makes. */
  function dragSet(key: string): string[] | null {
    if (!yourMove || table.giving) return null
    if (picked.includes(key)) return picked
    const card = table.yourHand.find((item) => cardKey(item) === key)
    if (!card || !legal(card)) return null
    if (card.rank === JOKER || !trickCount) return [key]
    const same = [card, ...table.yourHand.filter((item) => item.rank === card.rank && cardKey(item) !== key)].map(cardKey)
    if (same.length >= trickCount && rankValue(card.rank) > topValue) return same.slice(0, trickCount)
    if (card.rank === 2 && same.length >= trickCount - 1) return same.slice(0, trickCount - 1)
    return null
  }
  const canDropHere = yourMove && !table.giving && !stuck
  // Cards can still be dragged straight from the hand, or from the stage, onto the pile. A drag
  // leaves the pick alone, so the dragged cards stay where the finger took them from.
  const dragging = {
    carry: dragSet,
    start: () => undefined,
    fits: (keys: string[]) => canDropHere && readyFor(keys),
    drop: (keys: string[]) => play(keys),
  }
  useDragToPile(handBox, pileRef, dragging)
  useDragToPile(stageRef, pileRef, dragging)
  // 2s answer a set with one card fewer: one 2 short of that still needs one more.
  const twosShort = Boolean(trickCount && trickCount >= 2 && topValue < 15 && chosen.length > 0 && chosen.every((card) => card.rank === 2))
  const need = dropping
    ? table.dropCount - chosen.length
    : table.giving
    ? table.giveCount - chosen.length
    : twosShort
      ? Math.max(0, trickCount! - 1 - chosen.length)
      : trickCount && chosen.length < trickCount ? trickCount - chosen.length : 0
  const stageLine = !live
    ? ''
    : dropping
    ? chosen.length === 0 ? `Pick ${table.dropCount === 1 ? 'a card' : `${table.dropCount} cards`} to drop.` : ready ? '' : `Pick ${need} more.`
    : !table.canPlay
    ? ''
    : chosen.length === 0
      ? stuck || table.giving || !hinting ? '' : 'Tap a card to pick it.'
      : ready
        ? table.giving || !hinting ? '' : 'Tap the pile or Play.'
        : need > 0 ? `Pick ${need} more.` : 'Tap a card to take it back.'

  // The banner says who acts, and changes only when the table has caught up: it holds what it
  // said while a card is in the air or cards are changing hands.
  const heldBanner = useRef('')
  if (dealing) heldBanner.current = ''
  else if (live) {
    const leader = table.seats.find((seat) => seat.turn)
    heldBanner.current = table.needClub && leader ? (leader.id === youId ? 'Your lead' : `${leader.name} leads`) : table.banner
  }
  // A series has its own call over the pile, and the banner keeps out of its way. When the series
  // names you, the banner names the series instead, so the call never covers your hand.
  // Both wait, like the call, for the play that made the series to land.
  const seriesYours = !inFlight && table.dropWaiting.length > 0 && (dropping || Boolean(table.series?.mine))
  const banner = seriesYours ? table.series?.line.split(':')[0] ?? '' : table.dropWaiting.length > 0 && !inFlight ? '' : heldBanner.current.replace(/\.$/, '')

  // Who the table is waiting on: whoever is up, or, while a play lands, whoever made it.
  const turnSeat = dealing || table.between ? undefined : inFlight && top ? table.seats.find((seat) => seat.name === top.name) : table.seats.find((seat) => seat.turn)
  const waitLine = table.dropWaiting.length && !inFlight
    ? `${listOf(table.dropWaiting.map((name, index) => (name !== youName ? name : index ? 'you' : 'You')))} ${table.dropWaiting.length === 1 && table.dropWaiting[0] !== youName ? 'is' : 'are'} choosing`
    : turnSeat && turnSeat.id !== youId
      ? `${turnSeat.name} is thinking`
      : ''

  // The header holds the turn with the board while a play is in the air.
  const holding = inFlight && top && !dealing && !table.between ? top.name : null
  useLayoutEffect(() => {
    holdMove(holding === null ? null : holding === youName ? { text: 'Your move', yours: true } : { text: `${holding}’s move`, yours: false })
  }, [holding])
  useEffect(() => () => holdMove(null), [])

  const end = roundEnd(table, youName)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => setLeaving(false), [table.round])
  // The end sheet slides away, then the next deal starts.
  function nextRound() {
    if (leaving) return
    if (reduced()) {
      onAction({ type: 'continue' })
      return
    }
    setLeaving(true)
    window.setTimeout(() => onAction({ type: 'continue' }), paced(260))
  }

  return (
    <Felt kind={`president${leaving ? ' leaving' : ''}`} said={table.log.at(-1)}>
      {(() => {
        const starter = table.seats.find((seat) => seat.turn)
        const you = starter?.id === youId
        const name = you ? 'You' : starter?.name ?? 'Someone'
        // After the first round, the swap is the opening: the cards travelling say it.
        return (
          <Opening
            cue={dealing && !table.between && table.swaps.length === 0 && starter ? `president:${table.round}` : null}
            delay={paced(DEALT_MS)}
            title={`${name} ${you ? 'start' : 'starts'}`}
            line={table.round === 1 ? `${you ? 'You hold' : 'Holding'} the 3 of clubs.` : `The President leads round ${table.round}.`}
          />
        )
      })()}
      <div ref={feltRef} className="felt-inner">
        <div className="seats" ref={seatsRef} data-count={table.seats.length}>
          {table.seats.map((seat) => {
            const out = seat.out && (outShown.includes(seat.id) || table.between)
            if (!seat.out) counts.current.set(seat.id, countOf(seat))
            const left = seat.out ? counts.current.get(seat.id) ?? 0 : countOf(seat)
            const sub = dealing
              ? null
              : out
                ? seat.place ? `Out ${ORDINAL[seat.place] ?? seat.place}` : 'Out'
                : table.dropWaiting.includes(seat.name)
                  ? 'Choosing a drop'
                  : `${left} card${left === 1 ? '' : 's'}`
            const saying = seat.passed ? 'Passed' : seat.played ? seat.played.map(shortCard).join(' ') : null
            const said = saying ?? fading[seat.id] ?? null
            return (
              <div key={seat.id} data-seat-name={seat.name} className={`seat-wrap${outNow.includes(seat.id) ? ' out-now' : ''}${!saying && said ? ' said-leaving' : ''}`}>
                <SeatChip
                  id={seat.id}
                  name={seat.id === youId ? 'You' : seat.name}
                  you={seat.id === youId}
                  active={seat.id === turnSeat?.id}
                  away={away.has(seat.id)}
                  dim={out && !outNow.includes(seat.id)}
                  marks={seat.title ? <i className="tag" title={seat.title} aria-label={seat.title}>{SHORT_TITLE[seat.title] ?? seat.title}</i> : null}
                  sub={sub === null ? ' ' : <span className="seat-sub" key={sub}>{sub}</span>}
                  said={said}
                />
              </div>
            )
          })}
        </div>
        {/* At the end of a round the panel below lists the places; the felt doesn't repeat them. */}
        {!table.between && <h2 className={`banner${seriesYours ? ' series' : ''}`} key={banner}>{banner || ' '}</h2>}
        {yourMove && table.needClub && !table.trick && <p className="rule">Lead anything you like.</p>}
        {yourMove && table.trick && !table.giving && (
          <p className="rule">
            {beatLine(table.trick.cards.length, table.trick.cards[0].rank, topValue)}
          </p>
        )}
        {(() => {
          // The swap, told to you, a line at a time as each trade is shown.
          const note = table.swaps.length ? table.swaps.slice(0, revealed).map((swap) => swap.line).filter(Boolean).join(' ') : table.note
          return note ? <p className="note">{note}</p> : null
        })()}
        <div
          className={`pile-area${canDropHere && ready ? ' can-drop' : ''}`}
          onClick={canDropHere && ready ? () => play() : undefined}
          role={canDropHere && ready ? 'button' : undefined}
          aria-label={canDropHere && ready ? 'Play the picked cards' : undefined}
          tabIndex={canDropHere && ready ? 0 : undefined}
          onKeyDown={(event) => canDropHere && ready && (event.key === 'Enter' || event.key === ' ') && play()}
        >
          <SeriesCall series={table.series} ready={!inFlight} waiting={table.dropWaiting.length > 0} quiet={seriesYours} urgent={yourMove} />
          <p className="pile-caption">{pileCaption() || ' '}</p>
          <div className="board-row pile-row" ref={pileRef}>
            {shuffling ? (
              <div className="shuffle" aria-hidden="true">
                {Array.from({ length: 8 }, (_, index) => <CardBack key={index} className={index % 2 ? 'right' : 'left'} style={{ '--i': index } as CSSProperties} />)}
              </div>
            ) : (
              <>
                {top && under.map((play, depth) => (
                  <div key={play.map(cardKey).join()} className="pile-under" data-depth={under.length - depth} style={{ '--depth': under.length - depth } as CSSProperties} aria-hidden="true">
                    {play.map((card) => <PlayingCard key={cardKey(card)} card={card} style={tilt(card)} />)}
                  </div>
                ))}
                {top && (
                  <div className="pile-top">
                    {top.cards.map((card) => <PlayingCard key={cardKey(card)} card={card} style={tilt(card)} />)}
                  </div>
                )}
                {sweep && (
                  <div className="sweep-pile" aria-hidden="true">
                    {sweep.map((card, index) => (
                      <div key={`sweep-${cardKey(card)}`} className="sweep-card" style={{ ...tilt(card), '--i': index } as CSSProperties}>
                        <PlayingCard card={card} />
                        <CardBack className="sweep-back" />
                      </div>
                    ))}
                  </div>
                )}
                {!top && !sweep && !table.between && <div className="slot ghost" aria-hidden="true" />}
              </>
            )}
          </div>
        </div>
        <div className={`stage${chosen.length ? ' on' : ''}${Number(table.dropCount) > 0 ? ' drop' : ''}${tight ? ' tight' : ''}`} ref={stageBox} aria-label="Picked cards">
          <div className="stage-float" ref={stageRef}>
            {chosen.length > 0 && (
              <div className="stage-cards">
                {chosen.map((card) => (
                  <PlayingCard key={cardKey(card)} card={card} className="staged" onClick={() => toggle(card)} />
                ))}
              </div>
            )}
            {stageLine && <p className="stage-line">{stageLine}</p>}
          </div>
        </div>
        <div className={`hand fit draggable${layout === 'one' ? '' : ` two-rows ${onPhone ? '' : layout}`}${compact ? ' compact' : ''}`} ref={handBox} style={{ '--space': `${space}px`, '--d0': `${shuffleMs}ms`, '--step': 'calc(20ms * var(--speed))' } as CSSProperties}>
          {rows.map((row, rowIndex) => (
            <div key={rowIndex} className="hand-row">
              {row.map((card, index) => (
                <PlayingCard
                  key={cardKey(card)}
                  card={card}
                  dead={!dealing && swapShown && (!live || !legal(card))}
                  onClick={live && legal(card) ? () => toggle(card) : undefined}
                  className={dealing ? 'deal-in' : ''}
                  style={{ '--i': rowIndex * half + index } as CSSProperties}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      {flying.map((flight) => (
        <FlyCard key={flight.id} flight={flight} onDone={() => setFlying((current) => current.filter((item) => item.id !== flight.id))} />
      ))}
      {firstOut === table.round && !table.between && <Finish key={`out-${table.round}`} ending={{ kind: 'stamp', title: 'Out first', crown: true }} />}
      {table.between && roundIn && <Finish key={`round-${table.round}`} ending={presidentEnding(table, youId)} />}
      {table.between && !roundIn ? (
        <div className="dock" />
      ) : table.between ? (
        <GameOver
          title={end.heading}
          tone={end.tone}
          primary={`Deal round ${table.round + 1}`}
          onPrimary={nextRound}
          onLobby={onLobby}
        >
          <ol className="places">
            {table.places.map((place) => (
              <li key={place.name}><b>{nameOf(place.name)}</b>{place.title && <span>{place.title}</span>}</li>
            ))}
          </ol>
          {end.next && <p className="places-next">{end.next}</p>}
        </GameOver>
      ) : (
        <div className="dock">
          {dropping && live ? (
            <button className="btn primary" type="button" disabled={!ready} onClick={() => {
              rects.remember()
              onAction({ type: 'drop', cards: picked })
            }}>
              Drop {table.dropCount === 1 ? 'it' : table.dropCount}
            </button>
          ) : yourMove && !dropping && table.dropWaiting.length === 0 ? (
            <>
              {table.canPass && (
                <button className={`btn${stuck ? ' primary' : ''}`} type="button" onClick={() => onAction({ type: 'pass' })}>
                  {stuck ? 'Pass, nothing beats it' : 'Pass'}
                </button>
              )}
              {!stuck && (
                <button className="btn primary" type="button" disabled={!ready} onClick={() => play()}>
                  {table.giving ? `Give ${table.giveCount}` : pickedJoker ? 'Play the joker' : twosShort && !twosOverSet ? `Play ${trickCount! - 1}` : picked.length > 1 ? `Play ${picked.length}` : trickCount && trickCount > 1 && !twosOverSet ? `Play ${trickCount}` : 'Play'}
                </button>
              )}
            </>
          ) : waitLine ? (
            <p className="dock-wait" key={waitLine}>{waitLine}</p>
          ) : null}
        </div>
      )}
    </Felt>
  )
}

const OWNER_NAME: Record<string, string> = { a: 'Red', b: 'Blue', neutral: 'Neutral', snare: 'Snare' }

/** True for `ms` after `key` changes to a new non-empty value: a beat to let something finish. */
function useBriefly(key: string, ms: number) {
  const [on, setOn] = useState('')
  const seen = useRef(key)
  useLayoutEffect(() => {
    if (key === seen.current) return
    seen.current = key
    if (!key || reduced()) return
    setOn(key)
    const timer = window.setTimeout(() => setOn(''), ms)
    return () => window.clearTimeout(timer)
  }, [key])
  return key !== '' && on === key
}

/**
 * Codeword tiles keep one size: a word that doesn't fit its tile shrinks just enough to fit,
 * instead of breaking mid-word or setting every long word smaller than its neighbours.
 */
function useTileFit(board: RefObject<HTMLElement | null>, words: string) {
  useLayoutEffect(() => {
    const root = board.current
    if (!root) return
    let width = 0
    const fit = () => {
      if (root.clientWidth === width) return
      width = root.clientWidth
      for (const span of root.querySelectorAll<HTMLElement>('.tile > span')) {
        span.style.fontSize = ''
        let size = parseFloat(getComputedStyle(span).fontSize)
        while (span.scrollWidth > span.clientWidth + 0.5 && size > 9) {
          size -= 0.5
          span.style.fontSize = `${size}px`
        }
      }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(root)
    return () => observer.disconnect()
  }, [words])
}

/** Where a form that just appeared takes focus: on a phone the keyboard waits for a tap. */
function useCalmFocus(field: RefObject<HTMLInputElement | null>, on: boolean, wait: number) {
  useEffect(() => {
    if (!on || typeof matchMedia === 'undefined' || !matchMedia('(pointer: fine)').matches) return
    const timer = window.setTimeout(() => field.current?.focus({ preventScroll: true }), wait)
    return () => window.clearTimeout(timer)
  }, [on])
}

/** "Dev", "Dev and Ida", "Dev, Nell and Ida". */
/** "1 hand", "7 hands". */
function plural(count: number, word: string) {
  return `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`
}

function listOf(names: string[]) {
  return names.length < 2 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

function Signal({ table, onAction, onLobby, away }: GameProps<SignalView>) {
  const [word, setWord] = useState('')
  const [count, setCount] = useState(1)
  const [showHistory, setShowHistory] = useState(false)
  const [problem, setProblem] = useState('')
  const board = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const left = table.yourTeam === 'b' ? table.scores.bTotal - table.scores.b : table.scores.aTotal - table.scores.a
  const previousClue = usePrevious(table.history.length)
  const [rejected, setRejected] = useState(false)
  useEffect(() => {
    setCount((value) => Math.min(Math.max(1, value), Math.max(0, left)))
  }, [left])
  // Clear the clue box only once the table took it, so a refused clue stays to edit.
  useEffect(() => {
    if (table.history.length !== previousClue) setWord('')
    setProblem('')
  }, [table.history.length, table.turn])
  useTileFit(board, table.tiles.map((tile) => tile.text).join())
  useCalmFocus(field, table.canClue, paced(300))
  // With the keyboard up, keep the board in sight rather than the field: you clue from the board.
  useEffect(() => {
    const viewport = window.visualViewport
    if (!table.canClue || !viewport) return
    const keep = () => {
      const tiles = board.current
      const felt = tiles?.closest('.felt')
      if (!tiles || !felt || document.activeElement !== field.current) return
      const dock = felt.querySelector('.dock')?.getBoundingClientRect().top ?? felt.getBoundingClientRect().bottom
      const box = tiles.getBoundingClientRect()
      const top = Math.max(felt.getBoundingClientRect().top, viewport.offsetTop)
      if (box.top >= top && box.bottom <= Math.min(dock, viewport.offsetTop + viewport.height)) return
      felt.scrollBy({ top: box.top - top - 6, behavior: reduced() ? 'auto' : 'smooth' })
    }
    viewport.addEventListener('resize', keep)
    field.current?.addEventListener('focus', keep)
    const input = field.current
    return () => {
      viewport.removeEventListener('resize', keep)
      input?.removeEventListener('focus', keep)
    }
  }, [table.canClue])
  const turned = useFresh(table.tiles.filter((tile) => tile.revealed).map((tile) => tile.id), 800)
  const flipped = new Set(table.tiles.filter((tile) => tile.revealed && turned(tile.id)).map((tile) => tile.id))
  useEffect(() => {
    if (flipped.size === 0) return
    cue('flip')
    // Your own team's guesses get an answer: paper for a right word, a slide down for a wrong one.
    const last = table.history.at(-1)
    const pick = last?.picks.at(-1)
    if (flipped.size > 1 || !last || !pick || last.team !== table.yourTeam || pick.owner === 'snare' || table.phase === 'over') return
    const found = pick.owner === last.team
    const timer = window.setTimeout(() => {
      cue(found ? (last.picks.length > 2 ? 'streak' : 'right') : 'wrong', last.picks.length - 3)
      if (found) confetti(board.current?.querySelector('.tile.flip'), 18)
    }, paced(320))
    return () => window.clearTimeout(timer)
  }, [flipped.size > 0 ? [...flipped].join() : ''])
  const people = (team: 'a' | 'b') => table.teams[team].map((id) => `${table.names[id]}${table.leads[team] === id ? ' (clues)' : ''}${away.has(id) ? ' (bot)' : ''}`).join(', ')
  const current = table.history.at(-1)
  const won = table.winner && table.yourTeam === table.winner
  const snared = table.phase === 'over' && current?.picks.at(-1)?.owner === 'snare'
  const showEnd = useLater(table.phase === 'over', snared ? 1100 : 450)
  // When the turn passes, the last clue stays up while its tile turns over, then gives way.
  const holding = useBriefly(table.phase === 'clue' && current ? `${table.history.length}` : '', paced(700))
  const shownClue = table.phase === 'guess' && table.clue ? { ...table.clue, team: table.turn, picks: current?.picks ?? [] } : holding && current ? current : null
  const lead = table.names[table.leads[table.turn]]
  // Why the turn just passed, said once in the clue slot.
  const lastPick = current?.picks.at(-1)
  const picked = lastPick ? lastPick.text.replace(/^./, (letter) => letter.toUpperCase()) : ''
  const why = !current || !lastPick
    ? `${teamName(table.turn)} opens`
    : lastPick.owner === 'neutral'
      ? `${picked} was neutral. Turn over`
      : lastPick.owner !== current.team
        ? `${picked} was ${OWNER_NAME[lastPick.owner]}’s. Turn over`
        : current.count > 0 && current.picks.length > current.count
          ? `${teamName(current.team)} used every guess`
          : `${teamName(current.team)} ended the turn`
  const clueCount = count === 0 ? '∞' : String(count)
  return (
    <Felt kind={`signal${snared ? ' snared' : ''}`} said={table.log.at(-1)} data={{ 'data-turn': table.turn }}>
      <Opening
        cue={table.phase === 'clue' && table.history.length === 0 && table.tiles.every((tile) => !tile.revealed) ? `signal:${table.tiles[0]?.text}:${table.tiles[24]?.text}` : null}
        title={`${teamName(table.turn)} opens`}
        line={`${table.canClue ? 'You give' : `${lead} gives`} the first clue. You’re on ${table.yourTeam ? teamName(table.yourTeam) : 'no team'}${table.youAreLead ? ', giving the clues' : ''}.`}
      />
      <div className="scoreline">
        <span className={`team-score red${table.turn === 'a' && table.phase !== 'over' ? ' up' : ''}`} title={people('a')}>
          Red <b key={`a${table.scores.a}`} className="tick">{table.scores.a}</b>/{table.scores.aTotal}
        </span>
        <span className="turn-flag">{table.phase === 'over' ? 'Board over' : ''}</span>
        <span className={`team-score blue${table.turn === 'b' && table.phase !== 'over' ? ' up' : ''}`} title={people('b')}>
          Blue <b key={`b${table.scores.b}`} className="tick">{table.scores.b}</b>/{table.scores.bTotal}
        </span>
      </div>
      <p className="team-line">
        You are on <b className={table.yourTeam === 'a' ? 'red' : 'blue'}>{table.yourTeam ? teamName(table.yourTeam) : 'no team'}</b>
        {table.youAreLead ? ', giving the clues.' : ', guessing.'}
      </p>
      <div className="clue-slot">
        {shownClue ? (
          <div className={`clue-card ${shownClue.team === 'a' ? 'red' : 'blue'}`} key={`${table.history.length}`}>
            <strong>{shownClue.word}</strong>
            <span>{shownClue.count === 0 ? 'any number' : shownClue.count}</span>
            <small>
              {table.phase === 'guess' && shownClue.count === 0 ? 'Guess as long as you like' : table.phase === 'guess' ? `${table.guessesLeft} guess${table.guessesLeft === 1 ? '' : 'es'} left` : 'Turn over'}
              {shownClue.picks.length ? `. Picked ${shownClue.picks.map((pick) => pick.text).join(', ')}` : ''}
            </small>
          </div>
        ) : table.phase === 'over' ? (
          <h2 className="banner turn-card">{table.banner}</h2>
        ) : (
          <div className={`turn-card ${table.turn === 'a' ? 'red' : 'blue'}`} key={`turn-${table.history.length}`}>
            <small>{why}</small>
            <h2 className="banner">{table.canClue ? 'Your turn to give a clue.' : `${lead} is thinking of a clue.`}</h2>
          </div>
        )}
      </div>
      <div className="board" ref={board}>
        {table.tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            className={`tile${tile.owner ? ` ${tile.owner}` : ''}${tile.yours ? ' yours' : ''}${tile.revealed ? ' revealed' : ''}${flipped.has(tile.id) ? ' flip' : ''}`}
            disabled={!table.canGuess || tile.revealed}
            aria-label={`${tile.text}${tile.owner ? `, ${OWNER_NAME[tile.owner]}${tile.revealed ? '' : ', only you can see this'}` : ''}`}
            onClick={() => onAction({ type: 'guess', word: tile.id })}
          >
            <span>{tile.text}</span>
          </button>
        ))}
      </div>
      <div className="clue-history">
        {table.history.length > 0 && (
          <div className="clue-strip" aria-label="Clues so far">
            {table.history.map((clue, index) => (
              <span key={index} className={`clue-chip ${clue.team === 'a' ? 'red' : 'blue'}`}>{clue.word} {clue.count === 0 ? '∞' : clue.count}</span>
            ))}
            <button className="link quiet" type="button" aria-expanded={showHistory} onClick={() => setShowHistory((value) => !value)}>
              {showHistory ? 'Hide' : 'History'}
            </button>
          </div>
        )}
        {showHistory && table.history.length > 0 && (
          <ol>
            {table.history.map((clue, index) => (
              <li key={index}>
                <b className={clue.team === 'a' ? 'red' : 'blue'}>{clue.word} {clue.count === 0 ? '∞' : clue.count}</b>
                <span className="picks">
                  {clue.picks.length
                    ? clue.picks.map((pick, at) => <span key={at} className={`pick ${pick.owner}`} title={OWNER_NAME[pick.owner]}>{pick.text}</span>)
                    : 'No guesses yet'}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {snared && <div className="snare-stamp" aria-hidden="true">Snare</div>}
      {table.phase === 'over' && showEnd && (
        <Finish
          ending={
            snared
              ? { kind: 'thud' }
              : won
                ? { kind: 'wave', color: table.winner === 'a' ? 'var(--red-team)' : 'var(--blue-team)' }
                : { kind: 'flash', color: table.winner === 'a' ? 'var(--red-team)' : 'var(--blue-team)' }
          }
        />
      )}
      {table.phase === 'over' ? (
        showEnd ? (
          <GameOver
            title={won ? 'You win' : `${teamName(table.winner ?? 'a')} wins`}
            tone={won ? 'win' : snared ? 'snare' : 'lose'}
            primary="New board"
            onPrimary={() => onAction({ type: 'continue' })}
            onLobby={onLobby}
          >
            <p>{table.banner}</p>
            <p className="board-stats">
              Red {table.scores.a} of {table.scores.aTotal}, Blue {table.scores.b} of {table.scores.bTotal}, after {table.history.length} clue{table.history.length === 1 ? '' : 's'}
            </p>
          </GameOver>
        ) : (
          <div className="dock" />
        )
      ) : table.canClue ? (
        <form
          className={`clue-form dock${rejected ? ' shake' : ''}`}
          onSubmit={(event) => {
            event.preventDefault()
            const wrong = clueError(table.tiles, word)
            if (wrong) {
              setProblem(wrong)
              setRejected(true)
              window.setTimeout(() => setRejected(false), 400)
              cue('error')
              return
            }
            onAction({ type: 'clue', word, count })
          }}
        >
          {problem && <p className="dock-error" role="alert">{problem}</p>}
          <input
            ref={field}
            className={`field${problem ? ' invalid' : ''}`}
            value={word}
            onChange={(event) => {
              setWord(event.target.value)
              setProblem('')
            }}
            placeholder="One-word clue"
            aria-label="Clue word"
            aria-invalid={Boolean(problem)}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="send"
          />
          <div className="stepper compact" role="group" aria-label="How many words">
            <button className="btn square" type="button" disabled={count <= 0} onClick={() => setCount((value) => Math.max(0, value - 1))} aria-label="Fewer">−</button>
            <span className="clue-count" aria-live="polite" aria-label={count === 0 ? 'Any number of words' : `${count} word${count === 1 ? '' : 's'}`}>
              <b>{clueCount}</b>
              <small aria-hidden="true">{count === 0 ? 'any' : count === 1 ? 'word' : 'words'}</small>
            </span>
            <button className="btn square" type="button" disabled={count >= left} onClick={() => setCount((value) => Math.min(left, value + 1))} aria-label="More">+</button>
          </div>
          <button className="btn primary give" type="submit" disabled={!word.trim()}>Give</button>
        </form>
      ) : (
        <div className="dock">
          {table.canEnd && <button className="btn" type="button" onClick={() => onAction({ type: 'end-turn' })}>End turn</button>}
          {table.canGuess ? (
            <p className="dock-wait">Tap a word{table.canEnd ? ', or end the turn' : ''}.</p>
          ) : (
            <p className="dock-wait">{table.phase === 'clue' ? `Waiting on ${lead}’s clue` : `${teamName(table.turn)} is guessing`}</p>
          )}
        </div>
      )}
    </Felt>
  )
}

const PHASE: Record<string, string> = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River' }

/**
 * Where opponents sit on the table, by how many there are: left side bottom to top, across the
 * top, then down the right. [x, y] as percents of the table area; you are the bottom edge.
 */
const SPOTS: Record<number, [number, number][]> = {
  1: [[50, 11]],
  2: [[30, 11], [70, 11]],
  3: [[11, 68], [50, 11], [89, 68]],
  4: [[11, 68], [30, 11], [70, 11], [89, 68]],
  5: [[11, 68], [13, 11], [50, 11], [87, 11], [89, 68]],
  // Six and seven share the side columns with the top row on a narrow phone, so the middle
  // seats sit a little lower to leave each plate its room.
  6: [[11, 72], [11, 41], [30, 11], [70, 11], [89, 41], [89, 72]],
  7: [[11, 72], [11, 41], [13, 11], [50, 11], [87, 11], [89, 41], [89, 72]],
}

/** How many chips fly for an amount: one for a small bet, up to six for a big pot. */
const chipsFor = (amount: number, bb: number) => Math.max(1, Math.min(6, Math.ceil(Math.log10(amount / Math.max(1, bb) + 1) * 2)))

/** 1st, 2nd, 3rd, 4th. */
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`

/** What a seat just did, as one word over its plate: the amount already sits in front of it. */
function sayShort(said: string) {
  if (said.includes('all in')) return 'All in'
  if (said.startsWith('raises')) return 'Raise'
  if (said.startsWith('bets')) return 'Bet'
  if (said.startsWith('calls')) return 'Call'
  if (said.startsWith('checks')) return 'Check'
  return said.replace(/^\w/, (letter) => letter.toUpperCase())
}

/**
 * The amounts the raise slider stops at: the minimum, round steps between (big blinds, or
 * bigger round numbers for a deep stack), and all in.
 */
function raiseStops(minTo: number, maxTo: number, bb: number) {
  // Fine steps near the smallest raise, where most of them are made, then longer and longer ones.
  const stops = [minTo]
  let value = minTo
  for (const times of [1, 2, 5, 10, 25, 50, 100, 500]) {
    const unit = times * bb
    for (let step = 0; step < 12; step++) {
      value = Math.floor(value / unit) * unit + unit
      if (value >= maxTo) break
      stops.push(value)
    }
  }
  if (maxTo > minTo) stops.push(maxTo)
  return stops
}

/** Counts down to the next blind level from the time left when the table last changed. */
function BlindClock({ left, next }: { left: number | null; next: [number, number] | null }) {
  const [now, setNow] = useState(() => Date.now())
  const since = useRef({ at: Date.now(), left })
  if (since.current.left !== left) since.current = { at: Date.now(), left }
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  if (left === null || !next) {
    return (
      <small className="table-corner right">
        <span>Blinds</span>
        Top level
      </small>
    )
  }
  const remain = Math.max(0, left - (now - since.current.at))
  const clock = `${Math.floor(remain / 60000)}:${String(Math.floor(remain / 1000) % 60).padStart(2, '0')}`
  const level = `${chipText(next[0])}/${chipText(next[1])}`
  return (
    <small className={`table-corner right${remain === 0 ? ' up' : ''}`} aria-label={remain > 0 ? `Blinds go up to ${level} in ${clock}` : `Blinds go up to ${level} next hand`}>
      <span>Up to {level}</span>
      {remain > 0 ? clock : 'Next hand'}
    </small>
  )
}

/** What a seat has in front of it this round, in gold, led by a chip (the blind's, when it posted one). */
function BetLine({ seat, finished, className }: { seat: PokerView['seats'][number]; finished: boolean; className: string }) {
  const blind = seat.bigBlind ? 'BB' : seat.smallBlind ? 'SB' : null
  const amount = seat.streetBet > 0 && !finished ? chipText(seat.streetBet) : ''
  return (
    <small className={className} data-bet={seat.id}>
      {blind && !finished ? (
        <i className={`blind-chip ${blind.toLowerCase()}`} aria-label={blind === 'BB' ? 'Big blind' : 'Small blind'}>{blind}</i>
      ) : (
        amount && <i className="bet-chip" aria-hidden="true" />
      )}
      {amount && <span aria-label={`Bet ${amount}`}>{amount}</span>}
    </small>
  )
}

/**
 * A seat at the poker table: a small plate with the name and the stack, and the bet under it.
 * `chips` is the stack to show, which holds still at the end of a hand until the winnings land
 * (`settled`), then counts up to them. On a crowded table a shown hand sits in the plate in
 * place of the stack (`showing`), and its name in place of the bet (`showingHand`), so the seat
 * never grows into its neighbours.
 */
function Plate({ seat, chips, you, finished, settled, won, away, style, showing, showingHand, children }: { seat: PokerView['seats'][number]; chips: number; you?: boolean; finished: boolean; settled: boolean; won: boolean; away: boolean; style?: CSSProperties; showing?: ReactNode; showingHand?: ReactNode; children?: ReactNode }) {
  const stack = useCountUp(chips, 600)
  const paidOut = finished && settled
  const status = seat.busted || (paidOut && seat.chips === 0) ? 'Out' : paidOut ? chipText(stack) : seat.folded ? 'Folded' : seat.allIn ? 'All in' : away ? 'Bot playing' : chipText(stack)
  // A fold already shows on the plate, and your own move on the bar, so neither needs a bubble.
  const said = !you && !finished && !seat.folded && seat.said ? sayShort(seat.said) : null
  return (
    <div className={`plate-seat${you ? ' you' : ''}${Number((style as Record<string, unknown> | undefined)?.['--y'] ?? 50) < 20 ? ' top' : ''}${seat.folded || seat.busted ? ' out' : ''}`} data-seat={seat.id} style={style}>
      <div className={`plate${seat.toAct ? ' on' : ''}${won ? ' won' : ''}`}>
        <b>
          <span className="plate-name">{you ? 'You' : seat.name}</span>
          {seat.dealer && <i className="dealer-mark" aria-label="Dealer">D</i>}
        </b>
        {showing ?? <small className={seat.allIn && !seat.busted && !paidOut ? 'gold' : ''}>{status}</small>}
        {said && <i className="said" key={said}>{said}</i>}
      </div>
      {!you && (showingHand ?? <BetLine seat={seat} finished={finished} className="plate-bet" />)}
      {children}
    </div>
  )
}

type PreAction = 'check-fold' | 'check' | 'call-any'

function Poker({ table, onAction: sendAction, onLobby, away, youId }: GameProps<PokerView>) {
  // Heads-up, a check can bring the next card and your turn again at once. The second half of a
  // double tap lands on that new turn, so moves this close together count as one.
  const movedAt = useRef(0)
  const onAction: typeof sendAction = (action) => {
    if (Date.now() - movedAt.current < 700) return
    movedAt.current = Date.now()
    sendAction(action)
  }
  const raise = table.legal.raise
  const finished = table.phase === 'complete' || table.phase === 'match-over'
  const anyBet = table.seats.some((seat) => seat.streetBet > 0)
  const betLabel = table.phase === 'preflop' || anyBet ? 'Raise' : 'Bet'
  const [to, setTo] = useState(0)
  const [picked, setPicked] = useState<{ move: PreAction; street: string } | null>(null)
  const potRef = useRef<HTMLDivElement>(null)
  const seatsRef = useRef<HTMLDivElement>(null)
  const boardBox = useRef<HTMLDivElement>(null)
  const boardSpace = useFit(boardBox, 5, typeof innerWidth !== 'undefined' && innerWidth >= 960 ? 52 : innerWidth <= 360 ? (table.seats.length >= 6 ? 28 : 30) : 36, 4, 24)
  const previousSeats = usePrevious(table.seats)
  const previousBoard = usePrevious(table.board.length)
  const wasFinished = usePrevious(finished)
  // When a hand ends with streets still to come (an all-in), the board runs out first: the
  // reveals, the winnings, and the end panel wait for the river to land.
  const runoutFor = useRef({ hand: -1, ms: 0 })
  if (finished && runoutFor.current.hand !== table.handNo) {
    const before = previousBoard ?? table.board.length
    runoutFor.current = { hand: table.handNo, ms: table.board.length > before && !reduced() ? paced(streetAt(table.board.length - 1) - streetAt(before) + 600) : 0 }
  }
  const newHand = useDeal(String(table.handNo), table.phase === 'preflop' && table.board.length === 0 && table.seats.every((seat) => !seat.said))
  const you = table.seats.find((seat) => seat.id === youId)
  const out = you?.busted

  useEffect(() => {
    if (raise) setTo(raise.minTo)
  }, [raise?.minTo, raise?.maxTo, table.handNo, table.phase])

  // Chips slide from a seat to the bet in front of it; when a street ends, every bet is swept
  // into the pot. The pot in the middle only counts what has been swept in.
  useEffect(() => {
    if (!previousSeats || newHand) return
    const seatEl = (id: string) => seatsRef.current?.querySelector(`[data-seat="${id}"] .plate`) ?? null
    const betEl = (id: string) => seatsRef.current?.querySelector(`[data-bet="${id}"]`) ?? null
    const swept = table.board.length !== previousBoard || (finished && !wasFinished)
    let chipped = false
    let stack = 1
    for (const seat of table.seats) {
      const before = previousSeats.find((item) => item.id === seat.id)
      if (!before) continue
      if (swept) {
        // What each seat had out on the street that just closed, the closing call included.
        const amount = before.streetBet + Math.max(0, before.chips - seat.chips - seat.streetBet)
        if (amount > 0) flyChip(betEl(seat.id), potRef.current, chipsFor(amount, table.bb))
        if (amount > 0) stack = Math.max(stack, chipsFor(amount, table.bb))
        chipped ||= amount > 0
      } else if (seat.streetBet > before.streetBet) {
        flyChip(seatEl(seat.id), betEl(seat.id), chipsFor(seat.streetBet - before.streetBet, table.bb))
        stack = Math.max(stack, chipsFor(seat.streetBet - before.streetBet, table.bb))
        chipped = true
      }
    }
    if (chipped) cue('chip', stack - 1)
  }, [table.seats])
  const runout = finished && runoutFor.current.hand === table.handNo ? runoutFor.current.ms : 0
  // The order a hand ends in: the bets are swept in, the board runs out, the shown hands turn
  // over, the chips slide to the winners (a side pot first), their stacks count up, then the
  // result is written up. Nothing gives the winner away early.
  const shown = finished && Object.keys(table.result?.revealed ?? {}).length > 0
  const pots = finished ? table.result?.pots ?? [] : []
  const chipsAt = runout + paced(shown ? 900 : 700)
  const potGap = paced(450)
  const paidAt = chipsAt + Math.max(0, pots.length - 1) * potGap
  const yourWin = pots.reduce((sum, pot) => sum + (pot.winners.includes(youId) ? Math.floor(pot.amount / pot.winners.length) : 0), 0)
  useEffect(() => {
    if (!finished || !table.result) return
    const result = table.result
    const timers = [...result.pots].reverse().map((pot, index) =>
      window.setTimeout(() => {
        for (const id of pot.winners) flyChip(potRef.current, seatsRef.current?.querySelector(`[data-seat="${id}"] .plate`) ?? null, chipsFor(pot.amount / pot.winners.length, table.bb))
        cue('chip', chipsFor(pot.amount, table.bb))
      }, chipsAt + index * potGap),
    )
    if (yourWin > 0 && table.phase !== 'match-over') timers.push(window.setTimeout(() => cue('win'), paidAt + paced(300)))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [finished, table.handNo])
  const paying = useLater(finished, chipsAt)
  const settled = useLater(finished, paidAt + paced(380))
  // The result (who won, the lit cards, the glow, the end panel) waits for the chips to land.
  const resultIn = useLater(finished, paidAt + paced(550))

  // Each street turns over with its own sound, and your hand's name waits until it has landed.
  const [seenBoard, setSeenBoard] = useState(table.board.length)
  useEffect(() => {
    const before = previousBoard ?? 0
    if (table.board.length <= before) {
      setSeenBoard(table.board.length)
      return
    }
    const streets = Array.from({ length: table.board.length - before }, (_, step) => before + step).filter((index) => index === before || index >= 3)
    const timers = streets.map((index) => window.setTimeout(() => cue('flip'), paced(streetAt(index) - streetAt(before))))
    timers.push(window.setTimeout(() => setSeenBoard(table.board.length), reduced() ? 0 : paced(streetAt(table.board.length - 1) - streetAt(before) + 450)))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [table.board.length])
  useEffect(() => {
    if (newHand) cue('deal')
  }, [table.handNo])

  const stops = raise ? raiseStops(raise.minTo, raise.maxTo, table.bb) : []
  const amount = raise ? Math.min(raise.maxTo, Math.max(raise.minTo, to || raise.minTo)) : 0
  const stopAt = stops.reduce((best, stop, index) => (Math.abs(stop - amount) < Math.abs(stops[best] - amount) ? index : best), 0)
  // Pot-sized raises: the call, then that fraction of the pot after calling, rounded to the small blind.
  const facingBet = Math.max(0, ...table.seats.map((seat) => seat.streetBet))
  const potRaise = (part: number) => {
    if (!raise) return 0
    const call = table.legal.call ?? 0
    const size = Math.round((facingBet + part * (table.pot + call)) / table.sb) * table.sb
    return Math.min(raise.maxTo, Math.max(raise.minTo, size))
  }
  const presets = raise ? [{ label: '½ pot', to: potRaise(0.5) }, { label: 'Pot', to: potRaise(1) }, { label: 'All in', to: raise.maxTo }] : []
  // Everyone else, in turn order starting on your left, so play goes around the table.
  const at = Math.max(0, table.seats.findIndex((seat) => seat.id === youId))
  const others = [...table.seats.slice(at + 1), ...table.seats.slice(0, at)].filter((seat) => seat.id !== youId)
  const name = (id: string) => table.seats.find((seat) => seat.id === id)?.name ?? 'Someone'
  const winners = pots.flatMap((pot) => pot.winners)
  // Six or more at the table: shown hands sit inside the plates.
  const crowded = others.length >= 5
  // The result in the middle has a fixed slot above the board, so pots won by the same players
  // read as one line: who won, and how much in all.
  const potLines = pots.reduce<{ winners: string[]; amount: number; title: string; main: boolean; pots: number }[]>((lines, pot, index) => {
    const same = lines.find((line) => line.winners.join() === pot.winners.join())
    if (!same) return [...lines, { winners: pot.winners, amount: pot.amount, title: pot.title, main: index === 0, pots: 1 }]
    same.amount += pot.amount
    same.pots += 1
    same.title ||= pot.title
    return lines
  }, [])
  const champion = table.phase === 'match-over' ? table.seats.find((seat) => seat.chips > 0) : null
  // A stack holds what it had until its winnings land.
  const paid = finished && !settled ? table.result?.paid ?? {} : {}
  const stackOf = (seat: PokerView['seats'][number]) => seat.chips - (paid[seat.id] ?? 0)
  // Where you finished, once the hand you went out on has been settled.
  const place = you && (out || settled) ? you.place : null
  // A real pot rains suits; a few blinds picked up, or someone else's pot, just slides past.
  const biggest = [...pots].sort((a, b) => b.amount - a.amount)[0]
  const taker = biggest ? table.seats.find((seat) => seat.id === biggest.winners[0]) : undefined
  const pokerEnding: EndingKind | null =
    table.phase === 'match-over'
      ? champion?.id === youId ? { kind: 'stamp', title: 'Champion', crown: true } : { kind: 'dim' }
      : yourWin > 0
        ? shown || yourWin >= 10 * table.bb ? { kind: 'shower' } : { kind: 'slip', text: `You take ${chipText(yourWin)}` }
        : biggest && taker && !out
          ? { kind: 'slip', text: `${taker.name} takes ${chipText(pots.reduce((sum, pot) => sum + (pot.winners.includes(taker.id) ? Math.floor(pot.amount / pot.winners.length) : 0), 0))}` }
          : null
  // Who went out on this hand (you hear it on the bar instead).
  const wentOut = finished && resultIn ? table.seats.filter((seat) => seat.chips === 0 && !seat.busted && seat.id !== youId) : []
  const actor = table.seats.find((seat) => seat.toAct)
  // The pot in the middle: what has been swept in from earlier streets. At the end of a hand it
  // holds the whole pot until the chips leave for the winners.
  const swept = table.pot - table.seats.reduce((sum, seat) => sum + seat.streetBet, 0)
  const potTotal = pots.reduce((sum, pot) => sum + pot.amount, 0)
  const pot = useCountUp(finished ? (paying ? 0 : potTotal) : swept, 450, finished && paying ? 0 : 300)
  const turnedUp = useFresh(table.board.map(cardKey), paced(2400))
  const firstUp = Math.max(0, table.board.findIndex((card) => turnedUp(cardKey(card))))
  // At a showdown, the five cards that won the main pot light up and the rest dim. Your own
  // cards stay lit when they won you any pot.
  const winning = new Set(finished && resultIn ? (table.result?.pots[0]?.cards ?? []).map(cardKey) : [])
  const mark = (card: Card, yours = false) => (winning.size === 0 ? '' : winning.has(cardKey(card)) ? ' win-card' : yours && yourWin > 0 ? '' : ' lose-card')
  // The name of your best hand, from the flop on, once the cards have landed.
  const yourHand = you && !you.folded && table.yourHole.length === 2 && seenBoard >= 3 ? handName(bestOf([...table.yourHole, ...table.board.slice(0, seenBoard)])) : null
  const yourTurn = table.legal.fold
  const toCall = you ? Math.max(0, facingBet - you.streetBet) : 0
  const live = Boolean(you && !finished && !you.folded && !you.allIn && !out)

  // Each new hand deals two backs to every other seat still in the game while your cards deal in.
  useEffect(() => {
    if (!newHand) return
    seatsRef.current?.querySelectorAll('[data-seat]').forEach((seat, index) => {
      if (seat.classList.contains('you') || seat.classList.contains('out')) return
      flyToken(potRef.current, seat, 'card-fly', 2, { delay: index * 60, gap: 140, duration: 380 })
    })
  }, [table.handNo])
  // The dealer button slides over to its new seat.
  const dealerAt = useRef<DOMRect | null>(null)
  useLayoutEffect(() => {
    const button = seatsRef.current?.querySelector('.dealer-mark')
    if (!button) return
    if (dealerAt.current && newHand) flyFrom(button, dealerAt.current, 520)
    dealerAt.current = button.getBoundingClientRect()
  }, [table.handNo])

  // Moves picked ahead of your turn. They only hold for the street they were picked on, and a
  // plain Check never turns into a call when someone bets.
  const street = `${table.handNo}:${table.board.length}`
  const armed = picked?.street === street ? picked.move : null
  useEffect(() => {
    if (!yourTurn || !armed) return
    setPicked(null)
    if (table.legal.check) onAction({ type: 'check' })
    else if (armed === 'check-fold') onAction({ type: 'fold' })
    else if (armed === 'call-any') onAction({ type: 'call' })
  }, [yourTurn])
  const arm = (move: PreAction) => setPicked(armed === move ? null : { move, street })

  const callAll = you && table.legal.call !== null && table.legal.call >= you.chips
  let note: string | null = null
  if (out) note = place ? `You finished ${ordinal(place)} of ${table.seats.length}` : 'You are out'
  else if (finished) note = !resultIn && (shown || runout > 0) ? 'Showdown' : null
  else if (you?.folded) note = actor ? `You folded. ${actor.name} to act` : 'You folded'
  else if (you?.allIn) note = 'You’re all in'
  else if (!yourTurn && actor) note = `Waiting on ${actor.name}`
  // Whoever sits at the top shows their cards right where the result goes, so then it goes under the board.
  const topShown = others.some((seat, index) => Math.abs((SPOTS[others.length]?.[index]?.[0] ?? 50) - 50) < 14 && table.result?.revealed[seat.id])
  return (
    <Felt kind="poker" said={table.log.at(-1)}>
      <div className="poker-room" ref={seatsRef}>
        <div className={`ptable${crowded ? ' crowded' : ''}`}>
          <div className="ptable-top" aria-hidden="true" />
          {/* The placard is set down on the table, so your cards and the bar stay clear when you act first. */}
          <Opening
            cue={newHand && !finished && (table.log.length === 1 || table.blindsUp) ? `poker:${table.handNo}` : null}
            title={`Hand ${table.handsPlayed}`}
            line={`${(() => {
              const dealer = table.seats.find((seat) => seat.dealer)
              return dealer ? `${dealer.id === youId ? 'You deal' : `${dealer.name} deals`}` : 'Cards are out'
            })()}. ${table.blindsUp ? `Blinds are now ${chipText(table.sb)}/${chipText(table.bb)}.` : actor ? (actor.id === youId ? 'You act first.' : `${actor.name} acts first.`) : ''}`}
          />
          <small className={`table-corner left${table.blindsUp ? ' up' : ''}`}>
            <span>{table.blindsUp ? 'Blinds up' : 'Blinds'}</span>
            {chipText(table.sb)}/{chipText(table.bb)}
          </small>
          {table.phase !== 'match-over' && <BlindClock left={table.blindsLeft} next={table.nextBlinds} />}
          {others.map((seat, index) => {
            const [x, y] = SPOTS[others.length]?.[index] ?? [50, 10]
            const cards = finished ? table.result?.revealed[seat.id] : undefined
            const seatWon = finished && resultIn && winners.includes(seat.id)
            const shownCards = cards && <div className="plate-cards">{cards.map((card) => <PlayingCard key={cardKey(card)} card={card} className={`flip-in${mark(card)}`} style={{ animationDelay: `${runout}ms` }} />)}</div>
            const shownHand = cards && resultIn && table.board.length === 5 ? <small className={`plate-hand${seatWon ? ' won' : ''}`}>{handShort(bestOf([...cards, ...table.board]))}</small> : null
            return (
              <Plate
                key={seat.id}
                seat={seat}
                chips={stackOf(seat)}
                finished={finished}
                settled={settled}
                won={seatWon}
                away={away.has(seat.id)}
                style={{ '--x': x, '--y': y } as CSSProperties}
                showing={crowded ? shownCards : undefined}
                showingHand={crowded ? shownHand : undefined}
              >
                {!crowded && shownCards}
                {!crowded && shownHand}
              </Plate>
            )
          })}
          <div className="ptable-middle">
            <div className={`pot${finished && resultIn && !crowded && (potLines.length > 2 || topShown) ? ' below' : ''}`} ref={potRef}>
              {finished && table.result && resultIn ? (
                <>
                  {potLines.map((line, index) => (
                    <p key={index} className="pot-result">
                      {potLines.length > 1 && <small>{line.main ? (line.pots > 1 ? 'Main and side pots' : 'Main pot') : line.pots > 1 ? 'Side pots' : 'Side pot'}</small>}
                      <b>{[...line.winners].sort((a, b) => Number(b === youId) - Number(a === youId)).map((id) => (id === youId ? 'You' : name(id))).join(' and ')}</b> {line.winners.length > 1 ? 'split' : line.winners.includes(youId) ? 'win' : 'wins'} {chipText(line.amount)}
                      {/* A crowded table names each shown hand on its plate; the line just says who won. */}
                      {line.title && !crowded ? <> with {line.title}</> : null}
                    </p>
                  ))}
                  {wentOut.length > 0 && <p className="pot-out">{wentOut.length > 2 ? `${wentOut.length} players` : listOf(wentOut.map((seat) => seat.name))} {wentOut.length > 1 ? 'are' : 'is'} out</p>}
                </>
              ) : (
                <>
                  <small>{finished ? (pot > 0 ? 'Pot' : '') : PHASE[table.phase] ?? 'Pot'}</small>
                  <span className={`pot-count${pot === 0 ? ' empty' : ''}`}>{chipText(pot)}</span>
                </>
              )}
            </div>
            <div className="board-row community" ref={boardBox} style={{ '--space': `${boardSpace}px` } as CSSProperties}>
              {Array.from({ length: 5 }, (_, index) => {
                const card = table.board[index]
                if (!card) return <div key={`slot-${index}`} className="slot card-slot" aria-hidden="true" />
                const fresh = turnedUp(cardKey(card)) && !newHand
                return <PlayingCard key={cardKey(card)} card={card} className={`${fresh ? 'flip-in' : ''}${mark(card)}`} style={{ '--i': fresh ? (streetAt(index) - streetAt(firstUp)) / 120 : 0 } as CSSProperties} />
              })}
            </div>
          </div>
        </div>
        <div className="your-seat">
          {you ? <BetLine seat={you} finished={finished} className="your-bet" /> : <small className="your-bet" />}
          <div className="hand">
            {table.yourHole.map((card, index) => <PlayingCard key={cardKey(card)} card={card} className={`${newHand ? 'deal-in' : ''}${mark(card, true)}`} style={{ '--i': index, '--d0': '200ms', '--step': '140ms' } as CSSProperties} />)}
            {yourHand && <small className={`hand-name${finished && resultIn && yourWin > 0 ? ' won' : ''}`} key={yourHand}>{yourHand}</small>}
          </div>
          {you && <Plate seat={you} chips={stackOf(you)} you finished={finished} settled={settled} won={finished && resultIn && winners.includes(you.id)} away={away.has(you.id)} />}
        </div>
      </div>
      {pokerEnding && resultIn && <Finish key={`hand-${table.handNo}-${table.phase}`} ending={pokerEnding} />}
      {table.phase === 'match-over' && resultIn ? (
        <GameOver
          title={champion ? `${champion.id === youId ? 'You win' : `${champion.name} wins`} the match` : 'Match over'}
          tone={champion?.id === youId ? 'win' : 'lose'}
          primary="New match"
          onPrimary={() => onAction({ type: 'continue' })}
          onLobby={onLobby}
        >
          <p>
            {champion?.id === youId
              ? `Every chip is yours, after ${plural(table.handsPlayed, 'hand')}${table.result?.pots[0]?.title ? `. The last pot with ${table.result.pots[0].title}` : ''}.`
              : `${champion?.name ?? 'Someone'} took every chip in ${plural(table.handsPlayed, 'hand')}.${place ? ` You finished ${ordinal(place)} of ${table.seats.length}.` : ''}`}
          </p>
        </GameOver>
      ) : (
        <div className="dock poker-dock">
          {/* The bar keeps its shape all hand and between hands: a line on top, the buttons below. */}
          {yourTurn ? (
            <>
              {!raise ? (
                <p className="dock-wait dock-note">{callAll ? 'Calling puts you all in' : 'You can call or fold'}</p>
              ) : (
                <div className="raise-size">
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, stops.length - 1)}
                    step={1}
                    disabled={stops.length < 2}
                    value={stops.length < 2 ? 0 : stopAt}
                    aria-label={`${betLabel} size`}
                    aria-valuetext={`${betLabel} to ${chipText(amount)}`}
                    onChange={(event) => setTo(stops[Number(event.target.value)] ?? amount)}
                  />
                  {presets.map((preset) => (
                    <button key={preset.label} className={`btn raise-preset${raise && amount === preset.to && amount > raise.minTo ? ' on' : ''}`} type="button" disabled={stops.length < 2} aria-pressed={amount === preset.to} onClick={() => setTo(preset.to)}>
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
              <button className="btn danger" type="button" disabled={table.legal.check} onClick={() => onAction({ type: 'fold' })}>Fold</button>
              <button className="btn" type="button" disabled={!table.legal.check && table.legal.call === null} onClick={() => onAction(table.legal.check ? { type: 'check' } : { type: 'call' })}>
                {table.legal.check ? 'Check' : table.legal.call !== null ? `${callAll ? 'All in' : 'Call'} ${chipText(table.legal.call)}` : 'Call'}
              </button>
              {raise && (
                <button className="btn primary" type="button" onClick={() => onAction({ type: 'raise', to: amount })}>
                  {amount >= raise.maxTo ? `All in ${chipText(raise.maxTo)}` : betLabel === 'Bet' ? `Bet ${chipText(amount)}` : `Raise to ${chipText(amount)}`}
                </button>
              )}
            </>
          ) : (
            <>
              <p className="dock-wait dock-note" aria-live="polite">{note}</p>
              {out ? (
                <>
                  <button className="btn ghost light" type="button" onClick={onLobby}>Back to lobby</button>
                  {finished && <button className="btn primary" type="button" disabled={!resultIn} onClick={() => onAction({ type: 'continue' })}>Next hand</button>}
                </>
              ) : finished ? (
                <button className="btn primary" type="button" disabled={!resultIn} onClick={() => onAction({ type: 'continue' })}>Next hand</button>
              ) : live ? (
                <>
                  <button className={`btn pre-action${armed === 'check-fold' ? ' on' : ''}`} type="button" aria-pressed={armed === 'check-fold'} onClick={() => arm('check-fold')}>
                    {toCall > 0 ? 'Fold' : 'Check / Fold'}
                  </button>
                  <button className={`btn pre-action${armed === (toCall > 0 ? 'call-any' : 'check') ? ' on' : ''}`} type="button" aria-pressed={armed === (toCall > 0 ? 'call-any' : 'check')} onClick={() => arm(toCall > 0 ? 'call-any' : 'check')}>
                    {toCall > 0 ? 'Call any' : 'Check'}
                  </button>
                </>
              ) : (
                <span className="dock-gap" aria-hidden="true" />
              )}
            </>
          )}
        </div>
      )}
    </Felt>
  )
}

function Blank({ table, onAction, onLobby, away }: GameProps<BlankView>) {
  const vote = table.lastVote
  // When a vote ends the game, its announcement plays out first; after a guess, a short beat.
  const overIn = useLater(table.phase === 'over', vote?.outcome === 'escaped' ? 3700 : paced(1400))
  const [word, setWord] = useState('')
  const [problem, setProblem] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const clues = table.players.filter((player) => player.clue).length
  const previousClues = usePrevious(clues)
  useEffect(() => {
    if (clues > (previousClues ?? 0)) setWord('')
    setProblem('')
  }, [clues])
  useEffect(() => {
    if (table.phase === 'over') setWord('')
  }, [table.phase])
  const first = table.players.find((player) => player.order === 0)
  const opening = table.phase === 'clue' && table.round === 1 && clues === 0
  // Each new word, your card starts face down and turns over by itself once the opening
  // placard has cleared. Until you've seen it, you aren't asked for a word about it.
  const [peek, setPeek] = useState(false)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    setPeek(false)
    setSeen(false)
    const timer = window.setTimeout(() => {
      setPeek(true)
      setSeen(true)
      cue('flip')
    }, (opening ? 2000 : 0) + paced(600))
    return () => window.clearTimeout(timer)
  }, [table.deal])
  const ready = seen || table.phase !== 'clue'
  const writing = (table.canHint && ready) || table.canGuess
  useCalmFocus(field, writing, paced(300))
  const imposter = table.imposterName
  const you = table.players.find((player) => player.you)
  const caught = vote?.outcome === 'caught' ? vote.accusedId : null
  const named = table.phase === 'over' && caught && table.winner === 'blank'
  const guesser = table.players.find((player) => player.id === caught)
  const guesserName = guesser?.you ? 'You' : guesser?.name ?? imposter ?? 'The Imposter'
  const banner = table.canHint
    ? !ready ? 'Your turn. Tap your card first.' : table.youAreBlank ? 'Your turn. Bluff one word that fits.' : 'Your turn. Say one word about it.'
    : table.canGuess ? 'You were caught. One guess at the word.' : table.banner
  return (
    <Felt kind="blank" said={table.log.at(-1)}>
      <VoteCall table={table} />
      <Opening
        cue={opening ? `blank:${table.deal}:${first?.id}` : null}
        title={first?.you ? 'You speak first' : `${first?.name ?? 'Someone'} speaks first`}
        line={`Words from ${table.category}. One of you doesn’t know the word.`}
      />
      <button
        key={table.deal}
        className={`secret${peek ? ' up' : ''}${table.word ? '' : ' imposter'}`}
        type="button"
        aria-pressed={peek}
        aria-label={peek ? 'Hide your word' : 'Show your word'}
        onClick={() => {
          setPeek((value) => !value)
          if (!seen) cue('flip')
          setSeen(true)
        }}
      >
        <span className="secret-back">Tap to see your word</span>
        <span className="secret-face">{table.word ?? 'You are the Imposter'}</span>
      </button>
      <p className="role">{table.category}, round {table.round} of {table.rounds}</p>
      <h2 className="banner">{banner}</h2>
      <div className={`seats stack${table.canVote ? ' voting' : ''}`}>
        {table.players.map((player) => {
          const canPick = table.canVote && !player.you
          return (
            <SeatChip
              key={player.id}
              id={player.id}
              name={player.name}
              you={player.you}
              active={player.turn}
              away={away.has(player.id)}
              keepSub
              picked={table.phase === 'vote' && table.yourVote === player.id}
              onClick={canPick ? () => onAction({ type: 'pick', target: player.id }) : undefined}
              marks={
                player.id === caught && table.phase !== 'clue' ? <span className="caught-tag">Caught</span>
                : player.votes ? <span className="votes" key={`${player.id}-${player.votes}`}>{player.votes} vote{player.votes === 1 ? '' : 's'}</span>
                : table.phase === 'vote' && player.voted ? <span className="voted-tag">Voted</span>
                : player.order === 0 && table.phase === 'clue' ? <span className="first-tag" title="Speaks first this round">1st</span>
                : null
              }
              sub={
                <>
                  <span className={player.clue ? 'said-word' : 'no-word'}>{player.clue ? `“${player.clue}”` : player.turn ? (player.you ? 'Your word' : 'Up now') : player.past.length ? '' : 'No word yet'}</span>
                  {player.past.length > 0 && <span className="past"> {[...player.past].reverse().map((said) => `“${said}”`).join(' ')}</span>}
                </>
              }
            />
          )
        })}
      </div>
      {table.phase === 'over' && overIn && (
        <Finish
          ending={
            vote?.outcome === 'escaped'
              ? { kind: 'footprints' }
              : named
                ? { kind: 'stamp', title: 'Named it', tone: 'gold' }
                : { kind: 'droop', title: 'Wrong word', line: table.guessed ? `“${table.guessed}”` : undefined }
          }
        />
      )}
      {table.phase === 'over' && overIn ? (
        <GameOver
          title={vote?.outcome === 'escaped' ? (table.youAreBlank ? 'You got away' : 'The Imposter got away') : named ? `Caught, but ${guesserName === 'You' ? 'you' : 'they'} named it` : 'Caught!'}
          tone={(table.winner === 'blank') === Boolean(you && table.youAreBlank) ? 'win' : 'lose'}
          primary="Play again"
          onPrimary={() => onAction({ type: 'continue' })}
          onLobby={onLobby}
        >
          <div className="reveal-row">
            <RevealCard label={imposter ? `The Imposter was ${imposter}` : 'The Imposter'}>
              <small>The Imposter</small>
              <b>{imposter}</b>
            </RevealCard>
            <div>
              {vote?.outcome === 'escaped' && <p>{table.reason}</p>}
              {table.guessed && (
                <p className="guess-line">
                  {guesserName} guessed <span className={named ? 'right' : 'wrong'}>“{table.guessed}”</span>{named ? '. Right!' : '.'}
                </p>
              )}
              <p className="reveal-line">The word was <b className="the-word">{table.word}</b>.</p>
            </div>
          </div>
        </GameOver>
      ) : table.phase === 'over' ? (
        <div className="dock" />
      ) : table.canHint || table.canGuess ? (
        <form
          className="clue-form dock"
          onSubmit={(event) => {
            event.preventDefault()
            const wrong = table.canGuess ? (word.trim() ? null : 'Name the word.') : hintError(table.youAreBlank ? null : table.word, word)
            if (wrong) {
              setProblem(wrong)
              cue('error')
              return
            }
            onAction(table.canGuess ? { type: 'guess', word } : { type: 'hint', word })
          }}
        >
          {problem && <p className="dock-error" role="alert">{problem}</p>}
          <input
            ref={field}
            className={`field${problem ? ' invalid' : ''}`}
            value={word}
            disabled={!ready}
            onChange={(event) => {
              setWord(event.target.value)
              setProblem('')
            }}
            placeholder={!ready ? 'See your word first' : table.canGuess ? 'Your guess at the word' : 'One word'}
            aria-label={table.canGuess ? 'Your guess' : 'One word'}
            aria-invalid={Boolean(problem)}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint={table.canGuess ? 'go' : 'send'}
          />
          <button className="btn primary" type="submit" disabled={!ready || !word.trim()}>{table.canGuess ? 'Guess' : 'Say it'}</button>
        </form>
      ) : (
        <div className="dock">
          <p className="dock-wait">
            {table.phase === 'vote'
              ? table.canVote ? 'Tap a player to vote.' : 'Waiting on votes'
              : table.phase === 'guess' ? `${guesserName === 'You' ? 'You are' : `${guesserName} is`} guessing the word`
              : `Waiting on ${table.players.find((player) => player.turn)?.name ?? 'the others'}`}
          </p>
        </div>
      )}
    </Felt>
  )
}

/** Milliseconds left in this phase, counted here from what the table last said. */
function useTimeLeft(table: { left: number }) {
  const [now, setNow] = useState(() => Date.now())
  const from = useRef({ table, at: Date.now() })
  if (from.current.table !== table) from.current = { table, at: Date.now() }
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [])
  return Math.max(0, table.left - Math.max(0, now - from.current.at))
}

/** The clock on a question, and what a right answer is worth as it runs down. */
function QuizClock({ table }: { table: TriviaView }) {
  const left = useTimeLeft(table)
  const seconds = Math.ceil(left / 1000)
  const low = seconds <= 5
  useEffect(() => {
    if (low && seconds > 0 && table.canAnswer) cue('tick', 5 - seconds)
  }, [seconds])
  // The music leans in for the last few seconds, for as long as you still have to answer.
  const pressed = low && table.canAnswer
  useEffect(() => {
    setPressure(pressed ? 2 : 0)
    return () => setPressure(0)
  }, [pressed])
  return (
    <div className={`quiz-clock${low ? ' low' : ''}`} role="timer" aria-label={`${seconds} seconds left`}>
      <i aria-hidden="true" style={{ '--part': Math.min(1, left / ASK_MS) } as CSSProperties} />
      <b key={low ? seconds : 'calm'} aria-hidden="true">{seconds}</b>
    </div>
  )
}

function QuizWorth({ table }: { table: TriviaView }) {
  const points = worth(table.level, useTimeLeft(table), table.double)
  return <p className="quiz-worth">Worth <b key={points}>{points}</b> right now</p>
}

/** Three, two, one. */
function QuizReady({ table }: { table: TriviaView }) {
  const count = Math.max(1, Math.min(3, Math.ceil(useTimeLeft(table) / (READY_MS / 3))))
  useEffect(() => cue('tick', (3 - count) * 2), [count])
  return (
    <Felt kind="trivia" said="Get ready.">
      <div className="quiz-ready">
        <strong key={count} aria-hidden="true">{count}</strong>
        <p>{table.total} {table.level === 'expert' ? 'Expert' : 'Hard'} questions. The faster you answer, the more it’s worth.</p>
        <span>{table.topics === 'Every topic' ? 'A mix of every topic' : table.topics}</span>
      </div>
    </Felt>
  )
}

/** Moves on when tapped, or by itself when the bar inside it has run out. */
function QuizNext({ table, waiting, onNext }: { table: TriviaView; waiting: string; onNext: () => void }) {
  const [left] = useState(table.left)
  const you = table.players.find((player) => player.you)
  return (
    <button className="btn primary quiz-next" type="button" disabled={you?.ready} onClick={onNext} style={{ '--left': `${left}ms` } as CSSProperties}>
      <span>{you?.ready && waiting ? waiting : table.number === table.total ? 'See who won' : table.number === table.total - 1 ? 'Last one, for double' : 'Next question'}</span>
    </button>
  )
}

/** A score that climbs from nothing once its turn comes. */
function Climb({ to, wait }: { to: number; wait: number }) {
  const [goal, setGoal] = useState(reduced() ? to : 0)
  useEffect(() => {
    const timer = window.setTimeout(() => setGoal(to), wait)
    return () => window.clearTimeout(timer)
  }, [to, wait])
  return <>{useCountUp(goal, 600)}</>
}

const placeOf = (place: number) => ORDINAL[place] ?? `${place}th`

/** Third, then second, then a drum roll and the winner. */
const PODIUM = [1500, 750, 100]

/**
 * The end of a quiz. The podium fills from the bottom up under a drum roll, the winner is crowned,
 * and only then does the panel come up with how you did and what next.
 */
function QuizOver({ table, onAction, onLobby }: { table: TriviaView; onAction: Act; onLobby: () => void }) {
  const ranked = [...table.players].sort((a, b) => b.score - a.score)
  const rank = (score: number) => ranked.filter((other) => other.score > score).length + 1
  const top = ranked.slice(0, 3)
  const rest = ranked.slice(3)
  const live = useContext(Live)
  const crownAt = live ? paced(PODIUM[0]) : 0
  const crowned = useLater(true, crownAt)
  const settled = useLater(true, live ? crownAt + paced(650) : 0)
  const you = table.players.find((player) => player.you)
  const won = Boolean(you && table.winners.includes(you.id))
  const tie = table.winners.length > 1
  const champs = table.players.filter((player) => table.winners.includes(player.id)).map((player) => (player.you ? 'You' : player.name))
  const behind = ranked[0].score - (you?.score ?? 0)
  const ahead = ranked[0].score - (ranked[1]?.score ?? 0)
  const best = Math.max(1, ranked[0].score)
  useEffect(() => {
    if (live && !reduced()) cue('roll', crownAt / 100)
  }, [])
  useEffect(() => {
    if (live && crowned && !reduced()) cue('crown')
  }, [crowned])
  const [shared, setShared] = useState('')
  const share = async () => {
    if (!you) return
    const said = await shareResult(resultText(table, you, rank(you.score)))
    if (!said) return
    setShared(said)
    window.setTimeout(() => setShared(''), 1800)
  }
  return (
    <Felt kind="trivia over" said={table.log.at(-1)}>
      <div className={`podium${crowned ? ' crowned' : ''}${live ? '' : ' still'}`} data-count={top.length}>
        {top.map((player, index) => {
          const first = table.winners.includes(player.id)
          return (
            <div key={player.id} className={`podium-spot${first ? ' first' : ''}${player.you ? ' you' : ''}`} data-seat={player.id} data-at={index} style={{ '--wait': `${paced(PODIUM[index])}ms`, '--tall': 0.42 + 0.58 * (player.score / best) - (rank(player.score) - 1) * 0.06 } as CSSProperties}>
              {first && <i className="podium-crown" aria-hidden="true">♛</i>}
              <b>{player.you ? 'You' : player.name}</b>
              <small>{player.correct} right</small>
              <div className="podium-step">
                <strong>{live ? <Climb to={player.score} wait={paced(PODIUM[index])} /> : player.score}</strong>
                <span>{placeOf(rank(player.score))}</span>
              </div>
            </div>
          )
        })}
      </div>
      {rest.length > 0 && (
        <ol className="quiz-table">
          {rest.map((player) => (
            <li key={player.id} className={player.you ? 'you' : ''}>
              <span>{rank(player.score)}</span>
              <b>{player.you ? 'You' : player.name}</b>
              <small>{player.correct} right</small>
              <b>{player.score}</b>
            </li>
          ))}
        </ol>
      )}
      {settled ? (
        <GameOver
          title={tie ? `${champs.slice(0, -1).join(', ')} and ${champs.at(-1)} tie` : won ? `You win by ${ahead}` : `${champs[0]} wins`}
          tone={won ? 'win' : 'lose'}
          primary="Play again"
          onPrimary={() => onAction({ type: 'continue' })}
          onLobby={onLobby}
        >
          {you && !won && <p>You came {placeOf(rank(you.score))}. {behind <= 200 ? `Only ${behind} points in it. One quicker answer and it’s yours.` : `${behind} points off the lead.`}</p>}
          {you && (
            <div className="quiz-recap">
              <p className={`quiz-track${table.total > 10 ? ' long' : ''}`} role="img" aria-label={`You got ${you.correct} of ${table.total} right`}>
                {table.yourResults.map((right, index) => <i key={index} className={right ? 'yes' : 'no'} />)}
              </p>
              <span>{you.correct} of {table.total}</span>
              <button className="link" type="button" onClick={share}>{shared || 'Share result'}</button>
            </div>
          )}
        </GameOver>
      ) : (
        <div className="podium-hold" />
      )}
    </Felt>
  )
}

/** Your game in a few lines to send to someone, with nothing in it that gives an answer away. */
function resultText(table: TriviaView, you: TriviaView['players'][number], place: number) {
  return [
    `Parlor Trivia, ${table.level === 'expert' ? 'Expert' : 'Hard'}`,
    // Ten to a line, so a long game doesn't wrap wherever the message happens to end.
    ...Array.from({ length: Math.ceil(table.yourResults.length / 10) }, (_, line) => table.yourResults.slice(line * 10, line * 10 + 10).map((right) => (right ? '🟩' : '🟥')).join('')),
    `${you.correct} of ${table.total} right, ${you.score} points${table.players.length > 1 ? `, ${placeOf(place)} of ${table.players.length}` : ''}`,
  ].join('\n')
}

/** What the table would say about that question, or nothing when nothing stands out. */
function remark(table: TriviaView): { text: string; lead?: boolean } | null {
  const you = table.players.find((player) => player.you)
  if (!you || table.players.length < 2 || table.right === null) return null
  const others = table.players.filter((player) => !player.you)
  const right = table.players.filter((player) => player.gained > 0)
  const before = (player: TriviaView['players'][number]) => player.score - player.gained
  // Who leads is saved for the podium on the last question.
  if (table.number < table.total && table.number > 1) {
    const top = [...others].sort((a, b) => b.score - a.score)[0]
    const led = before(you) > Math.max(...others.map(before))
    if (you.score > top.score && !led) return { text: 'You take the lead', lead: true }
    if (led && top.score > you.score) return { text: `${top.name} takes the lead` }
  }
  if (right.length === 0) return { text: 'Nobody got it' }
  if (you.gained > 0 && right.length === 1) return { text: table.players.length > 2 ? 'Only you got it' : `${others[0].name} missed it` }
  if (you.gained > 0 && others.every((player) => player.gained < you.gained)) return { text: 'You were fastest' }
  if (you.gained === 0 && right.length === 1) return { text: `Only ${right[0].name} got it` }
  if (you.gained === 0 && table.players.length > 2 && right.length === others.length) return { text: 'Everyone else had it' }
  return null
}

/** The players along the bottom, best first. After an answer they trade places once the points are in. */
function useStandings(table: TriviaView, shown: boolean) {
  const ranked = [...table.players].sort((a, b) => b.score - a.score).map((player) => player.id)
  const [order, setOrder] = useState(ranked)
  const wanted = ranked.join()
  const box = useRef<HTMLDivElement>(null)
  const was = useRef(new Map<string, { x: number; y: number }>())
  useEffect(() => {
    if (order.join() === wanted) return
    const timer = window.setTimeout(() => setOrder(ranked), shown && !reduced() ? paced(POINTS_LAND + 380) : 0)
    return () => window.clearTimeout(timer)
  }, [wanted, shown])
  useLayoutEffect(() => {
    const now = new Map<string, { x: number; y: number }>()
    for (const seat of box.current?.querySelectorAll<HTMLElement>('[data-seat]') ?? []) {
      const spot = { x: seat.offsetLeft, y: seat.offsetTop }
      now.set(seat.dataset.seat!, spot)
      const from = was.current.get(seat.dataset.seat!)
      if (!from || reduced() || (from.x === spot.x && from.y === spot.y)) continue
      const up = from.y > spot.y || from.x > spot.x
      seat.animate(
        [{ transform: `translate(${from.x - spot.x}px, ${from.y - spot.y}px)`, zIndex: up ? 2 : 1 }, { transform: `translate(${(from.x - spot.x) / 2}px, ${(from.y - spot.y) / 2 + (up ? -8 : 6)}px) scale(${up ? 1.07 : 0.96})`, zIndex: up ? 2 : 1 }, { transform: 'none', zIndex: up ? 2 : 1 }],
        { duration: paced(460), easing: EASE },
      )
    }
    was.current = now
  }, [order.join()])
  const known = order.filter((id) => ranked.includes(id))
  const players = [...known, ...ranked.filter((id) => !known.includes(id))].map((id) => table.players.find((player) => player.id === id)!)
  return { box, players }
}

/** The tightest of the four sizes a question comes in. */
const TIGHTEST = 3

/**
 * Picks the roomiest size that shows the question, the answers and everyone's score at once. It
 * only gets tighter as a game goes on, so the answers don't change height under your thumb from one
 * question to the next, and it starts over when the window changes.
 */
function useTight(strip: RefObject<HTMLElement | null>, ask: RefObject<HTMLElement | null>, round: number, now: string) {
  const tight = useRef({ round, size: 0 })
  useLayoutEffect(() => {
    const felt = strip.current?.closest<HTMLElement>('.felt')
    if (!felt) return
    const fit = (size: number) => {
      const fits = () =>
        felt.scrollHeight <= felt.clientHeight &&
        ask.current!.firstElementChild!.clientHeight <= ask.current!.clientHeight &&
        [...strip.current!.children].every((seat) => seat.scrollWidth <= seat.clientWidth)
      felt.dataset.tight = String(size)
      while (size < TIGHTEST && !fits()) felt.dataset.tight = String(++size)
      tight.current = { round, size }
    }
    fit(tight.current.round === round ? tight.current.size : 0)
    let was = `${felt.clientWidth} ${felt.clientHeight}`
    const observer = new ResizeObserver(() => {
      const is = `${felt.clientWidth} ${felt.clientHeight}`
      if (is === was) return
      was = is
      fit(0)
    })
    observer.observe(felt)
    return () => observer.disconnect()
  }, [round, now])
}

const CHEERS = ['Right!', 'Got it!', 'Nailed it!', 'Yes!', 'Spot on!']
const SHRUGS = ['Not this time', 'Nope', 'Tough one', 'Tricky one', 'Not quite']

function Trivia({ table, onAction, onLobby, away, bots }: GameProps<TriviaView>) {
  const shown = table.phase === 'reveal'
  const question = `${table.round}:${table.number}`
  // Your tap shows at once, before the table has answered.
  const [tapped, setTapped] = useState<{ question: string; choice: number } | null>(null)
  const picked = table.yourChoice ?? (table.phase === 'ask' && tapped?.question === question ? tapped.choice : null)
  const you = table.players.find((player) => player.you)
  const hit = shown && picked !== null && picked === table.right
  const streak = you?.streak ?? 0
  const choices = useRef<HTMLDivElement>(null)
  const score = useRef<HTMLElement>(null)
  const { box: strip, players: standing } = useStandings(table, shown)
  const word = shown ? remark(table) : null
  const live = useContext(Live)
  // The answer lands: paper and points for a right one, a shake and a dim for a wrong one.
  useEffect(() => {
    if (!shown || !live) return
    if (!hit) {
      cue('wrong')
      return
    }
    const button = choices.current?.children[picked!] ?? null
    cue(streak >= 3 ? 'streak' : 'right', streak - 3)
    confetti(button, Math.min(90, 30 + Math.max(0, streak - 2) * 14))
    const stop = flyPoints(button, score.current, `+${you!.gained}`)
    // The lead changes hands as your points land.
    const timer = word?.lead ? window.setTimeout(() => cue('lead'), paced(POINTS_LAND)) : undefined
    return () => {
      window.clearTimeout(timer)
      stop?.()
    }
  }, [shown, question])

  const answer = (choice: number) => {
    if (picked !== null || !table.canAnswer) return
    cue('tap')
    setTapped({ question, choice })
    onAction({ type: 'answer', choice, number: table.number })
  }
  // The table hasn't taken the answer: it was busy, or the line dropped. The buttons come back.
  const unheard = tapped?.question === question && table.canAnswer
  useEffect(() => {
    if (!unheard) return
    const timer = window.setTimeout(() => setTapped(null), 2500)
    return () => window.clearTimeout(timer)
  }, [unheard])
  const next = () => {
    if (!shown || you?.ready) return
    cue('tap')
    onAction({ type: 'next', number: table.number })
  }
  // On a keyboard: 1 to 4 or A to D answers, Enter goes on.
  const keys = useRef({ answer, next })
  keys.current = { answer, next }
  const opened = useRef(0)
  const lastKey = useRef(0)
  useEffect(() => {
    opened.current = performance.now()
  }, [question, table.phase])
  // Whoever is playing by keyboard is taken along: from the answer to Next, and on to the question.
  const ask = useRef<HTMLHeadingElement>(null)
  useTight(strip, ask, table.round, `${question} ${table.phase} ${table.players.length}`)
  const dock = useRef<HTMLDivElement>(null)
  const held = useRef(false)
  const at = document.activeElement
  held.current = Boolean(at && at !== document.body && (choices.current?.contains(at) || dock.current?.contains(at))) || (held.current && at === document.body)
  useEffect(() => {
    if (!held.current) return
    const to = shown ? dock.current?.querySelector<HTMLElement>('.quiz-next') : table.yourChoice === null ? ask.current : null
    to?.focus({ preventScroll: true })
  }, [question, shown])
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const at = event.target as HTMLElement | null
      const now = performance.now()
      // A key typed a moment ago, or in the first instant of a question, was meant for something else.
      const typing = now - lastKey.current < 350 || now - opened.current < 700
      lastKey.current = now
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || at?.closest('input, textarea, [role="dialog"]')) return
      const choice = /^[1-4]$/.test(event.key) ? Number(event.key) - 1 : 'abcd'.indexOf(event.key.toLowerCase())
      if (event.key.length === 1 && choice >= 0) {
        if (!typing) keys.current.answer(choice)
      }
      else if (event.key === 'Enter' && !at?.closest('button, a')) keys.current.next()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])

  if (table.phase === 'ready') return <QuizReady table={table} />
  if (table.phase === 'over') return <QuizOver table={table} onAction={onAction} onLobby={onLobby} />

  const people = table.players.filter((player) => !player.you && !away.has(player.id) && !bots?.has(player.id))
  const reading = people.filter((player) => !player.ready).map((player) => player.name)
  const thinking = people.filter((player) => !player.answered).map((player) => player.name)
  const verdict = hit ? CHEERS[table.number % CHEERS.length] : picked === null ? 'Out of time' : SHRUGS[table.number % SHRUGS.length]
  const lead = Math.max(...table.players.map((player) => player.score))
  return (
    <Felt kind={`trivia${shown ? (hit ? ' hit' : ' miss') : ''}`} said={table.log.at(-1)}>
      <div className="quiz-head">
        <p className={`quiz-track${table.total > 10 ? ' long' : ''}`} role="img" aria-label={`Question ${table.number} of ${table.total}`}>
          {Array.from({ length: table.total }, (_, index) => (
            <i key={index} className={index < table.yourResults.length ? (table.yourResults[index] ? 'yes' : 'no') : index === table.number - 1 ? 'now' : ''} />
          ))}
        </p>
        <p className="quiz-top">
          <span>{table.topic}</span>
          <b className={table.level}>{table.level === 'expert' ? 'Expert' : 'Hard'}</b>
          {table.double && <b className="double">Double points</b>}
        </p>
      </div>
      <h2 className={`quiz-ask${table.ask.length > 95 ? ' long' : table.ask.length <= 50 ? ' short' : ''}`} key={question} ref={ask} tabIndex={-1}><span>{table.ask}</span></h2>
      <div className="quiz-bar">
        {shown ? (
          <p className={`quiz-verdict ${hit ? 'yes' : 'no'}`} key={`v-${question}`}>
            <strong>{verdict}</strong>
            {word && <span className={`quiz-word${word.lead ? ' lead' : ''}`}>{word.text}</span>}
            {hit && streak >= 3 && <b className="quiz-streak">{streak} in a row</b>}
          </p>
        ) : (
          <QuizClock table={table} />
        )}
      </div>
      <div className="quiz-choices" ref={choices}>
        {table.choices.map((choice, index) => {
          const right = shown && table.right === index
          const wrong = shown && picked === index && !right
          const by = shown ? table.players.filter((player) => player.choice === index && !player.you).map((player) => player.name) : []
          return (
            <button
              key={`${question}:${index}`}
              className={`quiz-choice${picked === index ? ' picked' : ''}${right ? ' right' : wrong ? ' wrong' : shown || (picked !== null && picked !== index) ? ' rest' : ''}`}
              type="button"
              style={{ '--i': index } as CSSProperties}
              disabled={picked !== null || !table.canAnswer}
              onClick={() => answer(index)}
            >
              <i aria-hidden="true">{right ? '✓' : wrong ? '✗' : 'ABCD'[index]}</i>
              <span>
                {choice}
                {(right || wrong) && <span className="sr-only">{right ? ', the right answer' : ', your answer, wrong'}</span>}
                {by.length > 0 && <small>{by.join(', ')}</small>}
              </span>
            </button>
          )
        })}
      </div>
      <div className="quiz-players" data-count={table.players.length} ref={strip}>
        {standing.map((player) => (
          <div key={player.id} data-seat={player.id} className={`quiz-player${player.you ? ' you' : ''}${!shown && player.answered ? ' in' : ''}${shown && player.gained > 0 ? ' up' : ''}${lead > 0 && player.score === lead ? ' lead' : ''}`}>
            <span>{player.you ? 'You' : player.name}{away.has(player.id) ? ' (bot)' : ''}</span>
            <b ref={player.you ? score : undefined}><QuizScore score={player.score} you={player.you} /></b>
            {!shown && player.answered && <em aria-label="has answered">✓</em>}
          </div>
        ))}
      </div>
      <div className="dock" ref={dock}>
        {shown ? (
          <QuizNext key={question} table={table} waiting={reading.length > 0 ? `Waiting for ${reading.length > 2 ? `${reading.length} others` : reading.join(' and ')}` : ''} onNext={next} />
        ) : picked === null ? (
          <QuizWorth table={table} />
        ) : (
          <p className="quiz-worth">{thinking.length === 0 ? 'Locked in' : `Locked in. Waiting for ${thinking.length > 2 ? `${thinking.length} others` : thinking.join(' and ')}`}</p>
        )}
      </div>
    </Felt>
  )
}

/** Your own points are still in the air: your score climbs when they land. */
function QuizScore({ score, you }: { score: number; you: boolean }) {
  return <>{useCountUp(score, 420, you ? POINTS_LAND - 60 : 250)}</>
}

const PLACE = ['top left', 'top', 'top right', 'left', 'center', 'right', 'bottom left', 'bottom', 'bottom right']
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]

/** `here` is one phone for both players: the board names whoever is up instead of saying "you". */
export function Ultimate({ table, onAction, onLobby, away, youId, here = false, said }: GameProps<UltimateView> & { here?: boolean; said?: string }) {
  // The winning mark lands and the line lights before the end comes up.
  const overIn = useLater(table.phase === 'over', 900)
  /** How many boards a player holds, once they hold any. */
  const held = (mark: string) => {
    const count = table.boards.filter((board) => board.winner === mark).length
    return count === 0 ? '' : count === 1 ? '1 board' : `${count} boards`
  }
  const marked = useFresh(table.boards.flatMap((board, index) => board.cells.flatMap((cell, at) => (cell ? [`${index}:${at}`] : []))), 400)
  const fresh = (board: number, cell: number) => Boolean(table.boards[board].cells[cell]) && marked(`${board}:${cell}`)
  const placed = table.boards.some((board, index) => board.cells.some((_, cell) => fresh(index, cell)))
  useEffect(() => {
    if (placed) cue('pop')
  }, [table.boards])
  const winners = table.boards.map((board) => (board.winner === 'x' || board.winner === 'o' ? board.winner : null))
  const line = table.winner && table.winner !== 'draw' ? LINES.find((item) => item.every((index) => winners[index] === table.winner)) ?? [] : []
  const champ = table.seats.find((seat) => seat.mark === table.winner)
  const up = table.seats.find((seat) => seat.turn)
  const nextX = table.seats.find((seat) => seat.mark === 'o')
  // The last mark sent play to a board that is already decided, which is why the whole grid is open.
  const sentTo = table.next === null && table.last ? table.last.cell : null
  const sentDone = sentTo !== null && (Boolean(table.boards[sentTo].winner) || table.boards[sentTo].cells.every(Boolean))
  const guide =
    table.phase === 'over'
      ? ''
      : !table.canPlay
        ? table.next === null
          ? `${up?.name ?? 'They'} can play on any open board.`
          : `${up?.name ?? 'They'} ${up?.name ? 'is' : 'are'} sent to the ${PLACE[table.next]} board.`
        : table.next !== null
          ? `Play in the ${PLACE[table.next]} board, lit up below.`
          : sentDone
            ? `The ${PLACE[sentTo!]} board is finished, so play on any open board.`
            : 'Play on any open board. The cell you pick sends the next move to that board.'
  // A tap on a board that isn't in play: the lit board gives a small nod, so the eye finds it.
  function pointToLive(event: React.MouseEvent<HTMLElement>) {
    cue('tap')
    const live = event.currentTarget.parentElement?.querySelector('.mini.live')
    if (live && !reduced()) live.animate([{ transform: 'none' }, { transform: 'scale(1.04)' }, { transform: 'none' }], { duration: paced(320), easing: 'ease-out' })
  }
  return (
    <Felt kind="ultimate" said={said || table.log.at(-1)}>
      {(() => {
        const x = table.seats.find((seat) => seat.mark === 'x')
        const o = table.seats.find((seat) => seat.mark === 'o')
        const fresh = table.phase === 'play' && table.boards.every((board) => board.cells.every((cell) => !cell))
        return (
          <Opening
            cue={fresh ? `ultimate:${x?.id}:${o?.id}` : null}
            title={x?.id === youId ? 'You go first' : `${x?.name ?? 'X'} goes first`}
            line={`${x?.id === youId ? 'You play' : `${x?.name} plays`} X, ${o?.id === youId ? 'you play' : `${o?.name} plays`} O.`}
          />
        )
      })()}
      <div className="seats pair">
        {table.seats.map((seat) => (
          <SeatChip
            key={seat.id}
            id={seat.id}
            name={seat.name}
            you={seat.id === youId}
            active={seat.turn && table.phase === 'play'}
            away={away.has(seat.id)}
            marks={<i className={`mark-badge ${seat.mark}`}>{seat.mark.toUpperCase()}</i>}
            sub={
              table.phase === 'over'
                ? seat.mark === table.winner ? 'Wins' : table.winner === 'draw' ? 'Draw' : '\u00a0'
                : seat.turn ? (seat.id === youId ? 'Your move' : 'Up now') : held(seat.mark) || (seat.mark === 'x' ? 'Moves first' : 'Moves second')
            }
          />
        ))}
      </div>
      <h2 className="banner">{table.canPlay ? `${here ? `${table.seats.find((seat) => seat.turn)?.name}, your` : 'Your'} move as ${table.you?.toUpperCase()}.` : table.banner}</h2>
      <p className="notes">{guide}</p>
      <div className="meta" role="group" aria-label="Nine boards">
        {table.boards.map((board, boardIndex) => {
          const forced = table.next
          const live = !board.winner && forced === boardIndex && table.phase === 'play'
          const openBoard = !board.winner && (forced === null || forced === boardIndex)
          // Decided boards go quiet with the rest while another board is in play.
          const idle = table.phase === 'play' && forced !== null && forced !== boardIndex
          return (
            <div key={boardIndex} className={`mini${live ? ' live' : ''}${idle ? ' idle' : ''}${board.winner ? ` won ${board.winner}` : ''}${line.includes(boardIndex) ? ' line' : ''}`} onClick={idle && table.canPlay ? pointToLive : undefined}>
              {board.winner === 'x' && <strong className="claim x">X</strong>}
              {board.winner === 'o' && <strong className="claim o">O</strong>}
              {board.winner === 'draw' && <strong className="claim draw">Draw</strong>}
              <div className="cells">
                {board.cells.map((cell, cellIndex) => {
                  const playable = table.canPlay && openBoard && !cell
                  const label = cell ? `${cell.toUpperCase()}, ${PLACE[boardIndex]} board, ${PLACE[cellIndex]}` : `Empty, ${PLACE[boardIndex]} board, ${PLACE[cellIndex]}`
                  const last = table.last?.board === boardIndex && table.last.cell === cellIndex
                  if (!playable) {
                    return <span key={cellIndex} className={`cell${cell ? ` ${cell}` : ''}${fresh(boardIndex, cellIndex) ? ' pop' : ''}${last ? ' last' : ''}`} aria-label={last ? `${label}, played last` : label}>{cell ? cell.toUpperCase() : ''}</span>
                  }
                  return (
                    <button key={cellIndex} className="cell open" type="button" aria-label={`Play ${table.you?.toUpperCase() ?? ''} in the ${PLACE[cellIndex]} of the ${PLACE[boardIndex]} board`} onClick={() => onAction({ type: 'place', board: boardIndex, cell: cellIndex })} />
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
      {table.phase === 'over' && overIn && table.winner !== 'draw' && (
        <Finish
          ending={
            here || champ?.id === youId
              ? { kind: 'shower', items: [table.winner === 'o' ? 'O' : 'X'], colors: ['var(--trim)', 'var(--felt-text)'] }
              : { kind: 'dim' }
          }
        />
      )}
      {table.phase === 'over' && overIn ? (
        <GameOver
          title={table.winner === 'draw' ? 'Draw' : `${champ?.id === youId ? 'You win' : `${champ?.name ?? 'Someone'} wins`}`}
          tone={table.winner === 'draw' ? 'neutral' : here || champ?.id === youId ? 'win' : 'lose'}
          primary="Play again"
          onPrimary={() => onAction({ type: 'continue' })}
          onLobby={onLobby}
        >
          <p>{table.winner === 'draw' ? 'Every board is decided and nobody has three in a line.' : 'Three boards in a line.'} Next game, {nextX?.id === youId ? 'you are' : `${nextX?.name ?? 'the other player'} is`} X and {nextX?.id === youId ? 'go' : 'goes'} first.</p>
        </GameOver>
      ) : (
        <div className="dock">
          <p className="dock-wait">{table.phase === 'over' ? table.banner : table.canPlay ? (here ? `${table.seats.find((seat) => seat.turn)?.name}’s move` : 'Tap a square') : `Waiting on ${table.seats.find((seat) => seat.turn)?.name ?? 'the other player'}`}</p>
        </div>
      )}
    </Felt>
  )
}

const SUIT_MARK: Record<Suit, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }

function solitaireLow(rank: number) {
  return rank === 14 ? 1 : rank
}

type Picked = { column: number; index: number } | 'waste' | null
type SolitaireTarget = { pile: 'tableau'; column: number } | { pile: 'foundation'; suit: Suit }

/** The bar's undo button lives outside the board; it asks the board to take the move back. */
export const SOLITAIRE_UNDO = 'parlor:solitaire-undo'

/** A small no: the card shakes its head where it lies. */
function nudge(el: Element | null) {
  if (!el || reduced()) return
  el.animate([{ transform: 'none' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: paced(220), easing: 'ease-out', id: 'fx' })
}

/** A card turning face up where it lies. */
function turnOver(el: Element, delay = 0) {
  if (reduced()) return
  el.animate([{ transform: 'perspective(600px) rotateY(90deg)' }, { transform: 'none' }], { duration: paced(240), delay: paced(delay), easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards', id: 'fx' })
}

/** Klondike is dealt in rows: one card to each column, left to right, then the next row. */
function dealOrder(column: number, index: number) {
  return index * 7 - (index * (index - 1)) / 2 + (column - index)
}

function Solitaire({ table, onAction, onLobby }: GameProps<SolitaireView>) {
  const won = table.phase === 'over'
  // A win plays its fountain first; out of moves comes up once the last move settles. A tap on
  // the table brings the panel up at once.
  const [hurry, setHurry] = useState(false)
  const endIn = useLater(won || table.stuck, won ? paced(2500) : 700) || (hurry && (won || table.stuck))
  const [picked, setPicked] = useState<Picked>(null)
  const [confirmNew, setConfirmNew] = useState(false)
  const [finishing, setFinishing] = useState(false)
  // Taking a move back during the play-out stops it until the player moves on again: `held` is
  // the move count the take-back left, once it has landed.
  const held = useRef<number | { from: number } | null>(null)
  if (held.current !== null && typeof held.current === 'object' && table.moves !== held.current.from) held.current = table.moves
  const feltRef = useRef<HTMLDivElement>(null)
  const tableauRef = useRef<HTMLDivElement>(null)
  const rects = useCardRects(feltRef)
  const drag = useRef<{ from: Picked; x: number; y: number; els: HTMLElement[]; moved: boolean } | null>(null)
  const signature = JSON.stringify([table.stock, table.waste, table.foundations, table.tableau.map((pile) => pile.length)])
  const faceDown = table.tableau.reduce((sum, pile) => sum + pile.filter((item) => !item.up).length, 0)
  // A fresh deal has the stair-step layout untouched: one to seven cards, nothing home yet.
  const freshDeal = faceDown === 21 && table.stock === 24 && !table.waste && table.tableau.every((pile, column) => pile.length === column + 1) && table.foundations.every((pile) => !pile.top)
  // A deal is known by its face-up cards. Turning the whole stock over brings the counts back
  // to a fresh deal's, but the same face-up cards, so it does not deal again; a new deal does.
  const dealKey = useRef('played')
  if (freshDeal) dealKey.current = table.tableau.map((pile) => (pile.at(-1)?.card ? cardKey(pile.at(-1)!.card!) : '')).join()
  const dealing = useDeal(dealKey.current, freshDeal) && freshDeal
  const previousStock = usePrevious(table.stock)
  const stockRef = useRef<HTMLButtonElement>(null)
  const wasteRect = useRef<DOMRect | null>(null)
  const stockRect = useRef<DOMRect | null>(null)
  const seen = useRef<Set<string> | null>(null)
  // How much room the columns have above the dock, and the card sizes from the stylesheet.
  const [fit, setFit] = useState<{ room: number; card: number; up: number; least: number; down: number } | null>(null)

  useEffect(() => {
    if (!won && !table.stuck) setHurry(false)
    if (won || !table.decided) {
      setFinishing(false)
      held.current = null
    }
  }, [won, table.stuck, table.decided])

  // Once every card is showing the game is won: after a beat, the cards play themselves home.
  useEffect(() => {
    if (!table.decided || won || finishing) return
    if (held.current !== null && (typeof held.current === 'object' || table.moves <= held.current)) return
    held.current = null
    const timer = window.setTimeout(() => setFinishing(true), paced(500))
    return () => window.clearTimeout(timer)
  }, [table.decided, won, finishing, table.moves])

  // Turning the waste back over: the pile slides back from the waste into the stock.
  useLayoutEffect(() => {
    if (previousStock === 0 && table.stock > 0 && wasteRect.current && stockRef.current) {
      const back = stockRef.current.querySelector('.pcard')
      if (back) {
        flyFrom(back, wasteRect.current, 320)
        cue('shuffle')
      }
    }
    wasteRect.current = null
  }, [table.stock])

  // Any change on the table ends a drag's lit piles, so they never point at a stale card.
  useEffect(() => {
    setPicked(null)
  }, [signature])

  // Moved cards slide from where they were; a card just turned over in a column flips; a card
  // sent home from the stock while the deal plays itself out flies from the stock.
  useLayoutEffect(() => {
    const now = new Set<string>()
    let turned = false
    feltRef.current?.querySelectorAll<HTMLElement>('[data-card]').forEach((el) => {
      const key = el.dataset.card!
      now.add(key)
      // A new deal is dealt from the stock below; nothing flies from the last game.
      const from = dealing ? undefined : rects.take(key) ?? (stockRect.current && el.closest('.sol-foundations') ? stockRect.current : undefined)
      if (from) flyFrom(el, from, finishing ? 260 : 300)
      else if (seen.current && !seen.current.has(key) && !dealing && el.closest('[data-col]')) {
        turnOver(el, 60)
        turned = true
      }
    })
    if (turned) cue('flip')
    seen.current = now
    stockRect.current = null
  }, [signature])

  // The deal: cards leave the stock one row at a time, the last card of each column turning up.
  useLayoutEffect(() => {
    if (!dealing || !stockRef.current) return
    const from = stockRef.current.getBoundingClientRect()
    feltRef.current?.querySelectorAll<HTMLElement>('[data-col]').forEach((col) => {
      const column = Number(col.dataset.col)
      Array.from(col.children).forEach((el, index) => {
        const order = dealOrder(column, index)
        flyFrom(el, from, 380, order * 45)
        const face = el.querySelector('[data-card]')
        if (face) turnOver(face, order * 45 + 300)
      })
    })
    cue('deal')
  }, [dealing])

  // Long columns tighten so the whole tableau stays above the dock: face-down cards stack close,
  // face-up ones give up their spacing only as far as they need to.
  useLayoutEffect(() => {
    const tableau = tableauRef.current
    const felt = tableau?.closest<HTMLElement>('.felt')
    if (!tableau || !felt) return
    const measure = () => {
      const style = getComputedStyle(tableau)
      const px = (name: string) => parseFloat(style.getPropertyValue(name)) || 0
      const dock = felt.querySelector(':scope > .dock')
      const bottom = dock ? dock.getBoundingClientRect().top : felt.getBoundingClientRect().bottom
      const room = Math.floor(bottom - (tableau.getBoundingClientRect().top + felt.scrollTop) - 8)
      const next = { room, card: px('--card-h'), up: px('--up'), least: px('--up-least'), down: px('--down') }
      setFit((last) => (last && JSON.stringify(last) === JSON.stringify(next) ? last : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(felt)
    return () => observer.disconnect()
  }, [])

  function spacing(pile: SolitaireView['tableau'][number]): CSSProperties | undefined {
    if (!fit || !fit.card) return undefined
    const down = pile.filter((item) => !item.up).length
    const up = pile.length - down
    if (up < 2) return undefined
    const show = Math.max(fit.least, Math.min(fit.up, Math.floor((fit.room - fit.card - down * fit.down) / (up - 1))))
    return show < fit.up ? ({ '--show': `${show}px` } as CSSProperties) : undefined
  }

  const justLanded = useFresh(table.foundations.flatMap((pile) => (pile.top ? [cardKey(pile.top)] : [])), 350)
  const landed = table.foundations.find((pile) => pile.top && justLanded(cardKey(pile.top)))

  // Every card is showing and the player asked to finish: one card home at a time.
  useEffect(() => {
    if (!finishing || won) return
    const timer = window.setTimeout(() => {
      rects.remember()
      stockRect.current = stockRef.current?.getBoundingClientRect() ?? null
      onAction({ type: 'finish' })
      cue('snap')
    }, paced(120))
    return () => window.clearTimeout(timer)
  }, [finishing, signature])

  function undo() {
    if (!table.canUndo) return
    held.current = { from: table.moves }
    setFinishing(false)
    rects.remember()
    onAction({ type: 'undo' })
    cue('tap')
  }
  const undoRef = useRef(undo)
  undoRef.current = undo
  useEffect(() => {
    const onUndo = () => undoRef.current()
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        undoRef.current()
      }
    }
    window.addEventListener(SOLITAIRE_UNDO, onUndo)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener(SOLITAIRE_UNDO, onUndo)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const movingFrom = (from: Picked): Card[] => {
    if (from === 'waste') return table.waste ? [table.waste] : []
    if (!from) return []
    return table.tableau[from.column].slice(from.index).flatMap((item) => (item.card ? [item.card] : []))
  }

  const red = (card: Card) => card.suit === 'hearts' || card.suit === 'diamonds'
  const under = (card: Card, onto: Card) => red(card) !== red(onto) && solitaireLow(card.rank) + 1 === solitaireLow(onto.rank)

  /** The cards from here down move together: face up, each one under the last. */
  function movable(from: Picked) {
    const cards = movingFrom(from)
    if (cards.length === 0) return false
    if (from !== 'waste' && from && table.tableau[from.column].slice(from.index).some((item) => !item.card)) return false
    return cards.every((card, index) => index === 0 || under(card, cards[index - 1]))
  }

  function source(from: Picked): { pile: 'waste' } | { pile: 'tableau'; column: number; index: number } {
    if (from === 'waste' || !from) return { pile: 'waste' }
    return { pile: 'tableau', column: from.column, index: from.index }
  }

  function fitsColumn(from: Picked, column: number) {
    const cards = movingFrom(from)
    if (cards.length === 0 || !movable(from)) return false
    if (from !== 'waste' && from?.column === column) return false
    const pile = table.tableau[column]
    const top = [...pile].reverse().find((item) => item.card)?.card
    if (!top) return pile.length === 0 && solitaireLow(cards[0].rank) === 13
    return under(cards[0], top)
  }

  function fitsFoundation(from: Picked, suit: Suit) {
    const cards = movingFrom(from)
    if (cards.length !== 1 || cards[0].suit !== suit) return false
    const top = table.foundations.find((pile) => pile.suit === suit)?.top ?? null
    if (!top) return solitaireLow(cards[0].rank) === 1
    return solitaireLow(cards[0].rank) === solitaireLow(top.rank) + 1
  }

  function fits(from: Picked, to: SolitaireTarget) {
    return to.pile === 'foundation' ? fitsFoundation(from, to.suit) : fitsColumn(from, to.column)
  }

  function shift(from: Picked, to: SolitaireTarget) {
    rects.remember()
    onAction({ type: 'shift', from: source(from), to })
    cue(to.pile === 'foundation' ? 'pop' : 'snap')
  }

  /**
   * Where a tap sends a card, or the run under it: home when it builds there, else onto a
   * column that takes it, and an empty column only for a king that isn't already heading one.
   */
  function bestMove(from: Picked): SolitaireTarget | null {
    const cards = movingFrom(from)
    if (cards.length === 1 && fitsFoundation(from, cards[0].suit)) return { pile: 'foundation', suit: cards[0].suit }
    let empty: number | null = null
    for (let column = 0; column < 7; column++) {
      if (!fitsColumn(from, column)) continue
      if (table.tableau[column].length > 0) return { pile: 'tableau', column }
      empty ??= column
    }
    const heading = from !== 'waste' && from !== null && from.index === 0
    return empty !== null && !heading ? { pile: 'tableau', column: empty } : null
  }

  /** One tap moves the card. With nowhere to go, it shakes its head. */
  function tap(from: Picked, el: Element | null) {
    if (finishing) return
    const to = bestMove(from)
    if (to) {
      shift(from, to)
      return
    }
    cue('tap')
    nudge(el)
  }

  // Dragging: the run follows the finger, the piles it can land on light up, and it lands on the
  // one it covers most, or slides back.
  function startDrag(event: React.PointerEvent, from: Picked) {
    if (event.button !== 0 || !from || finishing || !movable(from)) return
    const run = from === 'waste'
      ? Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-card]'))
      : Array.from(feltRef.current?.querySelectorAll<HTMLElement>(`[data-col="${from.column}"] [data-card]`) ?? []).slice(from.index - table.tableau[from.column].findIndex((item) => item.card))
    drag.current = { from, x: event.clientX, y: event.clientY, els: run, moved: false }
  }

  function dropTarget(head: HTMLElement, from: Picked) {
    const card = head.getBoundingClientRect()
    let best: { to: SolitaireTarget; area: number } | null = null
    let missed = false
    feltRef.current?.querySelectorAll<HTMLElement>('[data-drop]').forEach((el) => {
      const spot = el.dataset.drop!
      const to: SolitaireTarget = spot.startsWith('col-') ? { pile: 'tableau', column: Number(spot.slice(4)) } : { pile: 'foundation', suit: spot.slice(6) as Suit }
      const box = el.getBoundingClientRect()
      // A column's lane runs on down past its last card, so a card let go below a short pile still lands.
      const bottom = to.pile === 'tableau' ? Math.max(box.bottom, window.innerHeight) : box.bottom
      const width = Math.min(card.right, box.right) - Math.max(card.left, box.left)
      const height = Math.min(card.bottom, bottom) - Math.max(card.top, box.top)
      if (width <= 0 || height <= 0) return
      if (to.pile === 'tableau' && from !== 'waste' && from?.column === to.column) return
      if (!fits(from, to)) {
        missed = true
        return
      }
      if (!best || width * height > best.area) best = { to, area: width * height }
    })
    return { to: (best as { to: SolitaireTarget } | null)?.to ?? null, missed }
  }

  useEffect(() => {
    function onMove(event: PointerEvent) {
      const current = drag.current
      if (!current) return
      const dx = event.clientX - current.x
      const dy = event.clientY - current.y
      if (!current.moved && dx * dx + dy * dy < 64) return
      if (!current.moved) setPicked(current.from)
      current.moved = true
      for (const el of current.els) {
        el.style.transform = `translate(${dx}px, ${dy}px) rotate(1.5deg)`
        el.style.zIndex = '20'
        el.style.pointerEvents = 'none'
        el.classList.add('dragging')
      }
    }
    function onUp() {
      const current = drag.current
      drag.current = null
      if (!current?.moved || !current.els[0]) return
      const { to, missed } = dropTarget(current.els[0], current.from)
      setPicked(null)
      if (to) shift(current.from, to)
      for (const el of current.els) {
        const moved = el.style.transform
        el.style.transform = ''
        el.style.zIndex = ''
        el.style.pointerEvents = ''
        el.classList.remove('dragging')
        if (!to && !reduced()) el.animate([{ transform: moved }, { transform: 'none' }], { duration: paced(220), easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', id: 'fx' })
      }
      if (!to && missed) cue('error')
      // Swallow the click that follows a drag.
      swallowNextTap()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  })

  const hint = finishing ? '' : table.decided ? 'Every card is showing.' : table.moves === 0 ? 'Tap a card to move it, or drag it where you like.' : ''
  return (
    <Felt kind="solitaire" said={table.log.at(-1) ?? table.banner}>
      <div className="felt-inner" ref={feltRef} onPointerDown={() => (won || table.stuck) && !endIn && setHurry(true)}>
        <div className="sol-head">
          <h2 className="banner">{table.banner}</h2>
          <p className={`sol-hint${table.decided ? ' on' : ''}`} aria-live="polite">{hint}</p>
        </div>
        <div className="sol-top">
          <button
            ref={stockRef}
            className="slot stock"
            type="button"
            aria-label={table.stock > 0 ? `Turn a card, ${table.stock} left` : 'Turn the waste back over'}
            onClick={() => {
              if (finishing) return
              rects.remember()
              if (table.stock === 0) wasteRect.current = feltRef.current?.querySelector('.sol-top .slot:nth-child(2) .pcard')?.getBoundingClientRect() ?? null
              onAction({ type: 'draw', from: 'stock' })
              cue('flip')
            }}
          >
            {table.stock > 0 ? <CardBack /> : <span className="slot-label">{table.waste ? '↺' : ''}</span>}
          </button>
          <div className="slot">
            {table.waste ? (
              <span onPointerDown={(event) => startDrag(event, 'waste')} className="drag-handle">
                <PlayingCard key={cardKey(table.waste)} card={table.waste} onClick={() => tap('waste', feltRef.current?.querySelector(`[data-card="${cardKey(table.waste!)}"]`) ?? null)} className="flip-in" />
              </span>
            ) : (
              <span className="slot-label" />
            )}
          </div>
          <div className="sol-foundations">
            {SUITS.map((suit) => {
              const top = table.foundations.find((pile) => pile.suit === suit)?.top ?? null
              const live = picked && fitsFoundation(picked, suit)
              return (
                <div key={suit} className={`slot${live ? ' live' : ''}`} data-drop={`found-${suit}`}>
                  {top ? (
                    <PlayingCard card={top} className={landed?.suit === suit ? 'land' : ''} />
                  ) : (
                    <span className={`slot-empty${suit === 'hearts' || suit === 'diamonds' ? ' red' : ''}`} role="img" aria-label={`${suit} foundation`}>
                      {SUIT_MARK[suit]}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
        <div className="sol-tableau" ref={tableauRef}>
          {table.tableau.map((pile, column) => (
            <div key={column} className={`sol-col${picked && fitsColumn(picked, column) ? ' live' : ''}`} data-col={column} data-drop={`col-${column}`} style={spacing(pile)}>
              {pile.length === 0 ? (
                <span className={`slot${picked && fitsColumn(picked, column) ? ' live' : ''}`} role="img" aria-label="Empty column, kings only" />
              ) : (
                pile.map((item, index) => {
                  if (!item.card) return <CardBack key={`${column}-${index}`} />
                  const key = cardKey(item.card)
                  return (
                    <span key={key} className="drag-handle" onPointerDown={(event) => startDrag(event, { column, index })}>
                      <PlayingCard card={item.card} onClick={() => tap({ column, index }, feltRef.current?.querySelector(`[data-card="${key}"]`) ?? null)} />
                    </span>
                  )
                })
              )}
            </div>
          ))}
        </div>
      </div>
      {!won && table.stuck && endIn ? (
        <>
          <Finish ending={{ kind: 'dim' }} />
          <GameOver title="Out of moves" tone="lose" primary="New game" onPrimary={() => onAction({ type: 'continue' })} onLobby={onLobby}>
            <p>
              {table.home} of 52 home, and nothing left that helps.
              {table.canUndo && <> <button className="link" type="button" onClick={undo}>Take back a move</button> or deal again.</>}
            </p>
          </GameOver>
        </>
      ) : won && endIn ? (
        <GameOver title="Solved" tone="win" primary="New game" onPrimary={() => onAction({ type: 'continue' })} onLobby={onLobby}>
          <p>All 52 home in {table.moves} {table.moves === 1 ? 'move' : 'moves'}.</p>
        </GameOver>
      ) : (
        <div className="dock">
          {won || finishing ? (
            <p className="dock-wait">{won ? `Solved in ${table.moves} ${table.moves === 1 ? 'move' : 'moves'}.` : 'Sending every card home'}</p>
          ) : confirmNew ? (
            <>
              <p className="dock-wait">Deal a new game?</p>
              <button className="btn" type="button" onClick={() => setConfirmNew(false)}>Keep playing</button>
              <button className="btn primary" type="button" onClick={() => { setConfirmNew(false); onAction({ type: 'continue' }) }}>New deal</button>
            </>
          ) : (
            <>
              <button className="btn ghost light" type="button" onClick={() => setConfirmNew(true)}>New deal</button>
              {table.decided && !finishing && <button className="btn primary" type="button" onClick={() => { held.current = null; setFinishing(true) }}>Finish</button>}
            </>
          )}
        </div>
      )}
      {won && <Finish ending={{ kind: 'fountain' }} />}
    </Felt>
  )
}
