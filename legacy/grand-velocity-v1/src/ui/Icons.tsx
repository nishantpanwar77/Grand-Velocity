import React from 'react'

const P: Record<string, React.ReactNode> = {
  resume: <path d="M8 5.5v13l10-6.5z" />,
  car: <><path d="M3.5 15.5v-3l2-4.2c.3-.7 1-1.1 1.8-1.1h9.4c.8 0 1.5.4 1.8 1.1l2 4.2v3" /><path d="M3.5 15.5h17v2.2H3.5zM6 12.3h12" /><circle cx="7" cy="17.7" r="1.4" /><circle cx="17" cy="17.7" r="1.4" /></>,
  pin: <><path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 1 0-13 0c0 5 6.5 11 6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
  chequers: <><path d="M5 21V4M5 4h13l-2 4 2 4H5" /><path d="M9 4v8M13 4v8M5 8h11" /></>,
  timer: <><circle cx="12" cy="13.5" r="7" /><path d="M12 13.5V9.5M10 3h4M18.5 7l1.5-1.5" /></>,
  photo: <><path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10.5H4z" /><circle cx="12" cy="13.5" r="3.3" /></>,
  tune: <><path d="M5 4v6M5 14v6M12 4v3M12 11v9M19 4v8M19 16v4" /><path d="M3 10h4M10 7h4M17 12h4" /></>,
  controls: <><rect x="2.5" y="6.5" width="19" height="11" rx="2" /><path d="M6 10h1M9 10h1M12 10h1M15 10h1M18 10h0M7 14h10" /></>,
  restart: <><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" /><path d="M4.5 4.5v4h4" /></>,
  road: <><path d="M8 3 5 21M16 3l3 18M12 4v3M12 10v3M12 16v3" /></>,
  flag: <><path d="M5 21V4M5 4h11l-2 3.5L16 11H5" /></>,
  view: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" /></>,
  save: <><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  left: <path d="M14.5 6 8.5 12l6 6" />,
  arrow: <path d="M9.5 6l6 6-6 6" />,
  check: <path d="M5 12.5 10 17 19 7" />,
  sound: <><path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></>,
  mute: <><path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></>,
  pause: <path d="M8.5 5.5v13M15.5 5.5v13" />,
  mirror: <><rect x="3" y="7" width="18" height="8" rx="3" /><path d="M12 15v3" /></>,
  camera: <><path d="M3 7.5h11v9H3zM14 10.5l7-3.5v10l-7-3.5" /></>,
  iris: <><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5 15 12M20.5 12 12 15M12 20.5 9 12M3.5 12 12 9" /></>,
  wheel: <><circle cx="12" cy="12" r="9.5" /><path d="M2.6 13.5c3 .5 6.4 2.4 7.4 7.8M21.4 13.5c-3 .5-6.4 2.4-7.4 7.8M3.2 9.5C6 8 9 7.5 12 7.5s6 .5 8.8 2" /><circle cx="12" cy="12" r="1" /></>,
  hand: <><circle cx="12" cy="12" r="7" /><path d="M12 8.5v4M12 15.5v.1" /></>,
  waypoint: <><path d="M12 3 21 12 12 21 3 12z" /><path d="M12 9 15 12 12 15 9 12z" fill="currentColor" stroke="none" /></>,
}

export function Icon({ name, size = 20, sw = 1.6, className }: { name: string; size?: number; sw?: number; className?: string }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[name]}</svg>
}

export function Brand({ className }: { className?: string }) {
  return (
    <div className={'brand ' + (className || '')}>
      <svg viewBox="0 0 460 40" role="img" aria-label="Grand Velocity" fill="currentColor">
        <g transform="skewX(-14) translate(10 0)">
          <text x="0" y="33" fontFamily="Bahnschrift, 'Arial Narrow', Arial, sans-serif" fontWeight="700" fontSize="38" letterSpacing="2">GRAND VELOCITY</text>
        </g>
        <rect x="402" y="31" width="54" height="5" fill="#ffbf31" transform="skewX(-14)" />
      </svg>
    </div>
  )
}
