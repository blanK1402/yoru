import type { CSSProperties } from 'react'


/** Seconds moved by the arrow keys. */
export const SEEK_STEP = 5
/** Time a finger must stay on the video to play it at double speed. */
export const LONG_PRESS_MS = 400
/** Time without pointer activity after which the controls hide while the video plays. */
export const HIDE_CONTROLS_MS = 2500
/** Time after a tap shows the bar, during which the bar takes no pointer: the click that follows the tap must not reach it. */
export const TAP_GUARD_MS = 400
/** Longest pause between two taps that still counts as a double tap. */
export const DOUBLE_TAP_MS = 300
/** Seconds moved by a double tap, forward on the right half of the video and back on the left. */
export const DOUBLE_TAP_SEEK = 10
/** Speed while a finger is held on the video. */
export const HOLD_RATE = 2
/** How long the feedback of a double tap stays on screen. */
export const FLASH_MS = 700

/** Distance, in pixels, a finger may move and still count as a tap. */
export const TAP_SLOP_PX = 10
/** Brightness of the video, as a filter: 1 is the picture as it is. */
export const BRIGHTNESS_MIN = 0.2
export const BRIGHTNESS_MAX = 1.5
/** Share of the frame height a finger must cross to go from the lowest level to the highest. */
export const LEVEL_DRAG_FRACTION = 0.7
/** How long the brightness or volume indicator stays on screen after the finger lets go. */
export const LEVEL_MS = 800

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** A new <video> for the file at `src`, as the player shows it. */
export function createVideo(src: string): HTMLVideoElement {
  const element = document.createElement('video')
  element.autoplay = true
  element.playsInline = true
  // The browser's own overlay on the picture (Picture-in-Picture and Cast buttons) is not part of
  // the app: the player is the only control shown.
  element.disablePictureInPicture = true
  element.disableRemotePlayback = true
  element.src = src
  return element
}

/** Feedback of a touch gesture: the seconds of a double tap, or the double speed of a hold. */
export type Flash = { side: 'left' | 'right'; kind: 'seek'; seconds: number } | { side: 'center'; kind: 'speed' }

/** A drag in full screen turned sideways: the left half sets the brightness, the right half the volume. */
export interface LevelDrag {
  kind: 'brightness' | 'volume'
  startX: number
  startY: number
  startValue: number
  /** Decided by the first move past the tap slop: a vertical drag changes the level, anything else does nothing. */
  axis: 'undecided' | 'level' | 'none'
}

/** The value the indicator shows while a level changes. */
export interface LevelIndicator {
  kind: 'brightness' | 'volume'
  percent: number
}

/** The range input's filled part, as a CSS variable. */
export function rangeStyle(percent: number): CSSProperties {
  return { '--range-progress': `${percent}%` } as CSSProperties
}
