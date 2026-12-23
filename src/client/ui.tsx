import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { reduced } from './fx'
import { setSound, useFeel } from './feel'

/** A modal with a focus trap light enough for two buttons. Escape or the backdrop closes it. */
const DialogDismiss = createContext<() => void>(() => undefined)

export function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  // It settles away before it goes, rather than vanishing.
  const close = () => {
    if (leaving) return
    setLeaving(true)
    window.setTimeout(onClose, reduced() ? 0 : 160)
  }
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    box.current?.querySelector<HTMLElement>('[data-autofocus], button')?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') closeRef.current()
      if (event.key !== 'Tab' || !box.current) return
      // Tab goes round the dialog, never out to the page behind it.
      const stops = [...box.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex="0"]')].filter((item) => item.offsetParent)
      const first = stops[0]
      const last = stops.at(-1)
      const at = document.activeElement
      const inside = box.current.contains(at)
      if (event.shiftKey ? at === first || !inside : at === last || !inside) {
        event.preventDefault()
        ;(event.shiftKey ? last : first)?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [])
  return (
    <div className={`scrim${leaving ? ' leaving' : ''}`} onClick={close}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={id} ref={box} onClick={(event) => event.stopPropagation()}>
        <h2 id={id}>{title}</h2>
        <DialogDismiss.Provider value={close}>{children}</DialogDismiss.Provider>
      </div>
    </div>
  )
}

/** A button that closes the dialog it is in, the same way Escape does. */
export function DialogClose({ className, children, ...rest }: { className: string; children: ReactNode; 'data-autofocus'?: boolean }) {
  const close = useContext(DialogDismiss)
  return (
    <button className={className} type="button" onClick={close} {...rest}>
      {children}
    </button>
  )
}

/** Four letter boxes for a room code. Types, pastes, and backspaces like one field. */
export function CodeInput({ value, onChange, onComplete, invalid }: { value: string; onChange: (code: string) => void; onComplete?: (code: string) => void; invalid?: boolean }) {
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const letters = Array.from({ length: 4 }, (_, index) => value[index] ?? '')

  function set(next: string, focus: number) {
    const clean = next.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)
    onChange(clean)
    boxes.current[Math.min(3, Math.max(0, focus))]?.focus()
    if (clean.length === 4 && clean !== value) onComplete?.(clean)
  }

  return (
    <div className={`code-boxes${invalid ? ' shake' : ''}`} role="group" aria-label="Room code">
      {letters.map((letter, index) => (
        <input
          key={index}
          ref={(node) => {
            boxes.current[index] = node
          }}
          className="code-box"
          value={letter}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-label={`Letter ${index + 1}`}
          data-autofocus={index === Math.min(value.length, 3) ? true : undefined}
          maxLength={4}
          // A tap selects the letter to type over it. A full invite code opening with the focus on
          // its last box just shows the caret, not a highlighted letter.
          onFocus={(event) => {
            const input = event.target
            if (input.dataset.autofocus && value.length === 4) input.setSelectionRange(1, 1)
            else input.select()
          }}
          onChange={(event) => {
            const typed = event.target.value.toUpperCase()
            if (typed.length > 1) {
              set(value.slice(0, index) + typed, index + typed.length)
              return
            }
            const chars = letters.slice()
            chars[index] = typed
            set(chars.join(''), typed ? index + 1 : index)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Backspace' && !letter && index > 0) {
              event.preventDefault()
              const chars = letters.slice()
              chars[index - 1] = ''
              set(chars.join(''), index - 1)
            }
            if (event.key === 'ArrowLeft') boxes.current[index - 1]?.focus()
            if (event.key === 'ArrowRight') boxes.current[index + 1]?.focus()
          }}
        />
      ))}
    </div>
  )
}

/** The always-visible master switch for sound, music, and haptics. */
export function SoundToggle() {
  const feel = useFeel()
  return (
    <button
      className="icon-btn"
      type="button"
      aria-pressed={feel.sound}
      aria-label={feel.sound ? 'Sound on. Turn off' : 'Sound off. Turn on'}
      title={feel.sound ? 'Sound on' : 'Sound off'}
      onClick={() => setSound(!feel.sound)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
        {feel.sound ? (
          <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        ) : (
          <path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        )}
      </svg>
    </button>
  )
}

export function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="icon-btn back" type="button" aria-label={label} title={label} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )
}

/** Animates its height when the content changes size, so inline forms open without a jump. */
export function Reveal({ open, children }: { open: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(open)
  useEffect(() => {
    if (open) setShown(true)
  }, [open])
  return (
    <div className={`reveal${open ? ' open' : ''}`} onTransitionEnd={() => !open && setShown(false)}>
      <div>{shown ? children : null}</div>
    </div>
  )
}
