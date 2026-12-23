import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { GameAction, GameId } from '../shared/actions'
import { gameById, listedGames } from '../shared/games/catalog'
import { IMPOSTER_CATEGORIES } from '../shared/games/imposter-words'
import { teamName } from '../shared/games/signal'
import type { ClientMessage, RoomView, ServerMessage } from '../shared/protocol'
import { Board } from './boards'
import { GameMark, ParlorMark } from './marks'

const TOKEN = 'parlor-token'
const NAME = 'parlor-name'

export function App() {
  const socket = useRef<WebSocket | null>(null)
  const atTable = useRef(false)
  const pending = useRef<ClientMessage[]>([])
  const flushOnView = useRef(false)
  const retry = useRef(0)
  const dealingLock = useRef(false)
  const [view, setView] = useState<RoomView | null>(null)
  const [name, setName] = useState(() => localStorage.getItem(NAME)?.trim() ?? '')
  const [nameDraft, setNameDraft] = useState('')
  const [editingName, setEditingName] = useState(false)
  const [dealing, setDealing] = useState(false)
  const [code, setCode] = useState(() => location.hash.replace('#', '').toUpperCase())
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [talking, setTalking] = useState(false)
  const [seen, setSeen] = useState(0)
  const [copied, setCopied] = useState(false)
  const [setup, setSetup] = useState<GameId | null>(null)
  const [seats, setSeats] = useState(2)
  const [bots, setBots] = useState(true)
  const [joining, setJoining] = useState(() => location.hash.replace('#', '').length === 4)
  const [category, setCategory] = useState(IMPOSTER_CATEGORIES[0].id)

  function dropTable(message: string) {
    atTable.current = false
    pending.current = []
    flushOnView.current = false
    retry.current = 0
    localStorage.removeItem(TOKEN)
    setView(null)
    setSetup(null)
    setTalking(false)
    dealingLock.current = false
    setDealing(false)
    setError(message)
  }

  function send(message: ClientMessage) {
    const ws = socket.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message))
      return
    }
    pending.current.push(message)
    const token = localStorage.getItem(TOKEN)
    if (ws && ws.readyState === WebSocket.CONNECTING) return
    if (!token) {
      dropTable('The connection dropped. Deal again.')
      return
    }
    setError('Reconnecting…')
    connect({ type: 'resume', token }, true)
  }

  function connect(first: ClientMessage, keepPending = false) {
    if (!keepPending) pending.current = []
    const previous = socket.current
    socket.current = null
    previous?.close()
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${protocol}://${location.host}/api/ws`)
    socket.current = ws
    let opened = false
    const background = first.type === 'resume' && !keepPending
    ws.onopen = () => {
      opened = true
      flushOnView.current = keepPending && pending.current.length > 0
      ws.send(JSON.stringify(first))
    }
    ws.onmessage = (event) => {
      if (socket.current !== ws) return
      const message = JSON.parse(String(event.data)) as ServerMessage
      if (message.type === 'hello') localStorage.setItem(TOKEN, message.token)
      if (message.type === 'view') {
        atTable.current = true
        retry.current = 0
        setView(message.view)
        dealingLock.current = false
        setDealing(false)
        setError('')
        history.replaceState(null, '', `#${message.view.code}`)
        if (flushOnView.current) {
          flushOnView.current = false
          const queued = pending.current.splice(0)
          for (const next of queued) ws.send(JSON.stringify(next))
        }
      }
      if (message.type === 'error') {
        pending.current = []
        const lost = message.message.includes('gone') || message.message.includes('Join a room first')
        if (lost && (atTable.current || !background)) dropTable(message.message)
        else if (lost) localStorage.removeItem(TOKEN)
        else if (!background) {
          dealingLock.current = false
          setDealing(false)
          setError(message.message)
        }
      }
      if (message.type === 'left') {
        atTable.current = false
        pending.current = []
        flushOnView.current = false
        localStorage.removeItem(TOKEN)
        history.replaceState(null, '', location.pathname)
        setView(null)
        setSetup(null)
        setTalking(false)
        setCode('')
      }
    }
    ws.onclose = () => {
      if (socket.current !== ws) return
      socket.current = null
      if (!atTable.current) {
        if (background) {
          localStorage.removeItem(TOKEN)
          return
        }
        if (!opened && retry.current < 1) {
          retry.current += 1
          window.setTimeout(() => {
            if (socket.current) return
            connect(first, keepPending)
          }, 400)
          return
        }
        dealingLock.current = false
        setDealing(false)
        setError('Could not reach the table.')
        return
      }
      const token = localStorage.getItem(TOKEN)
      if (!token) {
        dropTable('The connection dropped.')
        return
      }
      retry.current += 1
      if (retry.current > 4) {
        dropTable('The connection dropped. Deal again.')
        return
      }
      setError('Reconnecting…')
      window.setTimeout(() => {
        if (socket.current || !atTable.current) return
        connect({ type: 'resume', token }, true)
      }, 400 * retry.current)
    }
  }

  useEffect(() => {
    const token = localStorage.getItem(TOKEN)
    if (token) connect({ type: 'resume', token })
    return () => {
      const ws = socket.current
      socket.current = null
      ws?.close()
    }
  }, [])

  function commitName(event: FormEvent) {
    event.preventDefault()
    const next = nameDraft.trim()
    if (!next) {
      setError('The table needs a name.')
      return
    }
    localStorage.setItem(NAME, next)
    setName(next)
    setEditingName(false)
    setError('')
  }

  function choose(game: GameId) {
    const picked = gameById(game)
    setSetup(game)
    setSeats(picked.min)
    setBots(true)
    setCategory(IMPOSTER_CATEGORIES[0].id)
    setError('')
  }

  function deal() {
    if (!setup || dealingLock.current) return
    if (!name.trim()) {
      setError('The table needs a name.')
      return
    }
    retry.current = 0
    dealingLock.current = true
    setDealing(true)
    setError('')
    const game = gameById(setup)
    connect({
      type: 'create',
      name: name.trim(),
      game: setup,
      seats,
      bots: game.max === 1 ? true : bots,
      category: setup === 'blank' ? category : undefined,
    })
  }

  function join(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('The table needs a name.')
      return
    }
    connect({ type: 'join', name: name.trim(), code })
  }

  function home() {
    if (view?.status === 'playing' && !window.confirm('Leave this table and go home?')) return
    atTable.current = false
    pending.current = []
    flushOnView.current = false
    const ws = socket.current
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'leave' }))
    localStorage.removeItem(TOKEN)
    history.replaceState(null, '', location.pathname)
    setCode('')
    setTalking(false)
    dealingLock.current = false
    setDealing(false)
    setSetup(null)
    setView(null)
  }

  async function share(room: string) {
    const link = `${location.origin}/#${room}`
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setError(link)
    }
  }

  const unread = view ? Math.max(0, view.chat.length - seen) : 0

  function openChat() {
    setSeen(view?.chat.length ?? 0)
    setTalking(true)
  }

  if (!view && !name.trim()) {
    return (
      <main className="shell home welcome">
        <header className="home-top">
          <div className="home-copy">
            <p className="eyebrow">Evening room</p>
            <h1 className="wordmark">Parlor</h1>
          </div>
          <ParlorMark />
        </header>
        <form className="welcome-form" onSubmit={commitName}>
          <p className="lede">What should the table call you?</p>
          <label className="line">
            <span>Name</span>
            <input className="field" value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} placeholder="How the table knows you" aria-label="Your name" autoFocus />
          </label>
          {error && <p className="toast">{error}</p>}
          <button className="btn solid" type="submit">Continue</button>
        </form>
      </main>
    )
  }

  if (!view && setup) {
    const game = gameById(setup)
    return (
      <main className={`shell ${game.id}`}>
        <header className="bar">
          <button className="text" type="button" onClick={() => { setSetup(null); setError('') }}>Home</button>
          <div className="bar-title">
            <strong>{game.name}</strong>
            <span>{game.players}</span>
          </div>
          <span />
        </header>
        <section className="setup">
          {game.max > 1 && (
            <>
              <div className="stepper">
                <span>Seats</span>
                <div>
                  <button className="btn" type="button" aria-label="Fewer seats" disabled={seats <= game.min} onClick={() => setSeats((count) => count - 1)}>−</button>
                  <strong>{seats}</strong>
                  <button className="btn" type="button" aria-label="More seats" disabled={seats >= game.max} onClick={() => setSeats((count) => count + 1)}>+</button>
                </div>
              </div>
              <div className="company">
                <button className={`btn${bots ? ' solid' : ''}`} type="button" onClick={() => setBots(true)}>Bots</button>
                <button className={`btn${!bots ? ' solid' : ''}`} type="button" onClick={() => setBots(false)}>Friends</button>
              </div>
            </>
          )}
          {game.id === 'blank' && (
            <div className="categories">
              <span>Category</span>
              {IMPOSTER_CATEGORIES.map((item) => (
                <button
                  key={item.id}
                  className={`btn${category === item.id ? ' solid' : ''}`}
                  type="button"
                  aria-pressed={category === item.id}
                  onClick={() => setCategory(item.id)}
                >
                  {item.name}
                </button>
              ))}
            </div>
          )}
          <p className="hint">{game.max === 1 ? 'A game for one.' : bots ? 'The open seats play themselves.' : 'Pass an invite once the table is set.'}</p>
          <details className="how">
            <summary>How to play</summary>
            <ul>
              {game.rules.map((rule) => <li key={rule}>{rule}</li>)}
            </ul>
          </details>
          {error && <p className="toast">{error}</p>}
          <div className="dock">
            <button className="btn solid" type="button" disabled={dealing} onClick={deal}>{dealing ? 'Dealing…' : game.max === 1 || bots ? 'Deal' : 'Open the table'}</button>
          </div>
        </section>
      </main>
    )
  }

  if (!view) {
    return (
      <main className="shell home">
        <header className="home-top">
          <div className="home-copy">
            <p className="eyebrow">Evening room</p>
            <h1 className="wordmark">Parlor</h1>
          </div>
          <ParlorMark />
          <p className="lede">Choose a table.</p>
        </header>
        <div className="games">
          {listedGames().map((game) => (
            <button key={game.id} className={`game ${game.id}`} type="button" onClick={() => choose(game.id)}>
              <GameMark id={game.id} />
              <span>
                <strong>{game.name}</strong>
                <em>{game.blurb}</em>
              </span>
              <small>{game.players}</small>
            </button>
          ))}
        </div>
        <footer className="home-foot">
          {editingName ? (
            <form className="join" onSubmit={commitName}>
              <label className="line">
                <span>Name</span>
                <input className="field" value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} placeholder="How the table knows you" aria-label="Your name" autoFocus />
              </label>
              <button className="btn solid" type="submit">Save</button>
            </form>
          ) : (
            <p className="name-line">
              <span>{name}</span>
              <button className="text" type="button" onClick={() => { setNameDraft(name); setEditingName(true); setError('') }}>Edit name</button>
            </p>
          )}
          {joining ? (
            <form className="join" onSubmit={join}>
              <label className="line">
                <span>Code</span>
                <input className="field code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="Four letters" aria-label="Room code" maxLength={4} />
              </label>
              <button className="btn solid" type="submit">Sit</button>
            </form>
          ) : (
            <button className="text join-link" type="button" onClick={() => setJoining(true)}>Join with a code</button>
          )}
          {error && <p className="toast">{error}</p>}
        </footer>
      </main>
    )
  }

  const move = moveLine(view)

  return (
    <main className={`shell ${view.game}`} data-game={view.game}>
      <div className="table-col">
      <header className="bar">
        <button className="text" type="button" onClick={home}>Home</button>
        <div className="bar-title">
          <strong>{view.gameName}</strong>
          {move.text && <span className={move.yours ? 'yours' : ''}>{move.text}</span>}
        </div>
        <button className="text chat-toggle" type="button" onClick={openChat}>
          Table{unread > 0 ? <i className="unread">{unread}</i> : null}
        </button>
      </header>
      {error && <p className="toast">{error}</p>}
      {view.status === 'lobby' ? (
        <section className="lobby">
          <div className="invite-row">
            <button className="btn" type="button" onClick={() => share(view.code)}>{copied ? 'Copied' : 'Invite'}</button>
            <strong className="code-quiet">{view.code}</strong>
          </div>
          <div className="people">
            {view.players.map((player) => (
              <div key={player.id} className={`person${player.connected ? '' : ' off'}${player.id === view.youId ? ' you' : ''}`}>
                <b>{player.name}{player.id === view.youId ? ' · you' : ''}{player.bot ? ' · bot' : ''}</b>
                {view.teams && <small className={player.team === 'a' ? 'red' : 'blue'}>{player.team === 'a' ? 'Red' : 'Blue'}{player.lead ? ' · lead' : ''}</small>}
              </div>
            ))}
            {Array.from({ length: Math.max(0, view.wanted - view.players.length) }, (_, index) => (
              <div key={`open-${index}`} className="person open"><b>Open</b></div>
            ))}
          </div>
          {view.teams && <Teams view={view} send={send} />}
          <details className="how">
            <summary>How to play</summary>
            <ul>
              {view.rules.map((rule) => <li key={rule}>{rule}</li>)}
            </ul>
          </details>
          <p className="hint">{view.startHint}</p>
          <div className="dock">
            <button className="btn" type="button" disabled={view.players.length >= view.wanted} onClick={() => send({ type: 'bot' })}>Add a bot</button>
            <button
              className="btn solid"
              type="button"
              onClick={() => {
                if (!view.canStart) {
                  setError(view.startHint)
                  return
                }
                send({ type: 'start' })
              }}
            >
              Deal
            </button>
          </div>
        </section>
      ) : (
        <section className="play">
          {view.table && <Board table={view.table} onAction={(action: GameAction) => send({ type: 'action', action })} />}
        </section>
      )}
      </div>
      <aside className="side-chat" aria-label="Table">
        <ChatPanel view={view} draft={draft} setDraft={setDraft} send={send} />
      </aside>
      {talking && (
        <div className="sheet" onClick={() => setTalking(false)}>
          <ChatPanel view={view} draft={draft} setDraft={setDraft} send={send} onClose={() => setTalking(false)} />
        </div>
      )}
    </main>
  )
}

function ChatPanel({
  view,
  draft,
  setDraft,
  send,
  onClose,
}: {
  view: RoomView
  draft: string
  setDraft: (value: string) => void
  send: (message: ClientMessage) => void
  onClose?: () => void
}) {
  return (
    <div className="chat" onClick={(event) => event.stopPropagation()}>
      <div className="chat-top">
        <strong>Table</strong>
        {onClose && <button className="text" type="button" onClick={onClose}>Close</button>}
      </div>
      <div className="chat-log">
        {view.chat.length === 0 && <p className="system">The table is quiet.</p>}
        {view.chat.map((line) => (
          <p key={line.id} className={line.system ? 'system' : ''}>
            {line.system ? line.text : `${line.name}: ${line.text}`}
          </p>
        ))}
      </div>
      {view.chatOpen ? (
        <form
          className="chat-form"
          onSubmit={(event) => {
            event.preventDefault()
            send({ type: 'chat', text: draft })
            setDraft('')
          }}
        >
          <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Say something" aria-label="Chat" />
          <button className="btn solid" type="submit">Send</button>
        </form>
      ) : (
        <p className="hint">The lead stays quiet. One word was the code.</p>
      )}
    </div>
  )
}

function moveLine(view: RoomView): { text: string; yours: boolean } {
  if (view.status !== 'playing') return { text: `${view.wanted} seats`, yours: false }
  const table = view.table as Record<string, unknown> | null
  if (table?.kind === 'solitaire') {
    return table.phase === 'over' ? { text: 'The deck is up', yours: false } : { text: 'Your move', yours: true }
  }
  if (table?.kind === 'signal') {
    const yours = Boolean(table.canClue || table.canGuess || table.canEnd)
    const team = teamName(table.turn === 'a' ? 'a' : 'b')
    return yours ? { text: 'Your move', yours: true } : { text: `${team}'s move`, yours: false }
  }
  if (table?.kind === 'blank') {
    if (table.phase === 'vote') return table.canVote ? { text: 'Your vote', yours: true } : { text: 'Waiting on votes', yours: false }
    if (table.phase === 'guess') return table.canGuess ? { text: 'Your guess', yours: true } : { text: 'The Imposter guesses', yours: false }
    if (table.phase === 'over') return { text: 'Round over', yours: false }
  }
  if (table?.kind === 'president' && table.between) return { text: 'Round over', yours: false }
  if (table?.kind === 'poker' && (table.phase === 'complete' || table.phase === 'match-over')) return { text: 'Hand over', yours: false }
  const lists = [table?.seats, table?.players].filter(Array.isArray) as Record<string, unknown>[][]
  for (const list of lists) {
    const actor = list.find((item) => item.turn === true || item.toAct === true)
    if (!actor || typeof actor.name !== 'string') continue
    const yours = actor.id === view.youId || actor.you === true || actor.self === true
    return yours ? { text: 'Your move', yours: true } : { text: `${actor.name}'s move`, yours: false }
  }
  return { text: '', yours: false }
}

function Teams({ view, send }: { view: RoomView; send: (message: ClientMessage) => void }) {
  const you = view.players.find((player) => player.id === view.youId)
  if (!you) return null
  return (
    <div className="teams">
      <button className={`btn red${you.team === 'a' ? ' solid' : ''}`} type="button" onClick={() => send({ type: 'team', team: 'a' })}>Red</button>
      <button className={`btn blue${you.team === 'b' ? ' solid' : ''}`} type="button" onClick={() => send({ type: 'team', team: 'b' })}>Blue</button>
      <button className="btn" type="button" onClick={() => send({ type: 'lead' })}>{you.lead ? 'You are the lead' : 'Be the lead'}</button>
    </div>
  )
}
