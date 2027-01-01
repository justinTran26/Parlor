import { useEffect, useRef, useState } from 'react'
import type { GameAction } from '../shared/actions'
import { shuffle } from '../shared/cards'
import { IMPOSTER_ROUNDS } from '../shared/games/blank'
import { imposterCategory } from '../shared/games/imposter-words'
import { applyUltimate, createUltimate, viewUltimate, type UltimateState } from '../shared/games/ultimate'
import { Felt, GameOver, RevealCard, Ultimate } from './boards'
import { cue } from './feel'
import { paced } from './fx'
import { BackButton, Dialog, DialogClose, SoundToggle } from './ui'

/**
 * Imposter on one phone. It goes round the table so each player sees their card alone, then the
 * game is played out loud: words round the table, a vote by show of hands, and the reveal here.
 */

interface Round {
  word: string
  imposter: number
  /** Seat indices in speaking order, shuffled each deal. */
  order: number[]
}

type Step = { at: 'pass'; seat: number } | { at: 'look'; seat: number; seen: boolean } | { at: 'talk' } | { at: 'reveal' }

/** A new word, Imposter, and speaking order. No word comes round twice until the whole category has. */
function deal(players: number, category: string, used: string[] = []): Round {
  const all = imposterCategory(category).words
  const fresh = all.filter((word) => !used.includes(word))
  const words = fresh.length > 0 ? fresh : all.filter((word) => word !== used.at(-1))
  return {
    word: words[Math.floor(Math.random() * words.length)],
    imposter: Math.floor(Math.random() * players),
    order: shuffle([...Array(players).keys()], Math.random),
  }
}

/**
 * Each new screen ignores taps for a moment: a quick second tap on one screen's button would
 * otherwise land on the next screen's button in the same spot, and skip a handoff or a reveal.
 */
function useSettled(key: unknown, wait = 450) {
  const readyAt = useRef(0)
  useEffect(() => {
    readyAt.current = performance.now() + wait
  }, [key])
  return (run: () => void) => () => {
    if (performance.now() < readyAt.current) return
    run()
  }
}

/** Browser Back asks before throwing a game away, like the back button in the bar does. */
function useAskOnBack(ask: () => void, playing: boolean) {
  const latest = useRef(ask)
  latest.current = ask
  useEffect(() => {
    // One entry to step back into: Back lands here and asks instead of leaving. Leaving the game
    // replaces this entry with the lobby, so nothing is left behind in the history.
    if (!history.state?.onePhone) history.pushState({ onePhone: true }, '', location.href)
    const onPop = () => {
      history.pushState({ onePhone: true }, '', location.href)
      latest.current()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  // A reload warns only while a game is under way.
  useEffect(() => {
    if (!playing) return
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [playing])
}

/** A name left blank in setup ("Player 3") is a seat, not a person: it gets plainer copy. */
const PLACEHOLDER = /^Player \d+$/

/** The rules on the talk screen open by themselves only the first game of a visit. */
let rulesShown = false

export function PassPlay({ names, category, onExit }: { names: string[]; category: string; onExit: () => void }) {
  const [round, setRound] = useState(() => deal(names.length, category))
  const used = useRef<string[]>([])
  const [rulesOpen] = useState(() => !rulesShown)
  const [step, setStep] = useState<Step>({ at: 'pass', seat: 0 })
  const [stopping, setStopping] = useState(false)
  const settled = useSettled(`${round.word}:${step.at}:${'seat' in step ? step.seat : ''}`)
  useAskOnBack(() => (step.at === 'reveal' ? onExit() : setStopping(true)), step.at !== 'reveal')
  const topic = imposterCategory(category).name
  // Cards go round in this deal's speaking order, so the phone travels with the words.
  const order = round.order

  function again() {
    cue('shuffle')
    // Once every word has come up, the list starts over (in a new order, from deal's shuffle).
    const all = imposterCategory(category).words.length
    const spent = [...used.current, round.word]
    used.current = spent.length >= all ? [round.word] : spent
    const next = deal(names.length, category, used.current)
    setRound(next)
    setStep({ at: 'pass', seat: 0 })
  }

  useEffect(() => {
    if (step.at === 'talk') rulesShown = true
  }, [step.at])

  let body
  if (step.at === 'pass') {
    const name = names[order[step.seat]]
    body = (
      <div className="pass">
        {step.seat === 0 ? (
          <p className="role">{topic}, {names.length} players</p>
        ) : (
          <p className="pass-steps" role="img" aria-label={`${step.seat} of ${names.length} have seen their card`}>
            {order.map((seat, index) => <i key={seat} className={index < step.seat ? 'done' : index === step.seat ? 'now' : ''} />)}
          </p>
        )}
        <p className="pass-to">Pass the phone to</p>
        <h2 className="pass-name">{name}</h2>
        <p className="pass-line">Only {PLACEHOLDER.test(name) ? 'they' : name} should see the next screen.</p>
        <div className="dock">
          <button className="btn primary" type="button" autoFocus onClick={settled(() => { cue('open'); setStep({ at: 'look', seat: step.seat, seen: false }) })}>{PLACEHOLDER.test(name) ? 'That’s me' : `I’m ${name}`}</button>
        </div>
      </div>
    )
  } else if (step.at === 'look') {
    const seat = order[step.seat]
    const imposter = seat === round.imposter
    const last = step.seat === names.length - 1
    body = (
      <div className="pass">
        <p className="role">{names[seat]}, your card</p>
        <button
          className={`secret pass-card${step.seen ? ' up' : ''}${imposter ? ' imposter' : ''}`}
          type="button"
          aria-pressed={step.seen}
          aria-label={!step.seen ? 'Show your card' : imposter ? 'You are the Imposter' : `Your word: ${round.word}`}
          autoFocus
          onClick={settled(() => { if (!step.seen) { cue('flip'); setStep({ ...step, seen: true }) } })}
        >
          <span className="secret-back" aria-hidden="true">Tap to see your word</span>
          <span className="secret-face" aria-hidden="true">{imposter ? 'You are the Imposter' : round.word}</span>
        </button>
        <p className="pass-line">
          {!step.seen ? `Words from ${topic}.` : imposter ? `You don’t know the word. It’s from ${topic}. Listen, and blend in.` : `One of you doesn’t know it. Don’t say it out loud.`}
        </p>
        <div className="dock">
          <button className="btn primary" type="button" disabled={!step.seen} onClick={settled(() => { cue('tap'); setStep(last ? { at: 'talk' } : { at: 'pass', seat: step.seat + 1 }) })}>
            {last ? 'Hide it. That’s everyone' : `Hide it, pass to ${names[order[step.seat + 1]]}`}
          </button>
        </div>
      </div>
    )
  } else if (step.at === 'talk') {
    body = (
      <div className="pass talk">
        <p className="role">Out loud</p>
        <p className="pass-topic">{topic}</p>
        <h2 className="pass-first">{names[order[0]]} goes first</h2>
        <ol className="pass-order" aria-label="Speaking order">
          {order.map((seat, index) => <li key={seat}><span>{index + 1}</span>{names[seat]}</li>)}
        </ol>
        <details className="pass-rules" open={rulesOpen}>
          <summary>How it goes</summary>
          <ol className="pass-steps">
            <li>Go round the table. Each of you says one word linked to it, never the word itself.</li>
            <li>Then everyone points at who they think the Imposter is, all at once. Whoever gets the most votes is out. A tie means another round.</li>
            <li>Missed them? Another round of words. After {IMPOSTER_ROUNDS} rounds the Imposter wins. Caught them? They get one guess at the word, out loud, before you reveal.</li>
          </ol>
        </details>
        <div className="dock">
          <button className="btn primary" type="button" autoFocus onClick={settled(() => { cue('tap'); setStep({ at: 'reveal' }) })}>Reveal the Imposter</button>
        </div>
      </div>
    )
  } else {
    body = <Reveal topic={topic} name={names[round.imposter]} word={round.word} onAgain={settled(again)} onExit={onExit} />
  }

  return (
    <main className="shell blank solo" data-game="blank">
      <div className="table-col">
        <header className="bar">
          <BackButton label="Stop playing" onClick={() => (step.at === 'reveal' ? onExit() : setStopping(true))} />
          <div className="bar-title">
            <strong>Imposter</strong>
            <span>One phone</span>
          </div>
          <div className="bar-end">
            <SoundToggle />
          </div>
        </header>
        <Felt kind="blank" key={`${round.word}:${step.at}:${'seat' in step ? step.seat : ''}`}>{body}</Felt>
      </div>
      {stopping && (
        <Dialog title="Stop this game?" onClose={() => setStopping(false)}>
          <p>The word and the Imposter are thrown away. The names stay for next time.</p>
          <div className="dialog-actions">
            <DialogClose className="btn" data-autofocus>Keep playing</DialogClose>
            <button className="btn danger" type="button" onClick={onExit}>Stop</button>
          </div>
        </Dialog>
      )}
    </main>
  )
}

/** The end of a one-phone game: a beat of suspense, the card turns, then the word. */
function Reveal({ topic, name, word, onAgain, onExit }: { topic: string; name: string; word: string; onAgain: () => void; onExit: () => void }) {
  const [done, setDone] = useState(false)
  const landed = useRef(0)
  useEffect(() => () => window.clearTimeout(landed.current), [])
  return (
    <div className="pass reveal-step">
      <p className="role">{topic}</p>
      <p className="pass-to">{done ? 'The Imposter was' : 'And the Imposter is'}</p>
      <RevealCard
        label={done ? `The Imposter was ${name}` : 'The Imposter is'}
        delay={paced(1000)}
        onUp={() => {
          cue('flip')
          landed.current = window.setTimeout(() => {
            cue('snap')
            setDone(true)
          }, paced(400))
        }}
      >
        <small>The Imposter</small>
        <b>{name}</b>
      </RevealCard>
      {done && (
        <GameOver title={`The word was ${word.replace(/\b\w/g, (letter) => letter.toUpperCase())}`} tone="neutral" primary="Play again" onPrimary={onAgain} onLobby={onExit} />
      )}
    </div>
  )
}

const NOBODY = new Set<string>()

/**
 * Ultimate on one phone: nothing is hidden, so the two players just take turns on the same board.
 * The board always acts for whoever is up, and a misplaced mark can be taken back.
 */
export function UltimateHere({ names, onExit }: { names: string[]; onExit: () => void }) {
  const [state, setState] = useState<UltimateState>(() => createUltimate(names.slice(0, 2).map((name, index) => ({ id: `p${index + 1}`, name })), Math.random))
  const [history, setHistory] = useState<UltimateState[]>([])
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState('')
  const [said, setSaid] = useState('')
  const [notice, setNotice] = useState<{ text: string; at: number } | null>(null)
  const lastMove = useRef(0)
  const up = state.players[state.turn]?.id ?? ''
  const started = state.phase === 'play' && history.length > 0
  useAskOnBack(() => (started ? setStopping(true) : onExit()), started)

  // The cell you tapped stops being a button, and the undo button can go away: keep the keyboard
  // on the board instead of dropping it to the top of the page.
  useEffect(() => {
    if (document.activeElement && document.activeElement !== document.body) return
    document.querySelector<HTMLElement>('.felt.ultimate .cell.open')?.focus({ preventScroll: true })
  }, [state])

  function act(action: GameAction) {
    // Two players share the screen: a second tap that follows the first too fast is a slip, not the
    // other player's move.
    if (action.type === 'place') {
      if (performance.now() - lastMove.current < 300) return
      lastMove.current = performance.now()
    }
    setSaid('')
    setNotice(null)
    const step = applyUltimate(state, up || state.players[0].id, action, Math.random)
    if (!step.ok) {
      setError(step.error)
      cue('error')
      return
    }
    setError('')
    // A new game starts a fresh history; a move can be taken back until the game ends.
    setHistory(action.type === 'continue' ? [] : [...history, state])
    setState(step.state)
  }

  function undo() {
    const previous = history.at(-1)
    if (!previous) return
    cue('tap')
    setHistory(history.slice(0, -1))
    setState(previous)
    setError('')
    const line = `Move taken back. ${previous.players[previous.turn]?.name ?? 'X'} to play.`
    setSaid(line)
    setNotice({ text: line, at: Date.now() })
  }

  // The take-back shows for a moment, then gets out of the way.
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), paced(1600))
    return () => window.clearTimeout(timer)
  }, [notice])

  return (
    <main className="shell ultimate solo" data-game="ultimate">
      <div className="table-col">
        <header className="bar">
          <BackButton label="Stop playing" onClick={() => (started ? setStopping(true) : onExit())} />
          <div className="bar-title">
            <strong>Ultimate</strong>
            <span>One phone</span>
          </div>
          <div className="bar-end">
            {history.length > 0 && state.phase === 'play' && (
              <button className="icon-btn" type="button" aria-label="Take back the last move" onClick={undo}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></g></svg>
              </button>
            )}
            <SoundToggle />
          </div>
        </header>
        {error && <p className="toast" role="alert">{error}</p>}
        {notice && (
          <div className="toasts">
            <p className="toast notice" key={notice.at}>{notice.text}</p>
          </div>
        )}
        <Ultimate table={viewUltimate(state, up)} onAction={act} onLobby={onExit} away={NOBODY} youId="" here said={said} />
      </div>
      {stopping && (
        <Dialog title="Stop this game?" onClose={() => setStopping(false)}>
          <p>The board is cleared. The names stay for next time.</p>
          <div className="dialog-actions">
            <DialogClose className="btn" data-autofocus>Keep playing</DialogClose>
            <button className="btn danger" type="button" onClick={onExit}>Stop</button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
