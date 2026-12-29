import type { SVGProps } from 'react'
import type { HotspotIcon } from '../../data/motoMendezSpaces'

/**
 * Iconos SVG (trazo 1.8, estilo lineal) usados tanto por React como por las
 * etiquetas DOM que genera el motor 3D.
 */
export type UiIconName =
  | HotspotIcon
  | 'play'
  | 'pause'
  | 'volume'
  | 'mute'
  | 'cc'
  | 'close'
  | 'map'
  | 'gyro'
  | 'vr'
  | 'arrow'
  | 'chevron-down'
  | 'clock'
  | 'cube'
  | 'photo'
  | 'pin'
  | 'expand'
  | 'hand'
  | 'chat'
  | 'send'

const PATHS: Record<UiIconName, string> = {
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.5h.01"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  sword: '<path d="M14.5 3.5H20v5.5L9 20l-2-2 11-11"/><path d="M5 15l4 4"/><path d="M3.5 20.5l2-2"/>',
  bed: '<path d="M3 18V6"/><path d="M21 18v-5a3 3 0 0 0-3-3h-8v5"/><path d="M3 15h18"/><circle cx="6.5" cy="11.5" r="1.5"/>',
  flame: '<path d="M12 21c4 0 6.5-2.6 6.5-6.2 0-3.4-2.6-5.6-3.8-8.8-1.6 1.6-2 3.2-2 4.4C11.5 8.5 10 6 10 3c-3 2.4-6.5 6.2-6.5 11.8C3.5 18.4 7.5 21 12 21Z"/>',
  tree: '<path d="M12 21v-6"/><path d="M12 15c-4.4 0-7-2.3-7-5.5S8 3 12 3s7 3.3 7 6.5-2.6 5.5-7 5.5Z"/><path d="M9 21h6"/>',
  mural: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 15l5-5 4 4 3-3 6 6"/>',
  portrait: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><circle cx="12" cy="10" r="3"/><path d="M8 18c.7-2.3 2.2-3.5 4-3.5s3.3 1.2 4 3.5"/>',
  medal: '<circle cx="12" cy="15" r="5"/><path d="M8.5 3h7L13 10h-2L8.5 3Z"/><path d="M12 13v4"/>',
  well: '<path d="M4 21V12h16v9"/><path d="M6 12V5h12v7"/><path d="M4 5h16"/><path d="M12 5v4"/><path d="M4 16h16"/>',
  play: '<path d="M7 4.5v15l12.5-7.5L7 4.5Z" fill="currentColor"/>',
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5Z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5Z"/><path d="M16 9.5l5 5"/><path d="M21 9.5l-5 5"/>',
  cc: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M10.5 10.2a2.3 2.3 0 1 0 0 3.6"/><path d="M17 10.2a2.3 2.3 0 1 0 0 3.6"/>',
  close: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  map: '<path d="M9 4.5 3.5 6.5v13L9 17.5l6 2 5.5-2v-13L15 6.5l-6-2Z"/><path d="M9 4.5v13"/><path d="M15 6.5v13"/>',
  gyro: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="9.5" ry="4"/><path d="M12 2.5v3"/><path d="M12 18.5v3"/>',
  vr: '<path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h15A1.5 1.5 0 0 1 21 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-4l-2-2.5h-3l-2 2.5h-4A1.5 1.5 0 0 1 3 15.5v-7Z"/><circle cx="8" cy="11.5" r="1.6"/><circle cx="16" cy="11.5" r="1.6"/>',
  arrow: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
  'chevron-down': '<path d="M6 9l6 6 6-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cube: '<path d="M12 2.8 20 7.3v9.4l-8 4.5-8-4.5V7.3l8-4.5Z"/><path d="M4 7.3l8 4.5 8-4.5"/><path d="M12 11.8v9.4"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/>',
  pin: '<path d="M12 21s-6.5-5.4-6.5-11a6.5 6.5 0 0 1 13 0c0 5.6-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
  expand: '<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M11 10.5V4a1.5 1.5 0 0 1 3 0v7"/><path d="M14 10.5V5.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6.5 7S5 18.5 4 15.5l-1-3a1.5 1.5 0 0 1 2.7-1.2L8 14"/>',
  chat: '<path d="M20.5 11.5a8.5 8.5 0 0 1-12.4 7.5L3.5 20l1.1-4.4A8.5 8.5 0 1 1 20.5 11.5Z"/><path d="M8.5 10.5h7"/><path d="M8.5 13.5h4.5"/>',
  send: '<path d="M21 3 10.5 13.5"/><path d="m21 3-6.8 18-3.7-7.5L3 9.8 21 3Z"/>',
}

/** SVG como cadena, para nodos DOM creados fuera de React. */
export function iconSvg(name: UiIconName, size = 18): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`
}

export function Icon({ name, size = 18, ...rest }: { name: UiIconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PATHS[name] }}
      {...rest}
    />
  )
}
