import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { REACTIONS, type Reaction, type RoomView } from '../shared/protocol'
import { cue } from './feel'
import { describeEnd } from './records'

/** Faces fly up from the seat; short lines are said in a bubble over it. */
const LOOK: Record<Reaction, { face?: string; line?: string; label: string }> = {
  laugh: { face: '😂', label: 'Laugh' },
  clap: { face: '👏', label: 'Clap' },
  wow: { face: '😮', label: 'Wow' },
  cry: { face: '😭', label: 'Cry' },
  fire: { face: '🔥', label: 'On fire' },
  think: { face: '🤔', label: 'Hmm' },
  nice: { line: 'Nice one!', label: 'Nice one!' },
  close: { line: 'So close!', label: 'So close!' },
  hurry: { line: 'Any day now', label: 'Any day now' },
  gg: { line: 'Good game!', label: 'Good game!' },
}

interface Shown { key: string; mark: Reaction; name: string; x: number; y: number; tag: boolean; lean: number }

/** Over the seat it came from, or along the top of the table for one that isn't on screen. */
function spotFor(id: string, you: boolean, line: boolean): Pick<Shown, 'x' | 'y' | 'tag'> {
  const shell = document.querySelector('.table-col')?.getBoundingClientRect() ?? document.body.getBoundingClientRect()
  const seat = document.querySelector(`.table-col [data-seat="${CSS.escape(id)}"]`)?.getBoundingClientRect()
  if (seat && seat.width > 0 && seat.top > shell.top + 40 && seat.bottom < shell.bottom) {
    return { x: Math.min(shell.right - 48, Math.max(shell.left + 48, seat.left + seat.width / 2)), y: seat.top + (line ? 2 : Math.min(20, seat.height / 2)), tag: false }
  }
  if (you) return { x: shell.left + shell.width / 2, y: shell.bottom - 150, tag: false }
  return { x: shell.left + shell.width * (0.25 + Math.random() * 0.5), y: shell.top + 150, tag: true }
}

/** Everybody's reactions, floating over the table. Never in the way of a tap. */
export function ReactLayer({ view }: { view: RoomView }) {
  const [shown, setShown] = useState<Shown[]>([])
  const seen = useRef<{ code: string; id: number }>({ code: '', id: 0 })
  const show = useCallback((from: string, mark: Reaction, key: string) => {
    const player = view.players.find((item) => item.id === from)
    if (!player || document.hidden) return
    cue('react', REACTIONS.indexOf(mark) % 6)
    // Gone when its animation ends, or by the clock if the page was asleep for it.
    window.setTimeout(() => setShown((list) => list.filter((item) => item.key !== key)), 4000)
    setShown((list) => [...list.slice(-9), { key, mark, name: player.name, ...spotFor(from, from === view.youId, Boolean(LOOK[mark].line)), lean: Math.random() * 2 - 1 }])
  }, [view.players, view.youId])
  useEffect(() => {
    const last = view.reacts?.at(-1)?.id ?? 0
    const before = seen.current
    seen.current = { code: view.code, id: Math.max(last, before.code === view.code ? before.id : 0) }
    // Whatever was in the air when you sat down has been seen by the others already.
    if (before.code !== view.code) return
    for (const item of view.reacts ?? []) if (item.id > before.id) show(item.seat, item.mark, `r${item.id}`)
  }, [view.reacts?.at(-1)?.id, view.code])
  useBanter(view, show)
  return (
    <div className="reacts">
      {shown.map((item) => {
        const look = LOOK[item.mark]
        return (
          <div
            key={item.key}
            className={`react ${look.face ? 'face' : 'line'}`}
            style={{ left: item.x, top: item.y, '--lean': item.lean } as CSSProperties}
            aria-hidden="true"
            onAnimationEnd={(event) => event.target === event.currentTarget && setShown((list) => list.filter((other) => other.key !== item.key))}
          >
            <b>{look.face ?? look.line}</b>
            {item.tag && <small>{item.name}</small>}
          </div>
        )
      })}
      <p className="sr-only" aria-live="polite">{shown.length > 0 && `${shown.at(-1)!.name}: ${LOOK[shown.at(-1)!.mark].label}`}</p>
    </div>
  )
}

/** What a bot might answer with. */
const REPLIES: Record<Reaction, Reaction[]> = {
  laugh: ['laugh', 'think'], clap: ['laugh', 'fire'], wow: ['wow', 'think'], cry: ['laugh', 'clap'], fire: ['wow', 'clap'],
  think: ['think', 'laugh'], nice: ['clap', 'laugh'], close: ['cry', 'think'], hurry: ['think', 'laugh'], gg: ['gg', 'clap'],
}
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

/**
 * With only bots for company, they have a little to say too: a reply now and then, and something
 * at the end of a game. It happens on this page alone, and never when friends are at the table.
 */
function useBanter(view: RoomView, show: (from: string, mark: Reaction, key: string) => void) {
  const count = useRef(0)
  const latest = useRef(show)
  latest.current = show
  const bots = view.players.filter((player) => player.bot)
  const alone = view.status === 'playing' && bots.length > 0 && view.players.length === bots.length + 1
  const say = (from: string, mark: Reaction, wait: number) => window.setTimeout(() => latest.current(from, mark, `b${count.current++}`), wait)

  const last = view.reacts?.at(-1)
  const answered = useRef(last?.id ?? 0)
  useEffect(() => {
    if (!last || last.id <= answered.current) return
    answered.current = last.id
    if (!alone || last.seat !== view.youId || Math.random() > 0.6) return
    const timer = say(pick(bots).id, pick(REPLIES[last.mark]), 700 + Math.random() * 900)
    return () => window.clearTimeout(timer)
  }, [last?.id])

  const end = view.table && view.game !== 'solitaire' ? describeEnd(view.table as Record<string, unknown>, view.youId, view.players.find((player) => player.id === view.youId)?.name ?? '') : null
  const over = end ? `${view.deal}:${view.played}` : ''
  const spoke = useRef(over)
  useEffect(() => {
    if (over === spoke.current) return
    spoke.current = over
    if (!over || !alone) return
    const good = end!.win || end!.escape
    // The end of the game has its own show first.
    const timers = [say(pick(bots).id, good ? pick<Reaction>(['clap', 'cry', 'gg', 'nice']) : pick<Reaction>(['gg', 'fire', 'laugh', 'close']), 2600)]
    if (bots.length > 1 && Math.random() < 0.5) timers.push(say(bots.at(-1)!.id, pick<Reaction>(['wow', 'clap', 'laugh']), 3700))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [over])
}

/** The button in the header, and the tray it opens. */
export function ReactButton({ open, onOpen, canReact, onReact }: { open: boolean; onOpen: (open: boolean) => void; canReact: boolean; onReact: (mark: Reaction) => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) onOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      onOpen(false)
      box.current?.querySelector('button')?.focus()
    }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', escape)
    }
  }, [open, onOpen])
  const throwIt = (mark: Reaction) => {
    onReact(mark)
    onOpen(false)
  }
  return (
    <div className="react-box" ref={box}>
      <button className="icon-btn" type="button" aria-label="React" title="React" aria-expanded={open} disabled={!canReact} onClick={() => { cue('tap'); onOpen(!open) }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="8.5" /><path d="M8.2 13.8a4.4 4.4 0 0 0 7.6 0" /><path d="M9 9.2v.6M15 9.2v.6" strokeWidth="2.4" /></g></svg>
      </button>
      {open && (
        <div className="react-tray" role="group" aria-label="Reactions">
          {REACTIONS.map((mark) => (
            <button key={mark} className={LOOK[mark].face ? 'react-face' : 'react-line'} type="button" aria-label={LOOK[mark].label} onClick={() => throwIt(mark)}>
              {LOOK[mark].face ?? LOOK[mark].line}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
