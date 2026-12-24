import { describe, expect, it } from 'vitest'
import { handLayout } from './hand'

describe('how a President hand is laid out', () => {
  it('stays in one row while every card is easy to pick', () => {
    expect(handLayout(9, 790, 600)).toBe('one')
    expect(handLayout(1, 300, 600)).toBe('one')
  })

  it('takes two rows when they would be squeezed, as large as there is room for', () => {
    expect(handLayout(18, 790, 404)).toBe('open')
    expect(handLayout(18, 790, 310)).toBe('tucked')
    expect(handLayout(18, 790, 276)).toBe('small')
    expect(handLayout(18, 790, 190)).toBe('one')
  })

  it('does not shrink the cards of a hand that is only a little close', () => {
    expect(handLayout(9, 440, 265)).toBe('one')
    expect(handLayout(9, 440, 404)).toBe('open')
  })

  it('splits a badly squeezed hand even where picked cards have to show small', () => {
    expect(handLayout(14, 440, 205)).toBe('small')
    expect(handLayout(14, 440, 190)).toBe('one')
    // Tight for room, but each card still shows plenty.
    expect(handLayout(14, 640, 205)).toBe('one')
  })

  it('does not jump about once the round is under way', () => {
    // A line of text comes and goes above the pile.
    expect(handLayout(18, 790, 300, 'open')).toBe('open')
    expect(handLayout(14, 440, 184, 'small')).toBe('small')
    expect(handLayout(18, 790, 404, 'small')).toBe('small')
    expect(handLayout(18, 790, 404, 'one')).toBe('one')
    // A window made much shorter is another matter.
    expect(handLayout(18, 790, 270, 'open')).toBe('small')
    expect(handLayout(18, 790, 190, 'open')).toBe('one')
    // Cards are played, and one row is enough again.
    expect(handLayout(12, 790, 404, 'open')).toBe('one')
  })
})
