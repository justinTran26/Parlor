import type { ReactNode } from 'react'
import type { GameId } from '../shared/actions'

const pen = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

function heart(x: number, y: number, flip = false) {
  return (
    <path
      fill="currentColor"
      stroke="none"
      transform={flip ? `rotate(180 ${x} ${y})` : undefined}
      d={`M${x} ${y + 1.15}C${x} ${y + 0.35} ${x - 1.2} ${y + 0.05} ${x - 1.2} ${y - 0.55}C${x - 1.2} ${y - 1.2} ${x - 0.35} ${y - 1.45} ${x} ${y - 0.55}C${x + 0.35} ${y - 1.45} ${x + 1.2} ${y - 1.2} ${x + 1.2} ${y - 0.55}C${x + 1.2} ${y + 0.05} ${x} ${y + 0.35} ${x} ${y + 1.15}Z`}
    />
  )
}

function cards() {
  return (
    <g {...pen}>
      <rect x="11.4" y="6.4" width="14" height="20" rx="2.3" />
      <rect x="6" y="5.2" width="14" height="20" rx="2.3" fill="var(--paper)" />
      <path d="M13 17.7c-.7-.8-2.7-1.9-2.7-3.7 0-1.15.9-1.9 1.85-1.9.6 0 1 .25 1.2.65.2-.4.6-.65 1.2-.65.95 0 1.85.75 1.85 1.9 0 1.8-2 2.9-2.7 3.7-.2.15-.5.15-.7 0Z" />
      {heart(8.7, 8.5)}
      {heart(17.1, 21.6, true)}
    </g>
  )
}

const marks: Record<GameId, ReactNode> = {
  council: (
    <g {...pen}>
      <path d="M6.5 12.2 16 5.2 25.5 12.2" />
      <path d="M5 12.2h22" />
      <path d="M9 12.2v11M16 12.2v11M23 12.2v11" />
      <path d="M5 23.2h22" />
    </g>
  ),
  president: (
    <>
      <g {...pen}>
        <path d="M7.3 22 5.4 11.6l5.9 4.6L16 8.2l4.7 8 5.9-4.6L24.7 22Z" />
        <path d="M7.3 25.2h17.4" />
        <path d="M8 19h16" />
      </g>
      <g fill="currentColor">
        <circle cx="5.2" cy="10" r="1.7" />
        <circle cx="16" cy="6.4" r="1.9" />
        <circle cx="26.8" cy="10" r="1.7" />
        <path d="M16 17.2l1.4 1.8-1.4 1.8-1.4-1.8z" />
      </g>
    </>
  ),
  signal: (
    <g {...pen}>
      <circle cx="13.6" cy="13.6" r="6.6" />
      <path d="m18.5 18.5 6.3 6.3" />
    </g>
  ),
  cascade: (
    <g {...pen}>
      <path d="M23.2 14.2A7.6 7.6 0 0 0 16 7.2c-2.7 0-5 1.3-6.4 3.3L8.2 12" />
      <path d="M8.2 7.4V12H13" />
      <path d="M8.8 17.8A7.6 7.6 0 0 0 16 24.8c2.7 0 5-1.3 6.4-3.3l1.4-1.5" />
      <path d="M23.8 24.6V20H19" />
    </g>
  ),
  rummy: cards(),
  poker: cards(),
  blank: (
    <g {...pen}>
      <path d="M5.5 16.8h21" />
      <path d="M10.2 16.8c0-4.3 2.3-7.2 5.8-7.2s5.8 2.9 5.8 7.2" />
      <path d="M10.6 13.8h10.8" />
      <rect x="7" y="19.4" width="6.4" height="4.3" rx="2.15" />
      <rect x="18.6" y="19.4" width="6.4" height="4.3" rx="2.15" />
      <path d="M13.4 21.55h5.2" />
    </g>
  ),
  ultimate: (
    <g {...pen}>
      <path d="M12 4.8v22.4M20 4.8v22.4M4.8 12h22.4M4.8 20h22.4" />
      <path d="m6.6 6.6 3.2 3.2m0-3.2-3.2 3.2" />
      <circle cx="23.8" cy="23.8" r="2.15" />
    </g>
  ),
  trivia: (
    <g {...pen}>
      <path d="M7.4 20.6a8.6 8.6 0 0 1 17.2 0z" />
      <path d="M4.6 25.8a2.6 2.6 0 0 1 2.6-2.6h17.6a2.6 2.6 0 0 1 2.6 2.6V27H4.600z" />
      <path d="M16 4.6v3.2M7 8l2.200 2.400M25 8l-2.200 2.400" />
    </g>
  ),
  solitaire: (
    <>
      <rect {...pen} x="7" y="4.2" width="18" height="23.6" rx="3" />
      <path fill="currentColor" d="M16 9.200c2.200 3 5.600 4.600 5.600 7.800a2.900 2.900 0 0 1-4.700 2.200l.9 3.200h-3.600l.9-3.200a2.900 2.900 0 0 1-4.700-2.200c0-3.200 3.400-4.800 5.600-7.800z" />
    </>
  ),
}

export function GameMark({ id }: { id: GameId }) {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      {marks[id]}
    </svg>
  )
}

