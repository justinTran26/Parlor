import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

/**
 * Motion helpers. Game state always updates at once; these only animate what is already on
 * screen. Every animation is skipped under prefers-reduced-motion, and a tap on the felt
 * finishes any that are running (see `skipAll`).
 */
export const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

export function reduced() {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Slides an element from where something used to be to where it is now. */
/** A duration scaled by the animation speed in Settings: calm is slower, snappy quicker. */
export function paced(ms: number) {
  const speed = typeof document === 'undefined' ? undefined : document.documentElement.dataset.speed
  return Math.round(ms * (speed === 'calm' ? 1.4 : speed === 'snappy' ? 0.6 : 1))
}

export function flyFrom(el: Element, from: DOMRect, plainDuration = 360, plainDelay = 0) {
  const duration = paced(plainDuration)
  const delay = paced(plainDelay)
  // With reduced motion, the card fades in where it lands instead of travelling.
  if (reduced()) {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, delay, fill: 'backwards', id: 'fx' })
    return
  }
  const to = el.getBoundingClientRect()
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
  const scale = from.width > 0 && to.width > 0 ? from.width / to.width : 1
  el.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, zIndex: 5 },
      { transform: 'translate(0, 0) scale(1)', zIndex: 5 },
    ],
    { duration, delay, easing: EASE, fill: 'backwards', id: 'fx' },
  )
}

/**
 * Sends `count` throwaway tokens (chips, card backs) from one element to another, then removes
 * them. Used for chips into the pot and for cards dealt to other seats.
 */
/** Flights still waiting to set off, so skipping or leaving can call them off. */
const queued = new Set<() => void>()

export function flyToken(from: Element | null, to: Element | null, className: string, count = 1, options: { gap?: number; delay?: number; duration?: number } = {}): () => void {
  if (!from || !to || reduced()) return () => undefined
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const gap = paced(options.gap ?? 60)
  const delay = paced(options.delay ?? 0)
  const duration = paced(options.duration ?? 420)
  // Each token is put on the page only when it sets off, so none sits waiting on top of `from`.
  const launch = (index: number) => {
    const token = document.createElement('div')
    token.className = className
    document.body.appendChild(token)
    const size = token.getBoundingClientRect()
    token.style.left = `${a.left + a.width / 2 - size.width / 2}px`
    token.style.top = `${a.top + a.height / 2 - size.height / 2}px`
    const dx = b.left + b.width / 2 - (a.left + a.width / 2)
    const dy = b.top + b.height / 2 - (a.top + a.height / 2)
    const animation = token.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${index % 2 ? 8 : -8}deg) scale(0.6)`, opacity: 0.9 },
      ],
      { duration, easing: EASE, fill: 'forwards', id: 'fx' },
    )
    animation.onfinish = () => token.remove()
    animation.oncancel = () => token.remove()
  }
  const timers: number[] = []
  for (let index = 0; index < Math.min(6, count); index++) {
    const wait = delay + index * gap
    if (wait > 0) timers.push(window.setTimeout(() => launch(index), wait))
    else launch(index)
  }
  const cancel = () => {
    timers.forEach((timer) => window.clearTimeout(timer))
    queued.delete(cancel)
  }
  if (timers.length) queued.add(cancel)
  return cancel
}

const PAPER = ['#f1cf86', '#e6b54a', '#ef8f7e', '#7fd0b5', '#8fb8ee', '#fffdf9']

/**
 * Paper thrown in the air: strips burst out of `from`, tumble and fall. With no `from` it is thrown
 * in from both bottom corners, for winning a game. Never in the way of a tap, and gone by itself.
 */
export function confetti(from?: Element | null, count = 28) {
  if (reduced() || document.hidden) return
  const layer = document.createElement('div')
  layer.className = 'confetti'
  layer.setAttribute('aria-hidden', 'true')
  document.body.appendChild(layer)
  // On a wide screen the table is a column in the middle: the paper stays over it.
  const shell = document.querySelector('.shell')?.getBoundingClientRect() ?? document.body.getBoundingClientRect()
  Object.assign(layer.style, { left: `${shell.left}px`, top: `${shell.top}px`, width: `${shell.width}px`, height: `${shell.height}px` })
  const box = from?.getBoundingClientRect()
  let longest = 0
  for (let index = 0; index < count; index++) {
    const piece = document.createElement('i')
    const side = index % 2 ? 1 : -1
    const x = box ? box.left - shell.left + Math.random() * box.width : side < 0 ? 0 : shell.width
    const y = box ? box.top - shell.top + box.height * (0.2 + Math.random() * 0.5) : shell.height * 0.8
    const wide = 5 + Math.random() * 5
    Object.assign(piece.style, { left: `${x}px`, top: `${y}px`, width: `${wide}px`, height: `${wide * (1.4 + Math.random())}px`, background: PAPER[index % PAPER.length] })
    layer.appendChild(piece)
    // Up fast, then slowed by the air and pulled down.
    let vx = box ? ((x + shell.left - box.left) / box.width - 0.5) * 14 + (Math.random() - 0.5) * 5 : -side * (4 + Math.random() * shell.width * 0.03)
    let vy = box ? -6 - Math.random() * 9 : -shell.height * 0.028 - Math.random() * shell.height * 0.014
    const spin = (Math.random() - 0.5) * 40
    const flip = 12 + Math.random() * 26
    const frames: Keyframe[] = []
    let dx = 0
    let dy = 0
    const steps = box ? 44 : 84
    for (let step = 0; step <= steps; step++) {
      if (step % 4 === 0) frames.push({ transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${(spin * step * 0.5).toFixed(0)}deg) rotateX(${(flip * step).toFixed(0)}deg)`, opacity: step > steps * 0.75 ? 1 - (step - steps * 0.75) / (steps * 0.25) : 1 })
      vx *= 0.96
      vy = vy * 0.97 + 0.62
      dx += vx
      dy += vy
    }
    const duration = paced(steps * 22)
    const delay = box ? 0 : Math.random() * 380
    longest = Math.max(longest, duration + delay)
    piece.animate(frames, { duration, delay, fill: 'both' })
  }
  window.setTimeout(() => layer.remove(), longest + 100)
}

/** Points you won: they pop up where you earned them, then fly to your score. Lands after `POINTS_LAND`. */
export const POINTS_LAND = 1050
export function flyPoints(from: Element | null, to: Element | null, text: string) {
  if (!from || !to || reduced()) return undefined
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const note = document.createElement('div')
  note.className = 'points-fly'
  note.textContent = text
  note.setAttribute('aria-hidden', 'true')
  document.body.appendChild(note)
  const size = note.getBoundingClientRect()
  const x = a.left + a.width / 2 - size.width / 2
  const y = a.top - size.height * 0.7
  Object.assign(note.style, { left: `${x}px`, top: `${y}px` })
  const dx = b.left + b.width / 2 - (x + size.width / 2)
  const dy = b.top + b.height / 2 - (y + size.height / 2)
  const flight = note.animate(
    [
      { transform: 'translateY(14px) scale(0.4)', opacity: 0 },
      { transform: 'translateY(0) scale(1.18)', opacity: 1, offset: 0.18 },
      { transform: 'translateY(-4px) scale(1)', opacity: 1, offset: 0.3 },
      { transform: 'translateY(-8px) scale(1)', opacity: 1, offset: 0.58, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)' },
      { transform: `translate(${dx}px, ${dy}px) scale(0.45)`, opacity: 0.9 },
    ],
    { duration: paced(POINTS_LAND), fill: 'both' },
  )
  flight.onfinish = () => note.remove()
  flight.oncancel = () => note.remove()
  // On to the next question already: they don't fly over it.
  return () => flight.cancel()
}

/** A chip that slides between two elements, then disappears. */
export function flyChip(from: Element | null, to: Element | null, count = 1) {
  flyToken(from, to, 'chip-fly', count)
}

/** Counts a number up (or down) to its new value over a short moment. */
export function useCountUp(value: number, duration = 450, delay = 0) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const start = from.current
    if (start === value || reduced()) {
      from.current = value
      setShown(value)
      return
    }
    // A delay lets what feeds the number (chips sliding in) land first.
    const began = performance.now() + paced(delay)
    let frame = 0
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - began) / paced(duration)))
      const eased = 1 - (1 - t) ** 3
      setShown(Math.round(start + (value - start) * eased))
      if (t < 1) frame = requestAnimationFrame(step)
      else from.current = value
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      from.current = value
    }
  }, [value, duration, delay])
  return shown
}

/**
 * The Solitaire win: copies of each foundation's top card fall and bounce off the bottom of the
 * screen. Purely visual, skippable with a tap, and absent under reduced motion.
 */
export function winCascade(sources: Element[]) {
  if (reduced()) return
  const floor = window.innerHeight
  sources.forEach((source, column) => {
    for (let copy = 0; copy < 4; copy++) {
      const ghost = source.cloneNode(true) as HTMLElement
      const rect = source.getBoundingClientRect()
      ghost.classList.add('cascade-card')
      ghost.style.left = `${rect.left}px`
      ghost.style.top = `${rect.top}px`
      ghost.style.width = `${rect.width}px`
      ghost.style.height = `${rect.height}px`
      document.body.appendChild(ghost)
      const drift = (column % 2 ? 1 : -1) * (80 + copy * 50)
      const drop = floor - rect.bottom
      const animation = ghost.animate(
        [
          { transform: 'translate(0, 0)', offset: 0 },
          { transform: `translate(${drift * 0.45}px, ${drop}px)`, offset: 0.45, easing: 'ease-out' },
          { transform: `translate(${drift * 0.7}px, ${drop * 0.55}px)`, offset: 0.65, easing: 'ease-in' },
          { transform: `translate(${drift * 0.85}px, ${drop}px)`, offset: 0.82, easing: 'ease-out' },
          { transform: `translate(${drift}px, ${drop * 0.85}px)`, offset: 0.9, easing: 'ease-in' },
          { transform: `translate(${drift * 1.1}px, ${drop + 40}px)`, opacity: 0, offset: 1 },
        ],
        { duration: 1600, delay: column * 220 + copy * 110, fill: 'both', id: 'fx' },
      )
      animation.onfinish = () => ghost.remove()
      animation.oncancel = () => ghost.remove()
    }
  })
}

/** Finishes every running game animation inside `root`: a tap skips the show. */
export function skipAll(root: Element | null) {
  for (const cancel of [...queued]) cancel()
  if (!root) return
  for (const animation of root.getAnimations({ subtree: true })) {
    const name = (animation as CSSAnimation).animationName ?? ''
    // Looping effects, like the turn dot, have no end to skip to.
    if (animation.effect?.getComputedTiming().endTime === Infinity) continue
    // A clearing pile turns over at its own pace: a tap mustn't make it vanish.
    if (name === 'fx-flip-away' || name === 'fx-flip-fade') continue
    if (animation.id === 'fx' || name.startsWith('fx-')) animation.finish()
  }
  for (const chip of document.querySelectorAll('.chip-fly, .card-fly, .cascade-card')) {
    for (const animation of chip.getAnimations()) animation.finish()
  }
}

/** Remembers where each `[data-card]` inside `root` is, so a card can fly from there later. */
export function useCardRects(root: RefObject<HTMLElement | null>) {
  const rects = useRef(new Map<string, DOMRect>())
  return {
    remember() {
      rects.current.clear()
      root.current?.querySelectorAll<HTMLElement>('[data-card]').forEach((el) => {
        rects.current.set(el.dataset.card!, el.getBoundingClientRect())
      })
    },
    take(key: string) {
      const rect = rects.current.get(key)
      rects.current.delete(key)
      return rect
    },
  }
}

/**
 * How far apart cards sit so a row of `count` cards fits its box. Positive is a gap; negative
 * overlaps. Never overlaps past `minShow` pixels of each card.
 */
export function useFit(box: RefObject<HTMLElement | null>, count: number, card: number, gap = 8, minShow = 18) {
  const [space, setSpace] = useState(gap)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const width = el.clientWidth - 4
      if (count <= 1) return setSpace(gap)
      const fit = (width - card * count) / (count - 1)
      setSpace(Math.max(minShow - card, Math.min(gap, Math.floor(fit))))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [box, count, card, gap, minShow])
  return space
}

/**
 * Which of `keys` have just appeared: a new card on the board, a tile just turned. A key stays
 * "fresh" for `hold` ms, so its entrance animation runs to the end even if the screen re-renders
 * straight away (a pot counting up re-renders every frame). Nothing is fresh on first render.
 */
export function useFresh(keys: string[], hold = 900): (key: string) => boolean {
  const known = useRef<Set<string> | null>(null)
  const until = useRef(new Map<string, number>())
  const now = Date.now()
  if (known.current) for (const key of keys) if (!known.current.has(key)) until.current.set(key, now + hold)
  known.current = new Set(keys)
  for (const [key, time] of until.current) if (time <= now) until.current.delete(key)
  return (key) => until.current.has(key)
}

/**
 * Swallows the real tap a browser sends after a drag or slide ends, and only that one: it is
 * disarmed shortly after, because a long touch drag sends no tap at all, and it lets taps made in
 * code (card.click()) through.
 */
export function swallowNextTap() {
  const swallow = (event: MouseEvent) => {
    if (!event.isTrusted) return
    event.stopPropagation()
    event.preventDefault()
    window.removeEventListener('click', swallow, true)
  }
  window.addEventListener('click', swallow, true)
  window.setTimeout(() => window.removeEventListener('click', swallow, true), 350)
}

export function usePrevious<T>(value: T) {
  const ref = useRef<T>(value)
  const previous = ref.current
  useEffect(() => {
    ref.current = value
  })
  return previous
}

/**
 * A magnifier for a fanned hand. Slide a finger along the hand (or move the mouse over it) and
 * the cards nearest the finger grow and lift, so overlapped cards can be read. Lifting the
 * finger after a slide picks the card under it; a plain tap still works as a tap.
 */
export function useMagnify(box: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = box.current
    if (!el) return
    let touching = false
    let slid = false
    let startX = 0
    let startY = 0
    let lastX = 0

    // In a hand of two rows, the slide stays in the row it started on.
    let scope: Element = el
    const rowOf = (target: EventTarget | null) => (target instanceof Element ? target.closest('.hand-row') : null) ?? el
    const cards = () => Array.from(scope.querySelectorAll<HTMLElement>('.pcard'))

    /** Each card's visible strip: from its left edge to the next card's left edge. */
    function strips() {
      const list = cards().map((card) => ({ card, rect: card.getBoundingClientRect() }))
      return list.map((item, index) => {
        const right = list[index + 1]?.rect.left ?? item.rect.right
        return { card: item.card, left: item.rect.left, right, center: (item.rect.left + right) / 2 }
      })
    }

    /** Only the card under the finger grows; the rest of the hand stays put. */
    function apply(x: number) {
      if (reduced()) return
      const target = cardAt(x)
      for (const card of cards()) {
        const on = card === target
        card.style.setProperty('--mag', on ? '1.3' : '1')
        card.style.setProperty('--lift', on ? '-16px' : '0px')
        card.style.zIndex = on ? '20' : ''
        card.classList.toggle('magnified', on)
      }
    }

    function clear() {
      for (const card of cards()) {
        card.style.removeProperty('--mag')
        card.style.removeProperty('--lift')
        card.style.zIndex = ''
        card.classList.remove('magnified')
      }
    }

    /** The card whose strip holds x, for picking on release; past either end, the nearest card. */
    function cardAt(x: number) {
      const list = strips()
      const inside = list.find((strip) => x >= strip.left && x < strip.right)
      if (inside) return inside.card
      let best: { card: HTMLElement; distance: number } | null = null
      for (const { card, center } of list) {
        const distance = Math.abs(x - center)
        if (!best || distance < best.distance) best = { card, distance }
      }
      return best?.card ?? null
    }

    function onDown(event: PointerEvent) {
      if (event.pointerType === 'mouse') return
      touching = true
      slid = false
      scope = rowOf(event.target)
      startX = lastX = event.clientX
      startY = event.clientY
      // Nothing grows on touch: a tap just picks. The magnifier wakes once the finger slides.
    }
    function onMove(event: PointerEvent) {
      if (event.pointerType === 'mouse') {
        scope = rowOf(event.target)
        apply(event.clientX)
        return
      }
      if (!touching) return
      lastX = event.clientX
      // Moving up out of the hand is a drag to the pile, not a slide: let it go.
      const up = startY - event.clientY
      if (up > 14 && up > Math.abs(lastX - startX) * 1.2) {
        touching = false
        clear()
        return
      }
      if (Math.abs(lastX - startX) > 8) slid = true
      if (slid) apply(lastX)
    }
    function onUp(event: PointerEvent) {
      if (event.pointerType === 'mouse' || !touching) return
      touching = false
      clear()
      if (!slid) return
      // A slide ends by picking the card under the finger. Swallow the tap the browser sends
      // to the card where the slide began.
      swallowNextTap()
      const card = cardAt(lastX)
      if (card instanceof HTMLButtonElement) window.setTimeout(() => card.click(), 0)
    }
    function onLeave(event: PointerEvent) {
      if (event.pointerType === 'mouse') clear()
    }
    function onCancel() {
      touching = false
      clear()
    }

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('pointercancel', onCancel)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('pointercancel', onCancel)
    }
  }, [box])
}

/**
 * Folds a card away in place: it fades, and the space it took closes up smoothly, gap included,
 * so whatever sits below slides up instead of jumping. Then `done` takes it out for real.
 */
export function foldAway(el: Element | null, done: () => void) {
  if (!(el instanceof HTMLElement) || reduced()) {
    done()
    return
  }
  const style = getComputedStyle(el)
  const gap = parseFloat(getComputedStyle(el.parentElement ?? el).rowGap) || 0
  el.style.overflow = 'hidden'
  el.style.pointerEvents = 'none'
  const fold = el.animate(
    [
      { opacity: 1, height: `${el.offsetHeight}px`, marginBottom: style.marginBottom, transform: style.transform === 'none' ? 'none' : style.transform },
      { opacity: 0, height: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: `${-gap}px`, transform: 'scale(0.98)' },
    ],
    { duration: paced(280), easing: EASE, fill: 'forwards' },
  )
  fold.onfinish = done
  fold.oncancel = done
}
