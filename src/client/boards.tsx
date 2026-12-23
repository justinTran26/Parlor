import { useEffect, useState } from 'react'
import type { CascadeColor, GameAction } from '../shared/actions'
import type { Card, Suit } from '../shared/cards'
import { cardKey, SUITS } from '../shared/cards'
import { cascadePlayable, type CascadeCard, type CascadeView } from '../shared/games/cascade'
import type { CouncilView } from '../shared/games/council'
import type { PokerView } from '../shared/games/poker'
import type { PresidentView } from '../shared/games/president'
import type { RummyView } from '../shared/games/rummy'
import { teamName, type SignalView } from '../shared/games/signal'
import type { BlankView } from '../shared/games/blank'
import type { UltimateView } from '../shared/games/ultimate'
import type { SolitaireView } from '../shared/games/solitaire'
import { CardBack, CascadeFace, PlayingCard } from './cards'

export function Board({
  table,
  onAction,
}: {
  table: { kind: string }
  onAction: (action: GameAction) => void
}) {
  if (table.kind === 'council') return <Council table={table as unknown as CouncilView} onAction={onAction} />
  if (table.kind === 'president') return <President table={table as unknown as PresidentView} onAction={onAction} />
  if (table.kind === 'signal') return <Signal table={table as unknown as SignalView} onAction={onAction} />
  if (table.kind === 'cascade') return <Cascade table={table as unknown as CascadeView} onAction={onAction} />
  if (table.kind === 'rummy') return <Rummy table={table as unknown as RummyView} onAction={onAction} />
  if (table.kind === 'poker') return <Poker table={table as unknown as PokerView} onAction={onAction} />
  if (table.kind === 'blank') return <Blank table={table as unknown as BlankView} onAction={onAction} />
  if (table.kind === 'ultimate') return <Ultimate table={table as unknown as UltimateView} onAction={onAction} />
  if (table.kind === 'solitaire') return <Solitaire table={table as unknown as SolitaireView} onAction={onAction} />
  return null
}

function Council({ table, onAction }: { table: CouncilView; onAction: (action: GameAction) => void }) {
  const powerName: Record<string, string> = { none: '·', read: 'Read', peek: 'Peek', session: 'Call', dismiss: 'Dismiss' }
  const role = table.you.role === 'patron' ? 'the Patron' : table.you.role === 'insider' ? 'an Insider' : 'a Citizen'
  return (
    <section className="felt council">
      <div className="role">You are {role}{!table.you.alive ? ' · dismissed' : ''}</div>
      {table.allies.length > 0 && <p>You know {table.allies.map((ally) => `${ally.name} (${ally.role})`).join(', ')}.</p>}
      <div className="tracks">
        <div className="track" aria-label="Charters">
          {Array.from({ length: 5 }, (_, index) => (
            <span key={index} className={`pip charter${index < table.charters ? ' on' : ''}`}>{index === 4 ? 'Win' : index === 0 ? 'Charter' : ''}</span>
          ))}
        </div>
        <div className="track" aria-label="Warrants">
          {table.powers.map((power, index) => (
            <span key={index} className={`pip warrant${index < table.warrants ? ' on' : ''}`}>
              {index === 5 ? 'Win' : powerName[power] ?? '·'}
            </span>
          ))}
        </div>
      </div>
      <h2 className="banner">{table.banner}</h2>
      <p className="log">Failed votes {table.fails}/3{table.vetoUnlocked ? ' · set-aside is open' : ''}</p>
      {table.you.notes.length > 0 && <div className="notes">{table.you.notes.map((note) => <p key={note}>{note}</p>)}</div>}
      <div className="seats">
        {table.players.map((player) => {
          const actionable =
            player.alive &&
            ((table.canNominate && player.eligible) || (table.canPick && (table.phase === 'session' || !player.self)))
          const body = (
            <>
              <b>{player.name}</b>
              <small>
                {!player.alive && 'Out'}
                {player.speaker && ' Speaker'}
                {player.clerk && ' Clerk'}
                {player.voted && ' Voted'}
              </small>
            </>
          )
          if (!actionable) return <div key={player.id} className={`seat${player.speaker ? ' on' : ''}`}>{body}</div>
          return (
            <button
              key={player.id}
              className={`seat${player.speaker ? ' on' : ''}`}
              type="button"
              onClick={() => onAction(table.canNominate ? { type: 'nominate', target: player.id } : { type: 'pick', target: player.id })}
            >
              {body}
            </button>
          )
        })}
      </div>
      {table.held && (
        <div className="hand">
          {table.held.map((policy, index) => (
            <button
              key={`${policy}-${index}`}
              className={`policy ${policy}`}
              type="button"
              disabled={!table.canPolicy}
              onClick={() => onAction({ type: 'policy', index })}
            >
              {policy === 'charter' ? 'Charter' : 'Warrant'}
              <small>{table.phase === 'speaker' ? 'Set aside' : 'Enact'}</small>
            </button>
          ))}
        </div>
      )}
      {table.reason && <p>{table.reason}</p>}
      <div className="dock">
        {table.phase === 'over' && <button className="btn solid" type="button" onClick={() => onAction({ type: 'continue' })}>Play again</button>}
        {table.canVote && <button className="btn solid" type="button" onClick={() => onAction({ type: 'ballot', vote: 'aye' })}>Aye</button>}
        {table.canVote && <button className="btn" type="button" onClick={() => onAction({ type: 'ballot', vote: 'nay' })}>Nay</button>}
        {table.canVeto && <button className="btn" type="button" onClick={() => onAction({ type: 'veto' })}>Set aside</button>}
        {table.canConsent && <button className="btn solid" type="button" onClick={() => onAction({ type: 'consent', agree: true })}>Agree</button>}
        {table.canConsent && <button className="btn" type="button" onClick={() => onAction({ type: 'consent', agree: false })}>Refuse</button>}
      </div>
    </section>
  )
}

function President({ table, onAction }: { table: PresidentView; onAction: (action: GameAction) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  useEffect(() => {
    setPicked([])
  }, [table.round, table.banner, table.giving])
  const toggle = (card: Card) => {
    const key = cardKey(card)
    setPicked((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]))
  }
  const trickCount = table.trick?.cards.length ?? null
  const chosen = table.yourHand.filter((card) => picked.includes(cardKey(card)))
  const hasClub = chosen.some((card) => card.rank === 3 && card.suit === 'clubs')
  const ready = table.giving
    ? picked.length === table.giveCount
    : table.needClub && !table.trick
      ? hasClub && picked.length > 0 && picked.length <= 4
      : trickCount
        ? picked.length === trickCount
        : picked.length > 0 && picked.length <= 4
  const legal = (card: Card) => {
    if (!table.canPlay) return false
    if (table.giving) return true
    if (picked.includes(cardKey(card))) return true
    const rank = chosen[0]?.rank
    if (rank && card.rank !== rank) return false
    if (chosen.length >= 4) return false
    if (!table.trick) return !table.needClub || card.rank === 3
    if (chosen.length >= table.trick.cards.length) return false
    const top = table.trick.cards[0]
    const topValue = top.rank === 2 ? 15 : top.rank
    const value = card.rank === 2 ? 15 : card.rank
    if (value <= topValue) return false
    return table.yourHand.filter((item) => item.rank === card.rank).length >= table.trick.cards.length
  }
  const rankWord = (rank: number) => ({ 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' }[rank] ?? String(rank))
  return (
    <section className="felt president">
      <h2 className="banner">{table.banner}</h2>
      {table.needClub && !table.trick && <p className="rule">The first lead includes the 3 of clubs.</p>}
      {table.trick && table.canPlay && (
        <p className="rule">Match {table.trick.cards.length}, higher than {rankWord(table.trick.cards[0].rank)}.</p>
      )}
      {table.note && <p>{table.note}</p>}
      <div className="seats">
        {table.seats.map((seat) => (
          <div key={seat.id} className={`seat${seat.turn ? ' on' : ''}`}>
            <b>{seat.title ? `${seat.name} · ${seat.title}` : seat.name}</b>
            <small>{seat.out ? 'Out' : seat.cards}{seat.passed ? ' · pass' : ''}</small>
          </div>
        ))}
      </div>
      {table.between && (
        <div className="places">
          {table.places.map((place) => (
            <div key={place.name} className="seat">
              <b>{place.title || place.name}</b>
              {place.title ? <small>{place.name}</small> : null}
            </div>
          ))}
        </div>
      )}
      {table.giving && <p>Choose {table.giveCount} to give {table.giveTo}.</p>}
      <div className="board-row">
        {table.trick?.cards.map((card) => <PlayingCard key={cardKey(card)} card={card} />)}
      </div>
      <div className="hand">
        {table.yourHand.map((card) => (
          <PlayingCard key={cardKey(card)} card={card} dead={!legal(card)} selected={picked.includes(cardKey(card))} onClick={legal(card) ? () => toggle(card) : undefined} />
        ))}
      </div>
      <p className="log">{table.log.at(-1)}</p>
      <div className="dock">
        {table.between && <button className="btn solid" type="button" onClick={() => onAction({ type: 'continue' })}>Play again</button>}
        {table.canPlay && (
          <button className="btn solid" type="button" disabled={!ready} onClick={() => { onAction({ type: 'play', cards: picked }); setPicked([]) }}>
            {table.giving ? 'Give' : trickCount ? `Play ${trickCount}` : picked.length > 1 ? `Play ${picked.length}` : 'Play'}
          </button>
        )}
        {table.canPass && <button className="btn" type="button" onClick={() => onAction({ type: 'pass' })}>Pass</button>}
      </div>
    </section>
  )
}

function Signal({ table, onAction }: { table: SignalView; onAction: (action: GameAction) => void }) {
  const [word, setWord] = useState('')
  const [count, setCount] = useState(1)
  const left = table.yourTeam === 'b' ? table.scores.bTotal - table.scores.b : table.scores.aTotal - table.scores.a
  useEffect(() => {
    setCount((value) => Math.min(value, Math.max(0, left)))
  }, [left])
  return (
    <section className="felt signal">
      <div className="scoreline">
        <span className="red">Red {table.scores.a}/{table.scores.aTotal}</span>
        <span className={table.turn === 'a' ? 'red' : 'blue'}>{teamName(table.turn)}</span>
        <span className="blue">Blue {table.scores.b}/{table.scores.bTotal}</span>
      </div>
      <h2 className="banner">{table.banner}</h2>
      {table.clue && <p className="rule">{table.clue.word} {table.clue.count} · {table.guessesLeft} left{table.clue.count === 0 ? ' · unlimited' : ''}</p>}
      <div className="board">
        {table.tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            className={`tile${tile.owner ? ` ${tile.owner}` : ''}${tile.yours ? ' yours' : ''}`}
            disabled={!table.canGuess || tile.revealed}
            onClick={() => onAction({ type: 'guess', word: tile.id })}
          >
            {tile.text}
          </button>
        ))}
      </div>
      <p className="log">{table.log.at(-1)}</p>
      {table.canClue && (
        <form
          className="clue-form dock"
          onSubmit={(event) => {
            event.preventDefault()
            onAction({ type: 'clue', word, count })
            setWord('')
          }}
        >
          <input value={word} onChange={(event) => setWord(event.target.value)} placeholder="One word" aria-label="Signal word" />
          <div className="stepper">
            <button className="btn" type="button" onClick={() => setCount((value) => Math.max(0, value - 1))} aria-label="Fewer">−</button>
            <span>{count}</span>
            <button className="btn" type="button" onClick={() => setCount((value) => Math.min(left, value + 1))} aria-label="More">+</button>
          </div>
          <button className="btn solid" type="submit">Say</button>
        </form>
      )}
      {(table.canEnd || table.phase === 'over') && (
        <div className="dock">
          {table.canEnd && <button className="btn" type="button" onClick={() => onAction({ type: 'end-turn' })}>End turn</button>}
          {table.phase === 'over' && <button className="btn solid" type="button" onClick={() => onAction({ type: 'continue' })}>New board</button>}
        </div>
      )}
    </section>
  )
}

const COLORS: CascadeColor[] = ['crimson', 'amber', 'green', 'cobalt']
const COLOR_LABEL: Record<CascadeColor, string> = { crimson: 'Red', amber: 'Gold', green: 'Green', cobalt: 'Blue' }

function Cascade({ table, onAction }: { table: CascadeView; onAction: (action: GameAction) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const finished = table.phase === 'done' || table.phase === 'match-over'
  const legal = (card: CascadeCard) => {
    if (!table.canPlay) return false
    if (table.drawnId && card.id !== table.drawnId) return false
    return cascadePlayable(card, table.color, table.discard)
  }
  return (
    <section className="felt cascade">
      <h2 className="banner">{table.banner}</h2>
      <div className="seats">
        {table.seats.map((seat) => (
          <div key={seat.id} className={`seat${seat.turn ? ' on' : ''}`}>
            <b>{seat.name}</b>
            <small>{seat.cards}{seat.score ? ` · ${seat.score}` : ''}</small>
          </div>
        ))}
      </div>
      <div className="pile">
        {table.color && <span className={`color-dot ${table.color}`} title={COLOR_LABEL[table.color]} />}
        {table.discard && <CascadeFace card={table.discard} />}
        <span>{table.direction === 1 ? 'Clockwise' : 'Other way'} · {table.drawCount}</span>
      </div>
      <div className="hand">
        {table.yourHand.map((card) => (
          <CascadeFace key={card.id} card={card} dead={!legal(card)} selected={picked === card.id} onClick={legal(card) ? () => setPicked(card.id) : undefined} />
        ))}
      </div>
      <p className="log">{table.log.at(-1)}</p>
      {table.canColor ? (
        <div className="dock swatches">
          {COLORS.map((color) => (
            <button key={color} className={`swatch ${color}`} type="button" onClick={() => onAction({ type: 'color', color })}>{COLOR_LABEL[color]}</button>
          ))}
        </div>
      ) : (
        <div className="dock">
          {finished && (
            <button className="btn solid" type="button" onClick={() => onAction({ type: 'continue' })}>
              {table.phase === 'match-over' ? 'New match' : 'Next hand'}
            </button>
          )}
          {table.canLast && <button className="btn" type="button" onClick={() => onAction({ type: 'last' })}>Last</button>}
          {table.drawnId && table.canPlay && (
            <button className="btn solid" type="button" onClick={() => onAction({ type: 'play', cards: [table.drawnId!] })}>Play it</button>
          )}
          {table.canPlay && !table.canDraw && !table.drawnId && (
            <button className="btn solid" type="button" disabled={!picked} onClick={() => picked && onAction({ type: 'play', cards: [picked] })}>Play</button>
          )}
          {table.canDraw && <button className="btn" type="button" onClick={() => onAction({ type: 'draw', from: 'stock' })}>Draw</button>}
          {table.canPass && <button className="btn" type="button" onClick={() => onAction({ type: 'pass' })}>Hold</button>}
          {table.canChallenge && <button className="btn solid" type="button" onClick={() => onAction({ type: 'accept' })}>Draw 4</button>}
          {table.canChallenge && <button className="btn" type="button" onClick={() => onAction({ type: 'challenge' })}>Challenge</button>}
        </div>
      )}
    </section>
  )
}

function Rummy({ table, onAction }: { table: RummyView; onAction: (action: GameAction) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const toggle = (card: Card) => {
    const key = cardKey(card)
    setPicked((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]))
  }
  const finished = table.phase === 'done' || table.phase === 'match-over'
  const canTouch = table.canMeld || table.canDiscard
  return (
    <section className="felt rummy">
      <h2 className="banner">{table.banner}</h2>
      <div className="seats">
        {table.seats.map((seat) => (
          <div key={seat.id} className={`seat${seat.turn ? ' on' : ''}`}>
            <b>{seat.name}</b>
            <small>{seat.cards} · {seat.score}</small>
          </div>
        ))}
      </div>
      <div className="pile">
        <button className="pile-act" type="button" disabled={!table.canDrawStock} onClick={() => onAction({ type: 'draw', from: 'stock' })}>
          <CardBack />
          <small>Stock {table.stock}</small>
        </button>
        <button className="pile-act" type="button" disabled={!table.canDrawDiscard || !table.discard} onClick={() => onAction({ type: 'draw', from: 'discard' })}>
          {table.discard ? <PlayingCard card={table.discard} /> : <CardBack />}
          <small>Discard</small>
        </button>
      </div>
      <div className="melds">
        {table.melds.map((meld) => (
          <div key={meld.id} className="meld">
            {meld.cards.map((card) => <PlayingCard key={cardKey(card)} card={card} />)}
            {table.canMeld && picked.length > 0 && (
              <button className="btn" type="button" onClick={() => { onAction({ type: 'layoff', meldId: meld.id, cards: picked }); setPicked([]) }}>Add</button>
            )}
          </div>
        ))}
      </div>
      <div className="hand">
        {table.yourHand.map((card) => (
          <PlayingCard key={cardKey(card)} card={card} dead={!canTouch} selected={picked.includes(cardKey(card))} onClick={canTouch ? () => toggle(card) : undefined} />
        ))}
      </div>
      <p className="log">{table.log.at(-1)}</p>
      <div className="dock">
        {finished && <button className="btn solid" type="button" onClick={() => onAction({ type: 'continue' })}>Next hand</button>}
        {table.canMeld && picked.length >= 3 && (
          <button className="btn solid" type="button" onClick={() => { onAction({ type: 'meld', cards: picked }); setPicked([]) }}>Lay meld</button>
        )}
        {table.canDiscard && picked.length === 1 && (
          <button className="btn solid" type="button" onClick={() => { if (picked[0]) onAction({ type: 'discard', card: picked[0] }); setPicked([]) }}>Discard</button>
        )}
      </div>
    </section>
  )
}

function Poker({ table, onAction }: { table: PokerView; onAction: (action: GameAction) => void }) {
  const raise = table.legal.raise
  const finished = table.phase === 'complete' || table.phase === 'match-over'
  const betLabel = table.phase === 'preflop' || table.pot > 0 ? 'Raise' : 'Bet'
  const [to, setTo] = useState(0)
  const [draft, setDraft] = useState('')
  useEffect(() => {
    if (!raise) return
    setTo(raise.minTo)
    setDraft(String(raise.minTo))
  }, [raise?.minTo, raise?.maxTo, table.handNo, table.phase])
  function setAmount(next: number) {
    if (!raise) return
    const clamped = Math.min(raise.maxTo, Math.max(raise.minTo, Math.round(next)))
    setTo(clamped)
    setDraft(String(clamped))
  }
  function chosen() {
    if (!raise) return 0
    const parsed = Number(draft)
    if (draft !== '' && Number.isInteger(parsed)) return Math.min(raise.maxTo, Math.max(raise.minTo, parsed))
    return Math.min(raise.maxTo, Math.max(raise.minTo, to))
  }
  const amount = chosen()
  return (
    <section className="felt poker">
      <h2 className="banner">
        {finished
          ? table.log.at(-1)
          : `${table.phase === 'preflop' ? 'Preflop' : table.phase === 'flop' ? 'Flop' : table.phase === 'turn' ? 'Turn' : table.phase === 'river' ? 'River' : 'Hand'} · pot ${table.pot}${table.legal.call ? ` · ${table.legal.call} to call` : ''}`}
      </h2>
      <div className="seats">
        {table.seats.map((seat) => (
          <div key={seat.id} className={`seat${seat.toAct ? ' on' : ''}`}>
            <b>
              {seat.name}
              {seat.dealer && <i className="chip-mark d" aria-label="Dealer">D</i>}
              {seat.smallBlind && <i className="chip-mark sb" aria-label="Small blind">SB</i>}
              {seat.bigBlind && <i className="chip-mark bb" aria-label="Big blind">BB</i>}
            </b>
            <small>
              {seat.chips}
              {seat.streetBet ? ` · ${seat.streetBet}` : ''}
              {seat.folded ? ' · fold' : ''}
              {seat.allIn ? ' · all in' : ''}
            </small>
          </div>
        ))}
      </div>
      <div className="board-row">
        {table.board.map((card) => <PlayingCard key={cardKey(card)} card={card} />)}
      </div>
      <div className="hand">
        {table.yourHole.map((card) => <PlayingCard key={cardKey(card)} card={card} />)}
      </div>
      {table.seats.some((seat) => seat.hole && seat.hole.map(cardKey).join() !== table.yourHole.map(cardKey).join()) && (
        <div className="melds">
          {table.seats.filter((seat) => seat.hole && seat.hole.map(cardKey).join() !== table.yourHole.map(cardKey).join()).map((seat) => (
            <div key={seat.id} className="meld">
              <small>{seat.name}</small>
              {seat.hole!.map((card) => <PlayingCard key={cardKey(card)} card={card} />)}
            </div>
          ))}
        </div>
      )}
      <p className="log">{table.log.at(-1)}</p>
      <div className={`dock${raise && raise.maxTo > raise.minTo ? ' poker-dock' : ''}`}>
        {raise && raise.maxTo > raise.minTo && (
          <div className="raise-size">
            <input
              type="range"
              min={raise.minTo}
              max={raise.maxTo}
              step={1}
              value={Math.min(raise.maxTo, Math.max(raise.minTo, to || raise.minTo))}
              aria-label="Raise size"
              onChange={(event) => setAmount(Number(event.target.value))}
            />
            <div className="raise-nudge">
              <button className="btn" type="button" aria-label="Lower the raise" onClick={() => setAmount((to || raise.minTo) - table.bb)}>−</button>
              <input
                type="text"
                inputMode="numeric"
                aria-label="Raise to"
                value={draft}
                onChange={(event) => {
                  const next = event.target.value.replace(/\D/g, '')
                  setDraft(next)
                  const parsed = Number(next)
                  if (next !== '' && parsed >= raise.minTo && parsed <= raise.maxTo) setTo(parsed)
                }}
                onBlur={() => setAmount(draft === '' ? amount : Number(draft))}
              />
              <button className="btn" type="button" aria-label="Higher the raise" onClick={() => setAmount((to || raise.minTo) + table.bb)}>+</button>
            </div>
          </div>
        )}
        {finished && (
          <button className="btn solid" type="button" onClick={() => onAction({ type: 'continue' })}>
            {table.phase === 'match-over' ? 'New match' : 'Next hand'}
          </button>
        )}
        {table.legal.fold && !table.legal.check && <button className="btn danger" type="button" onClick={() => onAction({ type: 'fold' })}>Fold</button>}
        {table.legal.check && <button className="btn" type="button" onClick={() => onAction({ type: 'check' })}>Check</button>}
        {table.legal.call !== null && (table.legal.allIn === null || raise) && (
          <button className="btn" type="button" onClick={() => onAction({ type: 'call' })}>Call {table.legal.call}</button>
        )}
        {table.legal.allIn !== null && (
          <button className="btn" type="button" onClick={() => onAction({ type: 'raise', to: table.legal.allIn ?? 0 })}>All in</button>
        )}
        {raise && amount < raise.maxTo && (
          <button className="btn solid" type="button" onClick={() => onAction({ type: 'raise', to: amount })}>
            {betLabel} {amount}
          </button>
        )}
      </div>
    </section>
  )
}

function Blank({ table, onAction }: { table: BlankView; onAction: (action: GameAction) => void }) {
  const [word, setWord] = useState('')
  return (
    <section className="felt blank">
      <div className={`secret${table.word ? '' : ' down'}`}>{table.word ?? 'Imposter'}</div>
      <p className="role">{table.category} · round {table.round}</p>
      <h2 className="banner">{table.banner}</h2>
      {table.players.some((player) => player.clue) && (
        <ul className="clue-list">
          {table.players.map((player) => (
            <li key={player.id}><b>{player.name}</b><span>{player.clue ?? '…'}</span></li>
          ))}
        </ul>
      )}
      <div className="seats">
        {table.players.map((player) => {
          const body = (
            <>
              <b>{player.name}{player.you ? ' · you' : ''}</b>
              <small>
                {player.clue ?? (player.turn ? 'Your word' : '…')}
                {player.voted && table.phase === 'vote' ? ' · voted' : ''}
                {player.votes !== null ? ` · ${player.votes}` : ''}
              </small>
            </>
          )
          if (!table.canVote || player.you) return <div key={player.id} className={`seat${player.turn ? ' on' : ''}`}>{body}</div>
          return (
            <button key={player.id} className="seat" type="button" onClick={() => onAction({ type: 'pick', target: player.id })}>
              {body}
            </button>
          )
        })}
      </div>
      {table.reason && <p>{table.reason}</p>}
      {table.log.at(-1) && table.log.at(-1) !== table.reason && <p className="log">{table.log.at(-1)}</p>}
      {(table.canHint || table.canGuess) && (
        <form
          className="clue-form dock"
          onSubmit={(event) => {
            event.preventDefault()
            onAction(table.canGuess ? { type: 'guess', word } : { type: 'hint', word })
            setWord('')
          }}
        >
          <input value={word} onChange={(event) => setWord(event.target.value)} placeholder="One word" aria-label="One word" />
          <button className="btn solid" type="submit">{table.canGuess ? 'Guess' : 'Say'}</button>
        </form>
      )}
      {table.phase === 'over' && (
        <div className="dock">
          <button className="btn solid" type="button" onClick={() => onAction({ type: 'continue' })}>New word</button>
        </div>
      )}
    </section>
  )
}

const PLACE = ['top left', 'top', 'top right', 'left', 'center', 'right', 'bottom left', 'bottom', 'bottom right']

function Ultimate({ table, onAction }: { table: UltimateView; onAction: (action: GameAction) => void }) {
  return (
    <section className="felt ultimate">
      <div className="seats">
        {table.seats.map((seat) => (
          <div key={seat.id} className={`seat${seat.turn ? ' on' : ''}`}>
            <b>{seat.name}</b>
            <small>{seat.mark === 'x' ? 'X' : 'O'}</small>
          </div>
        ))}
      </div>
      <h2 className="banner">{table.banner}</h2>
      <p className="notes">
        {table.phase === 'over'
          ? 'Three boards in a line wins.'
          : table.next === null
            ? 'Any open board. The cell you play sends the next move to that board.'
            : `Only the ${PLACE[table.next]} board. The last cell sent this turn there.`}
      </p>
      <div className="meta" role="group" aria-label="Nine boards">
        {table.boards.map((board, boardIndex) => {
          const forced = table.next
          const live = !board.winner && forced === boardIndex
          const openBoard = !board.winner && (forced === null || forced === boardIndex)
          const idle = !board.winner && forced !== null && forced !== boardIndex
          return (
            <div key={boardIndex} className={`mini${live ? ' live' : ''}${idle ? ' idle' : ''}${board.winner ? ' won' : ''}`}>
              {board.winner === 'x' && <strong className="claim x">X</strong>}
              {board.winner === 'o' && <strong className="claim o">O</strong>}
              {board.winner === 'draw' && <strong className="claim draw">Draw</strong>}
              <div className="cells">
                {board.cells.map((cell, cellIndex) => {
                  const playable = table.canPlay && openBoard && !cell
                  const label = cell ? `${cell === 'x' ? 'X' : 'O'}, ${PLACE[boardIndex]} ${PLACE[cellIndex]}` : `Empty, ${PLACE[boardIndex]} ${PLACE[cellIndex]}`
                  if (!playable) {
                    return <span key={cellIndex} className={`cell${cell ? ` ${cell}` : ''}`} aria-label={label}>{cell === 'x' ? 'X' : cell === 'o' ? 'O' : ''}</span>
                  }
                  return (
                    <button
                      key={cellIndex}
                      className="cell open"
                      type="button"
                      aria-label={`Play the ${PLACE[cellIndex]} of the ${PLACE[boardIndex]}`}
                      onClick={() => onAction({ type: 'place', board: boardIndex, cell: cellIndex })}
                    />
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
      <p className="log">{table.log.at(-1)}</p>
      {table.phase === 'over' && (
        <div className="dock">
          <button className="btn solid" type="button" onClick={() => onAction({ type: 'continue' })}>Play again</button>
        </div>
      )}
    </section>
  )
}

const SUIT_MARK: Record<Suit, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }

function solitaireLow(rank: number) {
  return rank === 14 ? 1 : rank
}

function Solitaire({ table, onAction }: { table: SolitaireView; onAction: (action: GameAction) => void }) {
  const [picked, setPicked] = useState<{ column: number; index: number } | 'waste' | null>(null)
  useEffect(() => {
    setPicked(null)
  }, [table.banner, table.stock, table.log.length])

  const moving = (): Card[] => {
    if (picked === 'waste') return table.waste ? [table.waste] : []
    if (!picked) return []
    return table.tableau[picked.column].slice(picked.index).flatMap((item) => (item.card ? [item.card] : []))
  }

  function from(): { pile: 'waste' } | { pile: 'tableau'; column: number; index: number } {
    if (picked === 'waste' || !picked) return { pile: 'waste' }
    return { pile: 'tableau', column: picked.column, index: picked.index }
  }

  function canColumn(column: number) {
    const cards = moving()
    if (cards.length === 0) return false
    if (picked !== 'waste' && picked?.column === column) return false
    const pile = table.tableau[column]
    const top = [...pile].reverse().find((item) => item.card)?.card
    if (!top) return solitaireLow(cards[0].rank) === 13
    const head = cards[0]
    const red = (card: Card) => card.suit === 'hearts' || card.suit === 'diamonds'
    return red(head) !== red(top) && solitaireLow(head.rank) + 1 === solitaireLow(top.rank)
  }

  function canFoundation(suit: Suit) {
    const cards = moving()
    if (cards.length !== 1 || cards[0].suit !== suit) return false
    const top = table.foundations.find((pile) => pile.suit === suit)?.top ?? null
    if (!top) return solitaireLow(cards[0].rank) === 1
    return solitaireLow(cards[0].rank) === solitaireLow(top.rank) + 1
  }

  function dropColumn(column: number) {
    if (!picked || !canColumn(column)) return
    onAction({ type: 'shift', from: from(), to: { pile: 'tableau', column } })
  }

  function dropFoundation(suit: Suit) {
    if (!picked || !canFoundation(suit)) return
    onAction({ type: 'shift', from: from(), to: { pile: 'foundation', suit } })
  }

  function clickWaste() {
    if (!table.waste) return
    if (picked === 'waste') {
      if (canFoundation(table.waste.suit)) dropFoundation(table.waste.suit)
      else setPicked(null)
      return
    }
    setPicked('waste')
  }

  function clickTableau(column: number, index: number) {
    const item = table.tableau[column][index]
    if (!item?.card) return
    if (picked && canColumn(column)) {
      dropColumn(column)
      return
    }
    if (picked && picked !== 'waste' && picked.column === column && picked.index === index) {
      if (canFoundation(item.card.suit)) dropFoundation(item.card.suit)
      else setPicked(null)
      return
    }
    setPicked({ column, index })
  }

  return (
    <section className="felt solitaire">
      <h2 className="banner">{table.banner}</h2>
      {picked && <p className="rule">Tap where it goes. Tap the card again to build it up.</p>}
      <div className="sol-top">
        <button className="slot" type="button" aria-label={table.stock > 0 ? 'Turn a card' : 'Turn the waste'} onClick={() => onAction({ type: 'draw', from: 'stock' })}>
          {table.stock > 0 ? <CardBack /> : <span className="slot-label">{table.waste ? 'Turn' : ''}</span>}
        </button>
        <div className="slot">
          {table.waste ? (
            <PlayingCard card={table.waste} selected={picked === 'waste'} onClick={clickWaste} />
          ) : (
            <span className="slot-label" />
          )}
        </div>
        <div className="sol-foundations">
          {SUITS.map((suit) => {
            const top = table.foundations.find((pile) => pile.suit === suit)?.top ?? null
            return (
              <div key={suit} className={`slot${picked && canFoundation(suit) ? ' live' : ''}`}>
                {top ? (
                  <PlayingCard card={top} onClick={() => dropFoundation(suit)} />
                ) : (
                  <button className={`slot-empty${suit === 'hearts' || suit === 'diamonds' ? ' red' : ''}`} type="button" aria-label={`${suit} pile`} onClick={() => dropFoundation(suit)}>
                    {SUIT_MARK[suit]}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="sol-tableau">
        {table.tableau.map((pile, column) => (
          <div key={column} className="sol-col">
            {pile.length === 0 ? (
              <button className={`slot${picked && canColumn(column) ? ' live' : ''}`} type="button" aria-label="Empty column" onClick={() => dropColumn(column)} />
            ) : (
              pile.map((item, index) => {
                const inRun = picked !== 'waste' && picked !== null && picked.column === column && index >= picked.index
                if (!item.card) return <CardBack key={`${column}-${index}`} />
                return (
                  <PlayingCard
                    key={cardKey(item.card)}
                    card={item.card}
                    selected={inRun}
                    onClick={() => clickTableau(column, index)}
                  />
                )
              })
            )}
          </div>
        ))}
      </div>
      <p className="log">{table.log.at(-1)}</p>
      {table.phase === 'over' && (
        <div className="dock">
          <button className="btn solid" type="button" onClick={() => onAction({ type: 'continue' })}>New game</button>
        </div>
      )}
    </section>
  )
}
