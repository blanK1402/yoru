import { ArrowLeft, Clapperboard, ListX, Pause, Play, RotateCcw, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'

import { useFitRows } from '../hooks/useFitRows'
import { useRunAction } from '../hooks/useRunAction'
import { isActiveItem, type AnimeQueue, type Optimistic } from '../hooks/useAnimeQueue'
import { usePreferences } from '../preferences/usePreferences'
import {
  cancelAnimeItem,
  clearAnimeQueue,
  discardAnimeItems,
  pauseAllAnimeItems,
  pauseAnimeItem,
  resumeAllAnimeItems,
  resumeAnimeItem,
  retryAllAnimeItems,
  retryAnimeItem,
  type AnimeItem,
} from '../services/anime'
import { joinDot } from '../utils/joinDot'
import ConfirmDialog from './ConfirmDialog'
import IconButton from './IconButton'
import Pager from './Pager'
import StatusMessage from './StatusMessage'
import { useToast } from '../context/useToast'
import EpisodeRow from './animeDownloads/EpisodeRow'
import FolderRow from './animeDownloads/FolderRow'
import { groupSizeText, groupsOf, isFailedItem, isPausable, type Group } from './animeDownloads/queueGroups'
import './AnimeDownloadsCard.css'

const ROWS_MIN = 1
const ROWS_MAX = 30

function clampPage(page: number, pages: number): number {
  return Math.min(Math.max(page, 1), Math.max(pages, 1))
}

/**
 * The right card of the anime page: the downloads, one row per anime like a folder. A row opens
 * that anime: one row per episode, downloading, waiting or paused (or done, or failed), with an
 * arrow back to the list. The head holds the actions for what is shown: the whole queue, or the
 * open anime. The rows are paged to fit the window.
 */
function AnimeDownloadsCard({ queue }: { queue: AnimeQueue }) {
  const { t, language } = usePreferences()
  const { items, busy, loading, failed: loadFailed, refresh, act, many } = queue
  const listRef = useRef<HTMLUListElement>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [listPage, setListPage] = useState(1)
  const [episodePage, setEpisodePage] = useState(1)
  const toast = useToast()
  const [confirmClear, setConfirmClear] = useState(false)
  /** The anime waiting for the answer to "take it out of the list", when it still has active episodes. */
  const [confirmRemove, setConfirmRemove] = useState<Group | null>(null)

  const groups = groupsOf(items)
  // An anime whose episodes have all left the list closes by itself.
  const open = groups.find((group) => group.key === openKey) ?? null
  const rows = useFitRows(listRef, ROWS_MIN, ROWS_MAX, [open?.key, groups.length, open?.items.length, loading])

  const shown = open ? open.items : groups
  const pages = Math.max(1, Math.ceil(shown.length / rows))
  const page = clampPage(open ? episodePage : listPage, pages)
  const setPage = open ? setEpisodePage : setListPage
  const start = (page - 1) * rows

  const scope = open ? open.items : items
  const active = scope.filter(isActiveItem)
  const pausable = scope.filter(isPausable)
  const paused = scope.filter((item) => item.status === 'paused')
  const failedItems = scope.filter(isFailedItem)
  const doneItems = scope.filter((item) => item.status === 'done')

  /** Runs an action on the queue. A failure is a toast; so is the success when `done` gives its text. */
  const runAction = useRunAction('anime.actionFailed')
  const run = (action: () => Promise<unknown>, done?: string, optimistic?: Optimistic, busyIds?: string[]) =>
    runAction(() => act(action, optimistic, busyIds), done)

  /** Runs an action on several episodes; if some fail, a toast says how many. */
  const runMany = async (ids: string[], action: (id: string) => Promise<unknown>, status?: AnimeItem['status']) => {
    const failures = await many(ids, action, status)
    if (failures > 0) {
      toast.error(t('common.someFailed', { failed: failures, total: ids.length }))
    }
  }

  /** Stops an anime's active episodes and takes all of its episodes out of the list. */
  const removeGroup = async (group: Group) => {
    setConfirmRemove(null)
    const activeIds = group.items.filter(isActiveItem).map((item) => item.id)
    const failures = await many(activeIds, cancelAnimeItem)
    let discarded = true
    try {
      const ids = group.items.map((item) => item.id)
      await act(() => discardAnimeItems(ids), undefined, ids)
    } catch {
      discarded = false
    }
    if (failures > 0 || !discarded) {
      toast.error(t('anime.actionFailed'))
    } else {
      toast.success(t('anime.groupRemoved', { title: group.title }))
    }
    if (openKey === group.key) {
      setOpenKey(null)
    }
  }

  /** Takes an anime out of the list, after asking. */
  const askRemove = (group: Group) => setConfirmRemove(group)

  const openGroup = (key: string) => {
    setOpenKey(key)
    setEpisodePage(1)
  }

  const summary = (() => {
    if (open) {
      return groupSizeText(open, t, language)
    }
    const running = items.filter((item) => item.status === 'running').length
    return joinDot([
      running > 0 && t('anime.summaryRunning', { count: running }),
      active.length - running > 0 && t('anime.summaryWaiting', { count: active.length - running }),
      failedItems.length > 0 && t('anime.summaryFailed', { count: failedItems.length }),
      doneItems.length > 0 && t('anime.summaryDone', { count: doneItems.length }),
    ])
  })()

  return (
    <section className="subtitles-card anime-downloads" aria-labelledby="anime-downloads-title">
      <header className="anime-downloads__head">
        {open && (
          <IconButton size="sm" label={t('anime.backToDownloads')} onClick={() => setOpenKey(null)}>
            <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        )}
        {open && (
          <span className="anime-row__cover anime-downloads__cover">
            {open.cover ? <img src={open.cover} alt="" /> : <Clapperboard size={16} strokeWidth={1.5} aria-hidden="true" />}
          </span>
        )}
        <div className="anime-downloads__heading">
          <h2 id="anime-downloads-title" className="anime-downloads__title">
            {open ? open.title : t('anime.queueTitle')}
          </h2>
          {summary && <p className="anime-downloads__summary">{summary}</p>}
        </div>
        <span className="anime-downloads__actions">
          {pausable.length > 0 && (
            <IconButton
              size="sm"
              label={open ? t('anime.pauseGroup', { title: open.title }) : t('anime.pauseAll')}
              loading={scope.some((item) => busy(item.id))}
              onClick={() =>
                open
                  ? runMany(pausable.map((item) => item.id), pauseAnimeItem, 'paused')
                  : run(pauseAllAnimeItems, undefined, { ids: pausable.map((item) => item.id), status: 'paused' })
              }
            >
              <Pause size={16} strokeWidth={2} aria-hidden="true" />
            </IconButton>
          )}
          {paused.length > 0 && (
            <IconButton
              size="sm"
              label={open ? t('anime.resumeGroup', { title: open.title }) : t('anime.resumeAll')}
              loading={scope.some((item) => busy(item.id))}
              onClick={() =>
                open
                  ? runMany(paused.map((item) => item.id), resumeAnimeItem, 'queued')
                  : run(resumeAllAnimeItems, undefined, { ids: paused.map((item) => item.id), status: 'queued' })
              }
            >
              <Play size={16} strokeWidth={2} aria-hidden="true" />
            </IconButton>
          )}
          {failedItems.length > 0 && (
            <IconButton
              size="sm"
              label={open ? t('anime.retryGroup', { title: open.title }) : t('anime.retryAll')}
              loading={failedItems.some((item) => busy(item.id))}
              onClick={() =>
                open
                  ? runMany(failedItems.map((item) => item.id), retryAnimeItem)
                  : run(retryAllAnimeItems, undefined, undefined, failedItems.map((item) => item.id))
              }
            >
              <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />
            </IconButton>
          )}
          {!open && doneItems.length > 0 && (
            <IconButton
              size="sm"
              label={t('anime.clearDone')}
              loading={doneItems.some((item) => busy(item.id))}
              onClick={() => {
                const ids = doneItems.map((item) => item.id)
                void run(() => discardAnimeItems(ids), undefined, undefined, ids)
              }}
            >
              <ListX size={16} strokeWidth={2} aria-hidden="true" />
            </IconButton>
          )}
          {open ? (
            <IconButton
              size="sm"
              danger
              label={t('anime.removeGroup', { title: open.title })}
              loading={open.items.some((item) => busy(item.id))}
              onClick={() => askRemove(open)}
            >
              <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
            </IconButton>
          ) : (
            active.length > 0 && (
              <IconButton
                size="sm"
                danger
                label={t('anime.clearQueue')}
                loading={active.some((item) => busy(item.id))}
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </IconButton>
            )
          )}
        </span>
      </header>

      {loading ? null : loadFailed && items.length === 0 ? (
        <StatusMessage error onRetry={refresh}>
          {t('anime.downloadsFailed')}
        </StatusMessage>
      ) : groups.length === 0 ? (
        <div className="subtitles-placeholder">
          <Clapperboard size={36} strokeWidth={1.5} aria-hidden="true" />
          <p>{t('anime.queueEmpty')}</p>
        </div>
      ) : (
        <>
          <ul className={open ? 'anime-downloads__episodes' : 'subtitles-list'} ref={listRef}>
            {open
              ? open.items.slice(start, start + rows).map((item) => <EpisodeRow key={item.id} item={item} run={run} busy={busy(item.id)} />)
              : groups.slice(start, start + rows).map((group) => (
                  <FolderRow
                    key={group.key}
                    group={group}
                    onOpen={() => openGroup(group.key)}
                    busy={group.items.some((item) => busy(item.id))}
                    onPause={() => runMany(group.items.filter(isPausable).map((item) => item.id), pauseAnimeItem, 'paused')}
                    onResume={() => runMany(group.items.filter((item) => item.status === 'paused').map((item) => item.id), resumeAnimeItem, 'queued')}
                    onRemove={() => askRemove(group)}
                  />
                ))}
          </ul>
          <Pager page={page} pages={pages} onChange={setPage} />
        </>
      )}

      <ConfirmDialog
        open={confirmClear}
        title={t('anime.clearQueueTitle')}
        message={t('anime.clearQueueConfirm', { count: items.filter(isActiveItem).length })}
        confirmLabel={t('anime.clearQueue')}
        danger
        onConfirm={async () => {
          setConfirmClear(false)
          await run(clearAnimeQueue, t('anime.queueCleared'), undefined, active.map((item) => item.id))
        }}
        onCancel={() => setConfirmClear(false)}
      />

      <ConfirmDialog
        open={confirmRemove !== null}
        title={t('anime.removeGroupTitle')}
        message={
          confirmRemove && confirmRemove.items.some(isActiveItem)
            ? t('anime.removeGroupConfirm', {
                title: confirmRemove.title,
                count: confirmRemove.items.filter(isActiveItem).length,
              })
            : t('anime.removeGroupConfirmIdle', { title: confirmRemove?.title ?? '' })
        }
        confirmLabel={t('anime.removeGroupConfirmLabel')}
        danger
        onConfirm={() => confirmRemove && removeGroup(confirmRemove)}
        onCancel={() => setConfirmRemove(null)}
      />
    </section>
  )
}

export default AnimeDownloadsCard
