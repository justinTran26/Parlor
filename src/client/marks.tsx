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
    <g {...pen}>
      <path d="M7.2 23.4 9 14.6 13.2 18.2 16 8.4l2.8 9.8L23 14.6l1.8 8.8" />
      <path d="M6 23.4h20" />
      <circle cx="9" cy="13.5" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="16" cy="7.2" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="23" cy="13.5" r="1.25" fill="currentColor" stroke="none" />
    </g>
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
  solitaire: (
    <g {...pen}>
      <rect x="8" y="4.2" width="16" height="23.6" rx="2.3" />
      {heart(12.2, 8.2)}
      {heart(19.8, 23.2, true)}
    </g>
  ),
}

export function GameMark({ id }: { id: GameId }) {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      {marks[id]}
    </svg>
  )
}

export function ParlorMark() {
  return (
    <svg className="logo" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#14352f" />
      <path fill="#f4efe6" d="M16 6c2 3 2.2 5.2 1.2 7.2 2.8-.4 5.8.8 7.3 3.2-2 .2-3.6 1-4.6 2.4 2.4.8 4.1 2.6 4.6 5.2-2.6-.2-4.6-1.4-6-3.2.2 2.6-.4 4.6-2.5 6.2-2.1-1.6-2.7-3.6-2.5-6.2-1.4 1.8-3.4 3-6 3.2.5-2.6 2.2-4.4 4.6-5.2-1-1.4-2.6-2.2-4.6-2.4 1.5-2.4 4.5-3.6 7.3-3.2C13.8 11.2 14 9 16 6z" />
    </svg>
  )
}
