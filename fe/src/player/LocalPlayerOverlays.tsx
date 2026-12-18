import { FastForward, Rewind, Sun, type LucideIcon } from 'lucide-react'

import { HOLD_RATE, type Flash, type LevelIndicator } from './localPlayerShared'

interface LocalPlayerOverlaysProps {
  /** Feedback of a double tap or a hold. */
  flash: Flash | null
  /** The brightness or volume being changed by a drag. */
  level: LevelIndicator | null
  /** Icon of the volume in the level indicator. */
  volumeIcon: LucideIcon
}

/** Feedback drawn over the video: a seek or speed flash and the level being changed. */
function LocalPlayerOverlays({ flash, level, volumeIcon: VolumeIcon }: LocalPlayerOverlaysProps) {
  return (
    <>
        {flash && (
          <div className={`local-player__flash local-player__flash--${flash.side} local-player__flash--${flash.kind}`}>
            {/* The key changes with the seconds, so every new double tap plays the entrance again. */}
            <span
              key={flash.kind === 'speed' ? 'speed' : `seek-${flash.seconds}`}
              className="local-player__flash-label"
            >
              {flash.kind === 'speed' ? (
                <>
                  <FastForward className="local-player__flash-icon" size={14} strokeWidth={2.4} fill="currentColor" aria-hidden="true" />
                  {`${HOLD_RATE}x`}
                </>
              ) : flash.seconds > 0 ? (
                <>
                  <FastForward className="local-player__flash-icon" size={18} strokeWidth={2.4} fill="currentColor" aria-hidden="true" />
                  {`+${flash.seconds} s`}
                </>
              ) : (
                <>
                  <Rewind className="local-player__flash-icon local-player__flash-icon--back" size={18} strokeWidth={2.4} fill="currentColor" aria-hidden="true" />
                  {`${flash.seconds} s`}
                </>
              )}
            </span>
          </div>
        )}

        {level && (
          <div className={`local-player__flash local-player__flash--${level.kind === 'brightness' ? 'left' : 'right'}`}>
            <span className="local-player__flash-label">
              {level.kind === 'brightness' ? (
                <Sun size={18} aria-hidden="true" />
              ) : (
                <VolumeIcon size={18} aria-hidden="true" />
              )}
              {`${level.percent}%`}
            </span>
          </div>
        )}

    </>
  )
}

export default LocalPlayerOverlays
