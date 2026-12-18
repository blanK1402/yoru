import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Volume1, Volume2, VolumeX } from 'lucide-react'

import { useUser } from '../context/useUser'
import { useMediaTracks } from '../hooks/useMediaTracks'
import { useTimer } from '../hooks/useTimer'
import { useWatchProgress } from '../hooks/useWatchProgress'
import { usePreferences } from '../preferences/usePreferences'
import type { LocalVideo } from '../services/localMedia'
import { fileUrl } from '../services/mediaTracks'
import { subtitleSources, syncSubtitleTracks } from './subtitleTracks'
import LocalPlayerControls from './LocalPlayerControls'
import LocalPlayerOverlays from './LocalPlayerOverlays'
import {
  BRIGHTNESS_MAX,
  BRIGHTNESS_MIN,
  DOUBLE_TAP_MS,
  DOUBLE_TAP_SEEK,
  FLASH_MS,
  HIDE_CONTROLS_MS,
  HOLD_RATE,
  LEVEL_DRAG_FRACTION,
  LEVEL_MS,
  LONG_PRESS_MS,
  SEEK_STEP,
  TAP_GUARD_MS,
  TAP_SLOP_PX,
  clamp,
  createVideo,
  type Flash,
  type LevelDrag,
  type LevelIndicator,
} from './localPlayerShared'
import './LocalPlayer.css'

interface LocalPlayerProps {
  /** An episode on this machine. */
  video: LocalVideo
  onEnded: () => void
  /** Called when the file cannot be played. */
  onError?: () => void
  /** Called on each time update, with the position and the length in seconds. */
  onProgress?: (time: number, duration: number) => void
}

/** Plays the file on this machine, streamed by the API. */
function LocalPlayer({ video, onEnded, onError, onProgress }: LocalPlayerProps) {
  const { t } = usePreferences()
  const mediaKind = 'local' as const
  const mediaId = video.id
  const frameRef = useRef<HTMLDivElement>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const owned = useRef<HTMLVideoElement | null>(null)
  const onEndedRef = useRef(onEnded)
  const onErrorRef = useRef(onError)
  const onProgressRef = useRef(onProgress)
  const pressTimer = useTimer()
  const boosting = useRef(false)
  const hideTimer = useTimer()
  const touchInput = useRef(false)
  const pressing = useRef(false)
  const pressStart = useRef({ x: 0, y: 0 })
  const lastTapTime = useRef(0)
  const flashTimer = useTimer()
  const sideDrag = useRef<LevelDrag | null>(null)
  const levelTimer = useTimer()

  const [playing, setPlaying] = useState(false)
  const [brightness, setBrightness] = useState(1)
  const [level, setLevel] = useState<LevelIndicator | null>(null)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [landscape, setLandscape] = useState(() => window.matchMedia('(orientation: landscape)').matches)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [flash, setFlashState] = useState<Flash | null>(null)
  /** The audio track playing, by its index, and the subtitle track showing (null: none). */
  const [audio, setAudio] = useState(0)
  const [subtitle, setSubtitle] = useState<string | null>(null)
  /** While the track menu is open the controls stay up, so the menu does not vanish under the press. */
  const [menuOpen, setMenuOpen] = useState(false)
  /** The end screen is up: set when the video ends, cleared when it plays again or is dismissed. */
  const { tracks, reload: reloadTracks } = useMediaTracks(mediaKind, mediaId, true)
  const { isAdmin } = useUser()
  /** The video for the subtitle search of the track menu: only administrators can use OpenSubtitles. */
  const subtitleTarget = isAdmin ? { source: 'local' as const, item_id: mediaId } : undefined
  /** The subtitle tracks known when a subtitle was saved: the one that is new after the reload is shown. */
  const knownSubtitles = useRef<Set<string> | null>(null)
  /** Where the video was when its audio track changed, to go on from there. */
  const switching = useRef<{ time: number; playing: boolean } | null>(null)
  /** The bottom bar: hidden, it must not keep the focus or take touches. */
  const controlsRef = useRef<HTMLDivElement>(null)
  /** A finger is on the progress bar: the bar stays up until it is let go. */
  const scrubbing = useRef(false)
  /** Set for a moment after a tap shows the bar (see TAP_GUARD_MS). */
  const [tapGuard, setTapGuard] = useState(false)
  const tapGuardTimer = useTimer()

  useEffect(() => {
    onEndedRef.current = onEnded
    onErrorRef.current = onError
    onProgressRef.current = onProgress
  })

  useLayoutEffect(() => {
    const slot = slotRef.current
    if (!slot) {
      return
    }
    owned.current ??= createVideo(fileUrl(mediaKind, mediaId))
    const element = owned.current
    element.className = 'local-player__video'
    slot.appendChild(element)
    videoRef.current = element
  }, [mediaKind, mediaId])

  useEffect(() => {
    const element = videoRef.current
    if (!element) {
      return
    }
    const readDuration = () => setDuration(Number.isFinite(element.duration) ? element.duration : 0)
    const readTime = () => {
      setCurrent(element.currentTime)
      onProgressRef.current?.(element.currentTime, Number.isFinite(element.duration) ? element.duration : 0)
    }
    const readVolume = () => {
      setVolume(element.volume)
      setMuted(element.muted)
    }
    const onPlay = () => setPlaying(true)
    const onPause = () => {
      setPlaying(false)
      setControlsVisible(true)
    }
    const onLoadedMetadata = () => {
      readDuration()
      const resume = switching.current
      if (resume) {
        switching.current = null
        element.currentTime = resume.time
        if (resume.playing) {
          void element.play().catch(() => undefined)
        }
      }
    }
    const onEndedEvent = () => {
      onEndedRef.current()
    }
    const onErrorEvent = () => onErrorRef.current?.()

    const listeners: [string, () => void][] = [
      ['play', onPlay],
      ['pause', onPause],
      ['timeupdate', readTime],
      ['loadedmetadata', onLoadedMetadata],
      ['durationchange', readDuration],
      ['volumechange', readVolume],
      ['ended', onEndedEvent],
      ['error', onErrorEvent],
    ]
    listeners.forEach(([name, listener]) => element.addEventListener(name, listener))
    if (element.readyState >= HTMLMediaElement.HAVE_METADATA) {
      readDuration()
      readTime()
    }
    readVolume()
    if (!element.paused) {
      onPlay()
    }
    return () => listeners.forEach(([name, listener]) => element.removeEventListener(name, listener))
  }, [])

  useWatchProgress(videoRef, mediaId)

  useEffect(() => {
    const element = videoRef.current
    if (element && tracks) {
      syncSubtitleTracks(element, subtitleSources(mediaKind, mediaId, tracks, t), subtitle)
    }
  }, [tracks, subtitle, mediaKind, mediaId, t])

  // A subtitle was saved and the tracks were read again: the new one shows at once.
  useEffect(() => {
    const known = knownSubtitles.current
    if (!known || !tracks) {
      return
    }
    const added = tracks.subtitles.find((track) => !known.has(track.id))
    if (added) {
      knownSubtitles.current = null
      setSubtitle(added.id)
    }
  }, [tracks])

  const subtitleSaved = () => {
    knownSubtitles.current = new Set(tracks?.subtitles.map((track) => track.id) ?? [])
    reloadTracks()
  }

  /** Another audio track: the file of that track, from the same second. */
  const changeAudio = (index: number) => {
    const element = videoRef.current
    if (!element || index === audio) {
      return
    }
    switching.current = { time: element.currentTime, playing: !element.paused }
    // The new file would start by itself: the resume in onLoadedMetadata decides whether it plays.
    element.autoplay = false
    element.src = fileUrl(mediaKind, mediaId, index)
    setAudio(index)
  }

  const className = 'local-player-frame local-player'
  const controlsHidden = playing && !controlsVisible && !menuOpen
  const levelGestures = fullscreen && landscape

  // A hidden bar must not keep the focus: a key would still move the progress bar.
  useEffect(() => {
    const active = document.activeElement
    if (controlsHidden && active instanceof HTMLElement && controlsRef.current?.contains(active)) {
      active.blur()
    }
  }, [controlsHidden])

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(document.fullscreenElement === frameRef.current)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    const orientation = window.matchMedia('(orientation: landscape)')
    const onOrientationChange = () => setLandscape(orientation.matches)
    orientation.addEventListener('change', onOrientationChange)
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      orientation.removeEventListener('change', onOrientationChange)
    }
  }, [])

  const showControls = () => {
    setControlsVisible(true)
    hideTimer.start(() => {
      if (!scrubbing.current) {
        setControlsVisible(false)
      }
    }, HIDE_CONTROLS_MS)
  }

  /** The finger leaves the progress bar: the bar stays up for the usual time after it. */
  const endScrub = () => {
    scrubbing.current = false
    showControls()
  }

  const hideControls = () => {
    hideTimer.clear()
    setControlsVisible(false)
  }

  const showControlsForMouse = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch') {
      showControls()
    }
  }

  const togglePlay = () => {
    const element = videoRef.current
    if (!element) {
      return
    }
    showControls()
    if (element.paused) {
      element.play().catch(() => undefined)
    } else {
      element.pause()
    }
  }

  const seek = (seconds: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = seconds
    }
  }

  const changeVolume = (value: number) => {
    if (videoRef.current) {
      videoRef.current.volume = value
      videoRef.current.muted = value === 0
    }
  }

  const toggleMute = () => {
    const element = videoRef.current
    if (!element) {
      return
    }
    if (element.muted) {
      if (element.volume === 0) {
        element.volume = 0.5
      }
      element.muted = false
    } else {
      element.muted = true
    }
  }


  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      screen.orientation?.unlock?.()
      document.exitFullscreen().catch(() => undefined)
    } else if (frameRef.current?.requestFullscreen) {
      frameRef.current
        .requestFullscreen()
        .then(() => screen.orientation?.lock?.('landscape'))
        .catch(() => undefined)
    } else {
      const element = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
      element?.webkitEnterFullscreen?.()
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLInputElement) {
      return
    }
    // The keys of a dropdown's list (the language of the subtitle search) move in the list.
    if (event.target instanceof HTMLElement && event.target.closest('[role="listbox"]')) {
      return
    }
    const element = videoRef.current
    if (!element) {
      return
    }
    switch (event.key) {
      case ' ':
      case 'k':
        togglePlay()
        break
      case 'ArrowLeft':
        seek(Math.max(0, element.currentTime - SEEK_STEP))
        break
      case 'ArrowRight':
        seek(Math.min(duration, element.currentTime + SEEK_STEP))
        break
      case 'm':
        toggleMute()
        break
      case 'f':
        toggleFullscreen()
        break
      default:
        return
    }
    event.preventDefault()
  }

  const setFlash = (next: Flash | null) => {
    flashTimer.clear()
    setFlashState(next)
  }

  const flashBriefly = (next: Flash) => {
    setFlash(next)
    flashTimer.start(() => setFlashState(null), FLASH_MS)
  }

  const showLevelBriefly = () => {
    levelTimer.start(() => setLevel(null), LEVEL_MS)
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    touchInput.current = event.pointerType === 'touch'
    if (!touchInput.current) {
      return
    }
    pressStart.current = { x: event.clientX, y: event.clientY }
    pressing.current = true
    if (levelGestures && frameRef.current) {
      const rect = frameRef.current.getBoundingClientRect()
      const onLeft = event.clientX - rect.left < rect.width / 2
      levelTimer.clear()
      setLevel(null)
      sideDrag.current = onLeft
        ? { kind: 'brightness', startX: event.clientX, startY: event.clientY, startValue: brightness, axis: 'undecided' }
        : { kind: 'volume', startX: event.clientX, startY: event.clientY, startValue: muted ? 0 : volume, axis: 'undecided' }
    }
    pressTimer.start(() => {
      boosting.current = true
      if (videoRef.current) {
        videoRef.current.playbackRate = HOLD_RATE
      }
      setFlash({ side: 'center', kind: 'speed' })
    }, LONG_PRESS_MS)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!touchInput.current || !pressing.current || boosting.current) {
      return
    }
    const dx = event.clientX - pressStart.current.x
    const dy = event.clientY - pressStart.current.y
    if (Math.hypot(dx, dy) > TAP_SLOP_PX) {
      pressTimer.clear()
    }
    const levelDrag = sideDrag.current
    if (levelDrag) {
      if (levelDrag.axis === 'none') {
        return
      }
      if (levelDrag.axis === 'undecided') {
        if (Math.hypot(dx, dy) <= TAP_SLOP_PX) {
          return
        }
        if (!(Math.abs(dy) > Math.abs(dx) * 1.5)) {
          levelDrag.axis = 'none'
          return
        }
        levelDrag.axis = 'level'
      }
      const height = frameRef.current?.getBoundingClientRect().height ?? 1
      const change = (levelDrag.startY - event.clientY) / (height * LEVEL_DRAG_FRACTION)
      if (levelDrag.kind === 'brightness') {
        const next = clamp(levelDrag.startValue + change * (BRIGHTNESS_MAX - BRIGHTNESS_MIN), BRIGHTNESS_MIN, BRIGHTNESS_MAX)
        setBrightness(next)
        setLevel({ kind: 'brightness', percent: Math.round(next * 100) })
      } else {
        const next = clamp(levelDrag.startValue + change, 0, 1)
        changeVolume(next)
        setLevel({ kind: 'volume', percent: Math.round(next * 100) })
      }
    }
  }

  const endPress = () => {
    pressing.current = false
    sideDrag.current = null
    pressTimer.clear()
    if (boosting.current) {
      boosting.current = false
      if (videoRef.current) {
        videoRef.current.playbackRate = 1
      }
      setFlash(null)
    }
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!touchInput.current) {
      return
    }
    const wasHold = boosting.current
    const levelDrag = sideDrag.current
    endPress()
    if (levelDrag?.axis === 'level') {
      showLevelBriefly()
      return
    }
    const element = videoRef.current
    const frame = frameRef.current
    const dx = event.clientX - pressStart.current.x
    const dy = event.clientY - pressStart.current.y
    const moved = Math.hypot(dx, dy)
    if (wasHold || moved > TAP_SLOP_PX || !element || !frame) {
      return
    }

    if (Date.now() - lastTapTime.current < DOUBLE_TAP_MS) {
      lastTapTime.current = 0
      const rect = frame.getBoundingClientRect()
      const side = event.clientX - rect.left > rect.width / 2 ? 'right' : 'left'
      const previous = flash?.kind === 'seek' && flash.side === side ? Math.abs(flash.seconds) : 0
      const total = previous + DOUBLE_TAP_SEEK
      const target = element.currentTime + (side === 'right' ? total : -total)
      seek(Math.min(Math.max(0, target), duration || target))
      flashBriefly({ side, kind: 'seek', seconds: side === 'right' ? total : -total })
    } else {
      lastTapTime.current = Date.now()
      if (controlsVisible) {
        hideControls()
      } else {
        showControls()
        // The browser's click for this tap comes after the bar has appeared under the finger, and
        // would land on the progress bar and seek. For a moment the bar takes no pointer instead.
        setTapGuard(true)
        tapGuardTimer.start(() => setTapGuard(false), TAP_GUARD_MS)
      }
    }
  }

  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  const progress = duration > 0 ? (current / duration) * 100 : 0

  return (
    <div
      ref={frameRef}
      className={className}
      style={{ '--player-brightness': brightness } as CSSProperties}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerMove={showControlsForMouse}
      onPointerDown={showControlsForMouse}
    >
      {/* Holds the <video>, which is added from code (see above). The touches on the video reach
          this box, so the gestures are handled here. */}
      <div
        ref={slotRef}
        className="local-player__slot"
        role="presentation"
        onClick={() => {
          // Touch taps are handled by the pointer events, so the click that follows does nothing.
          if (!touchInput.current) {
            togglePlay()
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={endPress}
        onContextMenu={(event) => {
          // A long press on a touch screen would open the browser menu over the video.
          if (touchInput.current) {
            event.preventDefault()
          }
        }}
      />

      <LocalPlayerOverlays flash={flash} level={level} volumeIcon={VolumeIcon} />

      <LocalPlayerControls
          controlsRef={controlsRef}
          hidden={controlsHidden}
          guarded={tapGuard}
          playing={playing}
          muted={muted}
          volume={volume}
          current={current}
          duration={duration}
          progress={progress}
          fullscreen={fullscreen}
          tracks={tracks}
          audio={audio}
          subtitle={subtitle}
          volumeIcon={VolumeIcon}
          onSeek={seek}
          onVolume={changeVolume}
          onToggleMute={toggleMute}
          onTogglePlay={togglePlay}
          onToggleFullscreen={toggleFullscreen}
          onScrubStart={() => {
            scrubbing.current = true
            showControls()
          }}
          onScrubEnd={endScrub}
          onAudio={changeAudio}
          onSubtitle={setSubtitle}
          subtitleTarget={subtitleTarget}
          onSubtitleSaved={subtitleSaved}
          onMenuOpen={setMenuOpen}
        />
    </div>
  )
}

export default LocalPlayer