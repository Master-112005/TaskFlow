import React from 'react'

const base = (size, props) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
  ...props
})

export function ArrowLeft({ size = 18, ...props }) {
  return (
    <svg {...base(size, props)}>
      <path d="M19 12H5" />
      <path d="M12 19l-7-7 7-7" />
    </svg>
  )
}

export function ArrowRight({ size = 18, ...props }) {
  return (
    <svg {...base(size, props)}>
      <path d="M5 12h14" />
      <path d="M12 5l7 7-7 7" />
    </svg>
  )
}

export function ChevronLeft({ size = 16, ...props }) {
  return (
    <svg {...base(size, props)}>
      <path d="M15 18l-6-6 6-6" />
    </svg>
  )
}

export function ChevronDown({ size = 16, ...props }) {
  return (
    <svg {...base(size, props)}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

export function Plus({ size = 18, ...props }) {
  return (
    <svg {...base(size, props)}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  )
}

export function X({ size = 18, ...props }) {
  return (
    <svg {...base(size, props)}>
      <path d="M18 6L6 18" />
      <path d="M6 6l12 12" />
    </svg>
  )
}

export function RefreshCw({ size = 16, ...props }) {
  return (
    <svg {...base(size, props)}>
      <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
      <path d="M3 21v-5h5" />
      <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  )
}

export function Send({ size = 18, ...props }) {
  return (
    <svg {...base(size, props)}>
      <path d="M22 2L11 13" />
      <path d="M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  )
}

export function Copy({ size = 16, ...props }) {
  return (
    <svg {...base(size, props)}>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

export function Check({ size = 16, ...props }) {
  return (
    <svg {...base(size, props)}>
      <path d="M20 6L9 17l-5-5" />
    </svg>
  )
}

export function Trash({ size = 16, ...props }) {
  return (
    <svg {...base(size, props)}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  )
}

export function MessageSquare({ size = 15, ...props }) {
  return (
    <svg {...base(size, props)}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  )
}
