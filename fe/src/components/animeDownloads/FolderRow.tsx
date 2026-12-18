import { Clapperboard, Pause, Play, Trash2 } from 'lucide-react'

import { usePreferences } from '../../preferences/usePreferences'
import type { AnimeItem } from '../../services/anime'
import { joinDot } from '../../utils/joinDot'
import IconButton from '../IconButton'
import ProgressBar from '../ProgressBar'
import { groupSizeText, isFailedItem, isPausable, progressOf, type Group } from './queueGroups'

interface FolderRowProps {
  group: Group
  onOpen: () => void
  /** An action on one of its episodes is still being answered. */
  busy: boolean
  onPause: () => void
  onResume: () => void
  onRemove: () => void
}

/** One anime of the downloads, like a folder: its cover, the bytes and percent of all its
 *  episodes, and how many are downloading, waiting and paused. Beside it, the actions for all of
 *  its episodes: pause or resume, cancel what is left, and take it out of the list. */
function FolderRow({ group, onOpen, busy, onPause, onResume, onRemove }: FolderRowProps) {
  const { t, language } = usePreferences()
  const { percent } = progressOf(group)
  const canPause = group.items.some(isPausable)
  const canResume = !canPause && group.items.some((item) => item.status === 'paused')
  const count = (status: AnimeItem['status']) => group.items.filter((item) => item.status === status).length
  const failed = group.items.filter(isFailedItem).length
  const states = joinDot([
    count('running') > 0 && t('anime.summaryRunning', { count: count('running') }),
    count('queued') > 0 && t('anime.summaryWaiting', { count: count('queued') }),
    count('paused') > 0 && t('anime.summaryPaused', { count: count('paused') }),
    failed > 0 && t('anime.summaryFailed', { count: failed }),
    count('done') > 0 && t('anime.summaryDone', { count: count('done') }),
  ])

  return (
    <li className="anime-folder">
      <button
        type="button"
        className="subtitles-list__item anime-row"
        onClick={onOpen}
        aria-label={t('anime.openGroup', { title: group.title })}
      >
        <span className="anime-row__cover">
          {group.cover ? <img src={group.cover} alt="" /> : <Clapperboard size={18} strokeWidth={1.5} aria-hidden="true" />}
        </span>
        <span className="anime-row__text">
          <span className="subtitles-list__title">{group.title}</span>
          <ProgressBar percent={percent} />
          <span className="anime-downloads__size">{groupSizeText(group, t, language)}</span>
          {states && <span className="subtitles-list__meta">{states}</span>}
        </span>
      </button>
      <span className="anime-folder__actions">
        {canPause && (
          <IconButton size="sm" label={t('anime.pauseGroup', { title: group.title })} loading={busy} onClick={onPause}>
            <Pause size={16} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        )}
        {canResume && (
          <IconButton size="sm" label={t('anime.resumeGroup', { title: group.title })} loading={busy} onClick={onResume}>
            <Play size={16} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        )}
        <IconButton size="sm" danger label={t('anime.removeGroup', { title: group.title })} loading={busy} onClick={onRemove}>
          <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
      </span>
    </li>
  )
}

export default FolderRow
