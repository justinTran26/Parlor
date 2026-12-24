/**
 * How a hand of cards sits on a wide screen. One row while every card shows enough of itself;
 * otherwise two, as large as the room allows: apart, with the second row tucked over the foot of
 * the first, or tucked and a size smaller. A short window keeps one row.
 */
export type HandLayout = 'one' | 'small' | 'tucked' | 'open'

/** A full-size card, and the strip of each that a mouse or a thumb can pick without aiming. */
const CARD = 68
const STRIP = 48
/** Smaller cards are only worth it once a full-size row shows less than this of each. */
const SQUEEZED = 44
/** How tall each layout stands, from its padding to its foot. Kept in step with styles.css. */
const TALL: Record<HandLayout, number> = { one: 130, small: 160, tucked: 196, open: 234 }
/** The room picked cards need above the hand. */
const ABOVE = 104
/** A row this squeezed is worse than picked cards shown small, and those need far less room. */
const PINCHED = 36
const ABOVE_SMALL = 44
/** How far a layout already on screen may eat into that before it changes: a line or two of text. */
const SLACK = 40
/** Picked cards always keep this much, so they never hide the corners of the row below. */
const LEAST = 24

/**
 * `room` is the height the hand and the space above it share. `was` is the layout on screen, once
 * the round is under way: it only ever gives way to a smaller one then, so a line of text coming
 * and going above the pile never makes the hand jump back and forth.
 */
export function handLayout(cards: number, width: number, room: number, was?: HandLayout): HandLayout {
  const strip = (width - CARD) / Math.max(1, cards - 1)
  if (strip >= STRIP) return 'one'
  const above = (layout: HandLayout) => (strip < PINCHED && layout === 'small' ? ABOVE_SMALL : ABOVE)
  if (was && was !== 'one' && room - TALL[was] >= Math.max(LEAST, above(was) - SLACK)) return was
  const fits = (['open', 'tucked', 'small'] as const).filter((layout) => room - TALL[layout] >= above(layout) && (layout !== 'small' || strip < SQUEEZED))
  if (was) return fits.find((layout) => TALL[layout] < TALL[was]) ?? 'one'
  return fits[0] ?? 'one'
}
