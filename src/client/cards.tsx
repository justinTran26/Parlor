import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { CascadeCard } from '../shared/games/cascade'
import { isRed, rankLabel, type Card, type Suit } from '../shared/cards'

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
}: {
  card: Card
  selected?: boolean
  dead?: boolean
  onClick?: () => void
}) {
  const hold = useHold(onClick)
  const label = `${rankLabel(card.rank)} of ${card.suit}`
  const className = `pcard${isRed(card) ? ' red' : ''}${selected ? ' picked' : ''}${dead ? ' dead' : ''}`
  const face = (
    <>
      <span>{rankLabel(card.rank)}</span>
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
      <div className={className} role="img" aria-label={label} {...hold.props}>
        {face}
        {inspect}
      </div>
    )
  }
  return (
    <button type="button" className={className} aria-label={label} {...hold.props}>
      {face}
      {inspect}
    </button>
  )
}

export function CardBack() {
  return <div className="pcard back" aria-hidden="true" />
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
