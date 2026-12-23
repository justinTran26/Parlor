import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { CascadeCard } from '../shared/games/cascade'
import { cardKey, isRed, JOKER, rankLabel, type Card, type Suit } from '../shared/cards'

const SUIT: Record<Suit, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }

function useHold(onClick?: () => void) {
  const [open, setOpen] = useState(false)
  const timer = useRef<number | null>(null)
  const suppress = useRef(false)
  const origin = useRef<{ x: number; y: number } | null>(null)

  function clearTimer() {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return {
    open,
    close() {
      setOpen(false)
    },
    swallow(event: MouseEvent) {
      event.stopPropagation()
      if (suppress.current) {
        suppress.current = false
        return true
      }
      return false
    },
    props: {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        if (event.button !== 0) return
        suppress.current = false
        origin.current = { x: event.clientX, y: event.clientY }
        clearTimer()
        timer.current = window.setTimeout(() => {
          suppress.current = true
          setOpen(true)
        }, 380)
        // A mouse can leave the card at once: watch the whole window, so a quick drag or a
        // release elsewhere never turns into a long press.
        const start = origin.current
        const stop = () => {
          clearTimer()
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', stop)
          window.removeEventListener('pointercancel', stop)
        }
        const onMove = (move: globalThis.PointerEvent) => {
          const dx = move.clientX - start.x
          const dy = move.clientY - start.y
          if (dx * dx + dy * dy > 144) stop()
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', stop)
        window.addEventListener('pointercancel', stop)
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        if (!origin.current) return
        const dx = event.clientX - origin.current.x
        const dy = event.clientY - origin.current.y
        if (dx * dx + dy * dy > 144) clearTimer()
      },
      onPointerUp() {
        clearTimer()
      },
      onPointerCancel() {
        clearTimer()
      },
      onContextMenu(event: MouseEvent) {
        event.preventDefault()
      },
      onClick(event: MouseEvent) {
        if (suppress.current) {
          event.preventDefault()
          event.stopPropagation()
          suppress.current = false
          return
        }
        onClick?.()
      },
    },
  }
}

function Inspect({ open, swallow, close, children }: { open: boolean; swallow: (event: MouseEvent) => boolean; close: () => void; children: ReactNode }) {
  if (!open) return null
  return createPortal(
    <div
      className="inspect"
      role="button"
      tabIndex={0}
      aria-label="Close card"
      onClick={(event) => {
        if (!swallow(event)) close()
      }}
    >
      {children}
    </div>,
    document.body,
  )
}

export function PlayingCard({
  card,
  selected,
  dead,
  onClick,
  className: extra = '',
  style,
  label: named,
}: {
  card: Card
  selected?: boolean
  dead?: boolean
  onClick?: () => void
  className?: string
  style?: CSSProperties
  label?: string
}) {
  const hold = useHold(onClick)
  const label = named ?? `${rankLabel(card.rank)} of ${card.suit}`
  const className = `pcard${isRed(card) ? ' red' : ''}${card.rank === JOKER ? ' joker' : ''}${selected ? ' picked' : ''}${dead ? ' dead' : ''}${extra ? ` ${extra}` : ''}`
  // A joker shows a star in the corner, where a rank goes, so it reads in a fanned hand too.
  const face = card.rank === JOKER ? (
    <>
      <span>★</span>
      <strong>
        ★<em>Joker</em>
      </strong>
    </>
  ) : (
    <>
      <span className={card.rank === 10 ? 'ten' : undefined}>
        {rankLabel(card.rank)}
        <i>{SUIT[card.suit]}</i>
      </span>
      <strong>{SUIT[card.suit]}</strong>
    </>
  )
  const inspect = (
    <Inspect open={hold.open} swallow={hold.swallow} close={hold.close}>
      <div className={`pcard big${isRed(card) ? ' red' : ''}`} aria-hidden="true">
        {face}
      </div>
    </Inspect>
  )
  if (!onClick) {
    return (
      <div className={className} style={style} data-card={cardKey(card)} role="img" aria-label={label} {...hold.props}>
        {face}
        {inspect}
      </div>
    )
  }
  return (
    <button type="button" className={className} style={style} data-card={cardKey(card)} aria-label={label} aria-pressed={selected} {...hold.props}>
      {face}
      {inspect}
    </button>
  )
}

export function CardBack({ className = '', style }: { className?: string; style?: CSSProperties } = {}) {
  return <div className={`pcard back${className ? ` ${className}` : ''}`} style={style} aria-hidden="true" />
}

const CASCADE_NAME: Record<CascadeCard['kind'], string> = {
  number: '',
  halt: 'Halt',
  turn: 'Turn',
  draw2: '+2',
  prism: 'Prism',
  prism4: '+4',
}

export function CascadeFace({
  card,
  selected,
  dead,
  onClick,
}: {
  card: CascadeCard
  selected?: boolean
  dead?: boolean
  onClick?: () => void
}) {
  const hold = useHold(onClick)
  const tone = card.color ?? 'prism'
  const label = card.kind === 'number' ? String(card.n) : CASCADE_NAME[card.kind]
  const spoken = card.kind === 'number' ? `${card.n} ${tone}` : `${CASCADE_NAME[card.kind]} ${tone}`
  const mark = card.color === 'crimson' ? 'R' : card.color === 'amber' ? 'Y' : card.color === 'green' ? 'G' : card.color === 'cobalt' ? 'B' : 'W'
  const className = `ccard ${tone}${selected ? ' picked' : ''}${dead ? ' dead' : ''}`
  const face = (
    <>
      <small>{mark}</small>
      {label}
    </>
  )
  const inspect = (
    <Inspect open={hold.open} swallow={hold.swallow} close={hold.close}>
      <div className={`ccard big ${tone}`} aria-hidden="true">
        {face}
      </div>
    </Inspect>
  )
  if (!onClick) {
    return (
      <div className={className} role="img" aria-label={spoken} {...hold.props}>
        {face}
        {inspect}
      </div>
    )
  }
  return (
    <button type="button" className={className} aria-label={spoken} {...hold.props}>
      {face}
      {inspect}
    </button>
  )
}
