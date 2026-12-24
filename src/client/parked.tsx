import { useState } from 'react'
import type { CascadeColor, GameAction } from '../shared/actions'
import type { Card } from '../shared/cards'
import { cardKey } from '../shared/cards'
import { cascadePlayable, type CascadeCard, type CascadeView } from '../shared/games/cascade'
import type { CouncilView } from '../shared/games/council'
import type { RummyView } from '../shared/games/rummy'
import { CardBack, CascadeFace, PlayingCard } from './cards'

/** Council, Cascade, and Rummy are off the menu. Their tables stay as they were. */
export default function Parked({ table, onAction }: { table: { kind: string }; onAction: (action: GameAction) => void }) {
  if (table.kind === 'council') return <Council table={table as unknown as CouncilView} onAction={onAction} />
  if (table.kind === 'cascade') return <Cascade table={table as unknown as CascadeView} onAction={onAction} />
  return <Rummy table={table as unknown as RummyView} onAction={onAction} />
}

function Council({ table, onAction }: { table: CouncilView; onAction: (action: GameAction) => void }) {
  const powerName: Record<string, string> = { none: '–', read: 'Read', peek: 'Peek', session: 'Call', dismiss: 'Dismiss' }
  const role = table.you.role === 'patron' ? 'the Patron' : table.you.role === 'insider' ? 'an Insider' : 'a Citizen'
  return (
    <section className="felt council">
      <div className="role">You are {role}{!table.you.alive ? ', dismissed' : ''}</div>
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
              {index === 5 ? 'Win' : powerName[power] ?? '–'}
            </span>
          ))}
        </div>
      </div>
      <h2 className="banner">{table.banner}</h2>
      <p className="log">Failed votes {table.fails}/3{table.vetoUnlocked ? '. Set-aside is open.' : ''}</p>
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
            <small>{seat.cards}{seat.score ? `, ${seat.score}` : ''}</small>
          </div>
        ))}
      </div>
      <div className="pile">
        {table.color && <span className={`color-dot ${table.color}`} title={COLOR_LABEL[table.color]} />}
        {table.discard && <CascadeFace card={table.discard} />}
        <span>{table.direction === 1 ? 'Clockwise' : 'Other way'}, {table.drawCount}</span>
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
            <small>{seat.cards}, {seat.score}</small>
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
