import { Check, Download, LoaderCircle, Play } from 'lucide-react'
import { Link } from 'react-router'

import Thumbnail from '../../components/Thumbnail'
import { usePreferences } from '../../preferences/usePreferences'
import type { AnimeItem } from '../../services/anime'
import { episodeUrl, type AnimeLibraryEpisode } from '../../services/animeLibrary'
import { localThumbnailUrl } from '../../services/localMedia'
import { SeenBar } from './AnimeParts'
import { episodeLabel, minutesOf } from './animeShared'

/** reanime's air date (`2023-09-29`) in the user's language; the text as it came when it is not a date. */
function airDate(value: string, language: string): string {
  const parsed = Date.parse(value)
  return Number.isNaN(parsed)
    ? value
    : new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', year: 'numeric' }).format(parsed)
}

interface EpisodeRowProps {
  episode: AnimeLibraryEpisode
  /** The episode the user carries on with: its title takes the accent colour. */
  next: boolean
  /** The episode playing now, on the player's page. */
  current?: boolean
  /** Its download, while it is coming. */
  download?: AnimeItem
  /** The list beside the player: the frame on the left and the text on its right. */
  compact?: boolean
  /** Asks to download this episode, when it is not on the PC (who manages the downloads). */
  onDownload?: (episode: AnimeLibraryEpisode) => void
}

/** What the card says of its state: watched, time left, or why it cannot play. */
function useStateText() {
  const { t } = usePreferences()
  return (episode: AnimeLibraryEpisode, download?: AnimeItem): string | null => {
    if (download) {
      return download.status === 'running'
        ? t('animeSeries.downloadingPercent', { percent: Math.round(download.percent) })
        : download.status === 'paused'
          ? t('animeSeries.downloadPaused')
          : t('animeSeries.downloadQueued')
    }
    if (episode.status === 'missing') return t('animeSeries.missing')
    if (episode.status === 'pending') return t('animeSeries.reading')
    if (episode.status === 'failed') return t('animeSeries.unreadable')
    if (episode.watched) return t('animeSeries.watched')
    if (episode.position > 0 && episode.duration > 0) {
      return t('animeLibrary.minutesLeft', { count: minutesOf(episode.duration - episode.position) })
    }
    return null
  }
}

/**
 * One episode as a Crunchyroll card: its 16:9 frame with the length in a corner and a line of how
 * much was seen, then `E5 - Its title` and its state. On the series page the cards make a grid (a
 * list on phones); beside the player they are a list.
 */
export function EpisodeRow({ episode, next, current = false, download, compact = false, onDownload }: EpisodeRowProps) {
  const { t, language } = usePreferences()
  const stateOf = useStateText()
  const playable = episode.status === 'ready' && episode.id !== null
  const seen = episode.watched ? 1 : episode.duration > 0 ? episode.position / episode.duration : 0
  const state = stateOf(episode, download)
  const canDownload = onDownload !== undefined && episode.status === 'missing' && !download
  const classes = [
    'anime-ep',
    `anime-ep--${episode.status}`,
    next ? 'anime-ep--next' : '',
    current ? 'anime-ep--current' : '',
    episode.watched ? 'anime-ep--watched' : '',
    compact ? 'anime-ep--compact' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const body = (
    <>
      <span className="anime-ep__frame">
        {playable && episode.id !== null ? (
          <Thumbnail src={localThumbnailUrl(episode.id)} alt="" className="anime-ep__image" />
        ) : (
          <span className="anime-ep__image anime-ep__image--blank" />
        )}
        {playable && !current && (
          <span className="anime-ep__play" aria-hidden="true">
            <Play size={28} fill="currentColor" />
          </span>
        )}
        {current && <span className="anime-ep__now">{t('animeSeries.playingNow')}</span>}
        {!current && episode.duration > 0 && (
          <span className="anime-ep__length">{t('animeSeries.minutes', { count: minutesOf(episode.duration) })}</span>
        )}
        <SeenBar fraction={seen} />
        {/* Only on a missing episode, whose card is not a link: a button may sit in it. */}
        {canDownload && (
          <button
            type="button"
            className="anime-ep__download"
            aria-label={t('animeSeries.downloadEpisode')}
            onClick={() => onDownload(episode)}
          >
            <Download size={16} strokeWidth={2} aria-hidden="true" />
            <span className="anime-ep__download-label">{t('animeSeries.downloadEpisode')}</span>
          </button>
        )}
      </span>
      <span className="anime-ep__text">
        <span className="anime-ep__title">{episodeLabel(episode.number, episode.title, t)}</span>
        <span className="anime-ep__meta">
          {episode.is_new && <span className="anime-badge">{t('animeSeries.new')}</span>}
          {episode.filler && <span className="anime-tag">{t('animeSeries.filler')}</span>}
          {!compact && episode.aired && <span>{airDate(episode.aired, language)}</span>}
        </span>
        {state && (
          <span className="anime-ep__state">
            {episode.watched && !download && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
            {download?.status === 'running' && <LoaderCircle size={14} className="anime-spin" aria-hidden="true" />}
            {state}
          </span>
        )}
      </span>
    </>
  )

  return (
    <li className={classes}>
      {playable && episode.id !== null && !current ? (
        <Link to={episodeUrl(episode.id)} className="anime-ep__row">
          {body}
        </Link>
      ) : (
        <div className="anime-ep__row" aria-current={current ? 'true' : undefined}>
          {body}
        </div>
      )}
    </li>
  )
}
