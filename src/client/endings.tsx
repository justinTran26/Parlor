import { useLayoutEffect, useRef } from 'react'
import { cue } from './feel'
import { paced, reduced } from './fx'

/**
 * How a game ends, on the felt: a little celebration when you win, a light shrug when you don't.
 * Each plays once, over the table and under the end panel, never blocking Play again, and is gone
 * in about two seconds. With reduced motion, none of it plays.
 */
export type EndingKind =
  | { kind: 'stamp'; title: string; crown?: boolean; tone?: 'gold' | 'silver' }
  | { kind: 'droop'; title: string; line?: string }
  | { kind: 'shower'; items?: string[]; colors?: string[] }
  | { kind: 'fountain' }
  | { kind: 'wave'; color: string }
  | { kind: 'flash'; color: string }
  | { kind: 'dim' }
  | { kind: 'thud' }
  | { kind: 'spotlight'; seat: string; title: string }
  | { kind: 'footprints' }
  | { kind: 'slip'; text: string }
  | { kind: 'gather' }

const SUITS = ['♠', '♥', '♦', '♣']
const SUIT_COLORS = ['var(--felt-text)', '#e8796f', '#e8796f', 'var(--felt-text)']
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

function el(parent: HTMLElement, className: string, html = '', style: Partial<CSSStyleDeclaration> = {}) {
  const node = document.createElement('div')
  node.className = className
  node.innerHTML = html
  Object.assign(node.style, style)
  parent.appendChild(node)
  return node
}

function shake(target: Element | null, delay = 280) {
  target?.animate(
    [{ transform: 'none' }, { transform: 'translate(-3px, 2px)' }, { transform: 'translate(3px, -1px)' }, { transform: 'none' }],
    { duration: 220, delay },
  )
}

/** Suits (or marks, or squares) falling across the table. */
function shower(layer: HTMLElement, items = SUITS, colors = SUIT_COLORS, count = 30) {
  const width = layer.clientWidth
  const height = layer.clientHeight
  for (let index = 0; index < count; index++) {
    const piece = el(layer, 'ending-piece', items[index % items.length], {
      left: `${Math.random() * (width - 20)}px`,
      fontSize: `${16 + Math.random() * 14}px`,
      color: colors[index % colors.length],
    })
    const spin = Math.random() * 540 - 270
    piece.animate(
      [
        { transform: 'translateY(-40px) rotate(0deg)', opacity: 0 },
        { opacity: 1, offset: 0.1 },
        { transform: `translateY(${height + 40}px) rotate(${spin}deg)`, opacity: 1 },
      ],
      { duration: 1300 + Math.random() * 900, delay: Math.random() * 600, easing: 'cubic-bezier(0.3, 0.6, 0.5, 1)', fill: 'both' },
    )
  }
}

/** The old Solitaire finish: cards leap off the table in arcs and bounce away. */
function fountain(layer: HTMLElement) {
  const ranks = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3']
  const width = layer.clientWidth
  const floor = layer.clientHeight - 60
  ranks.forEach((rank, index) => {
    const suit = SUITS[index % 4]
    const card = el(layer, `ending-card${index % 4 === 1 || index % 4 === 2 ? ' red' : ''}`, `${rank}${suit}`, {
      left: `${width / 2 - 16}px`,
      top: `${floor}px`,
    })
    // A hand-rolled bounce: up, over, and down onto the floor a few times, each lower.
    const frames: Keyframe[] = []
    const side = index % 2 ? 1 : -1
    let x = 0
    let y = 0
    let vx = side * (2 + Math.random() * 2.5)
    let vy = -9 - Math.random() * 5
    for (let step = 0; step < 70; step++) {
      vy += 0.55
      x += vx
      y += vy
      if (y > 0) {
        y = 0
        vy *= -0.62
      }
      frames.push({ transform: `translate(${x}px, ${y}px) rotate(${x * 0.6}deg)` })
    }
    card.animate(frames, { duration: paced(1800), delay: paced(index * 85), fill: 'both' })
  })
}

/** A seal on the felt. Titles are names and words from the table, so they go in as text, never HTML. */
function seal(layer: HTMLElement, className: string, title: string, icon = '', line = '') {
  const node = el(layer, `ending-seal ${className}`)
  for (const [tag, text] of [['i', icon], ['b', title], ['small', line]] as const) {
    if (!text) continue
    const part = document.createElement(tag)
    part.textContent = text
    node.appendChild(part)
  }
  return node
}

/** Every card on the board flips over in a wave from the top corner. */
function wave(felt: HTMLElement | null) {
  felt?.querySelectorAll<HTMLElement>('.tile').forEach((tile, index) => {
    const row = Math.floor(index / 5)
    const column = index % 5
    tile.animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(90deg)' }, { transform: 'rotateY(0)' }], {
      duration: 420,
      delay: (row + column) * 70,
      easing: EASE,
    })
  })
}

function flash(layer: HTMLElement, color: string, strength = 0.32, delay = 0) {
  el(layer, 'ending-wash', '', { background: color }).animate([{ opacity: 0 }, { opacity: strength }, { opacity: 0 }], {
    duration: 900,
    delay,
    fill: 'both',
  })
}

/** Little footprints tiptoeing across the table and off the edge. */
function footprints(layer: HTMLElement) {
  const width = layer.clientWidth
  const top = layer.clientHeight * 0.38
  for (let step = 0; step < 9; step++) {
    const print = el(layer, 'ending-step', '👣', {
      left: `${20 + (step * (width - 40)) / 8}px`,
      top: `${top - (step % 2) * 16 - step * 4}px`,
    })
    print.animate(
      [
        { opacity: 0, transform: 'rotate(80deg) scale(0.6)' },
        { opacity: 1, transform: 'rotate(80deg) scale(1)', offset: 0.3 },
        { opacity: 0, transform: 'rotate(80deg) scale(1)' },
      ],
      { duration: 1100, delay: step * 150, fill: 'both' },
    )
  }
}

/** Solitaire, out of moves: the cards on the table slide together into one deck, ready to deal again. */
function gather(felt: HTMLElement | null, layer: HTMLElement) {
  const box = layer.getBoundingClientRect()
  const cards = Array.from(felt?.querySelectorAll<HTMLElement>('[data-col] .pcard') ?? [])
  return cards.map((card, index) => {
    const at = card.getBoundingClientRect()
    const dx = box.left + box.width / 2 - (at.left + at.width / 2)
    const dy = box.top + box.height * 0.42 - (at.top + at.height / 2)
    return card.animate(
      [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) rotate(${(index % 5) - 2}deg)` }],
      { duration: 520, delay: index * 22, easing: EASE, fill: 'forwards' },
    )
  })
}

export function Ending({ ending }: { ending: EndingKind }) {
  const layer = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = layer.current
    if (!root || reduced()) return
    const felt = root.closest<HTMLElement>('.felt')
    const timers: number[] = []
    // Animations on the table's own cards, put back when the ending goes (a new deal, or a move).
    let held: Animation[] = []
    const later = (ms: number, run: () => void) => timers.push(window.setTimeout(run, ms))
    switch (ending.kind) {
      case 'stamp':
        seal(root, ending.tone === 'silver' ? 'silver' : 'gold', ending.title, ending.crown ? '♛' : '')
        later(260, () => cue('snap'))
        shake(felt)
        break
      case 'droop':
        seal(root, 'grey droop', ending.title, '', ending.line)
        break
      case 'shower':
        shower(root, ending.items, ending.colors)
        break
      case 'fountain':
        fountain(root)
        break
      case 'wave':
        wave(felt)
        later(750, () => {
          flash(root, ending.color)
          shower(root, ['■', '♥', '♦', '♠'], [ending.color, ending.color, '#f5efe4', ending.color], 24)
        })
        break
      case 'flash':
        flash(root, ending.color, 0.22, 200)
        break
      case 'dim':
        el(root, 'ending-wash', '', { background: '#000' }).animate([{ opacity: 0 }, { opacity: 0.18 }], { duration: 700, delay: 300, fill: 'both' })
        break
      case 'thud':
        shake(felt, 120)
        el(root, 'ending-wash', '', { background: '#000' }).animate([{ opacity: 0 }, { opacity: 0.22 }], { duration: 600, delay: 250, fill: 'both' })
        break
      case 'spotlight': {
        const seat = felt?.querySelector<HTMLElement>(`[data-seat="${CSS.escape(ending.seat)}"]`)
        const box = root.getBoundingClientRect()
        const spot = seat?.getBoundingClientRect()
        if (spot) {
          const x = spot.left + spot.width / 2 - box.left
          const y = spot.top + spot.height / 2 - box.top
          const shade = el(root, 'ending-wash', '', { background: `radial-gradient(circle at ${x}px ${y}px, transparent ${spot.width * 0.6}px, rgba(0, 0, 0, 0.62) ${spot.width * 0.95}px)` })
          shade.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 2600, fill: 'both' })
        }
        later(450, () => {
          seal(root, 'violet', ending.title, '🔍')
          cue('snap')
          shake(felt, 250)
        })
        break
      }
      case 'footprints':
        footprints(root)
        break
      case 'gather':
        held = gather(felt, root)
        break
      case 'slip': {
        const slip = el(root, 'ending-slip')
        slip.textContent = ending.text
        slip.animate(
          [{ transform: 'translateY(0)', opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: 'translateY(-90px)', opacity: 0 }],
          { duration: 1400, delay: 200, easing: EASE, fill: 'both' },
        )
        break
      }
    }
    // Everything has played out: clear the layer so nothing lingers over the table.
    later(paced(3200), () => {
      root.replaceChildren()
    })
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
      held.forEach((animation) => animation.cancel())
      root.replaceChildren()
    }
  }, [])
  return <div className="ending" ref={layer} aria-hidden="true" />
}
