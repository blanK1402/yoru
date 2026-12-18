import { Info, Pause, Play, RotateCcw, X } from 'lucide-react'

import { isActiveItem, type Optimistic } from '../../hooks/useAnimeQueue'
import { usePreferences } from '../../preferences/usePreferences'
import {
  cancelAnimeItem,
  discardAnimeItems,
  pauseAnimeItem,
  resumeAnimeItem,
  retryAnimeItem,
  type AnimeItem,
} from '../../services/anime'
import { episodeTag } from '../../utils/episodeTag'
import IconButton from '../IconButton'
import ProgressBar from '../ProgressBar'
import VideoStatusBadge from '../VideoStatusBadge'
import { badgeOf, episodeDetail, isCancelled, isFailedItem } from './queueGroups'

interface EpisodeRowProps {
  item: AnimeItem
  run: (action: () => Promise<unknown>, done?: string, optimistic?: Optimistic, busyIds?: string[]) => void
  /** An action on this episode is still being answered. */
  busy: boolean
}

/** One episode of the open anime: its number, its state, its progress while it downloads, and
 *  the actions that fit its state. */
function EpisodeRow({ item, run, busy }: EpisodeRowProps) {
  const { t, language } = usePreferences()
  const label = t('anime.episodeNumber', { number: item.number })
  const name = `${item.title} · ${label}`
  const cancelled = isCancelled(item)
  const showProgress = item.status === 'running' || (item.status === 'paused' && item.stage !== null)
  const indeterminate = item.status === 'running' && (item.stage === 'resolving' || item.stage === null)
  const detail = episodeDetail(item, t, language)

  return (
    <li className={`anime-episode anime-episode--${cancelled ? 'cancelled' : item.status}`}>
      <span className="anime-episode__code">{episodeTag(item.number)}</span>
      <span className="anime-episode__main">
        <span className="anime-episode__line">
          <span className="anime-episode__name">{label}</span>
          <VideoStatusBadge status={badgeOf(item)} label={cancelled ? t('anime.status.cancelled') : undefined} />
        </span>
        {showProgress && <ProgressBar percent={indeterminate ? null : Math.min(100, Math.round(item.percent))} />}
        {detail && <span className="anime-downloads__size">{detail}</span>}
        {isFailedItem(item) && !cancelled && item.message && <span className="anime-episode__error">{item.message}</span>}
        {item.note && (
          <span className="anime-episode__note">
            <Info size={13} strokeWidth={2} aria-hidden="true" />
            {item.note}
          </span>
        )}
      </span>
      <span className="anime-downloads__actions">
        {(item.status === 'queued' || item.status === 'running') && (
          <IconButton
            size="sm"
            label={t('downloads.pause', { title: name })}
            loading={busy}
            onClick={() => run(() => pauseAnimeItem(item.id), undefined, { ids: [item.id], status: 'paused' })}
          >
            <Pause size={16} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        )}
        {item.status === 'paused' && (
          <IconButton
            size="sm"
            label={t('downloads.resume', { title: name })}
            loading={busy}
            onClick={() => run(() => resumeAnimeItem(item.id), undefined, { ids: [item.id], status: 'queued' })}
          >
            <Play size={16} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        )}
        {isFailedItem(item) && (
          <IconButton
            size="sm"
            label={t('downloads.retry', { title: name })}
            loading={busy}
            onClick={() => run(() => retryAnimeItem(item.id), undefined, undefined, [item.id])}
          >
            <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        )}
        {/* An active episode is cancelled; one that is over is only taken out of the list. */}
        <IconButton
          size="sm"
          danger={isActiveItem(item)}
          label={t(isActiveItem(item) ? 'anime.removeItem' : 'anime.discardItem', { title: name })}
          loading={busy}
          onClick={() =>
            run(() => (isActiveItem(item) ? cancelAnimeItem(item.id) : discardAnimeItems([item.id])), undefined, undefined, [item.id])
          }
        >
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
      </span>
    </li>
  )
}

export default EpisodeRow
