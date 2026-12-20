import { Clapperboard, Download, Play, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import AnimeDownloadDialog from '../components/AnimeDownloadDialog'
import ActionMenu, { type MenuAction } from '../components/ActionMenu'
import '../components/Button.css'
import ConfirmDialog from '../components/ConfirmDialog'
import EmptyState from '../components/EmptyState'
import Select from '../components/Select'
import StatusMessage from '../components/StatusMessage'
import { useUser } from '../context/useUser'
import { useAnimeQueue } from '../hooks/useAnimeQueue'
import { useApiResource } from '../hooks/useApiResource'
import { usePolling } from '../hooks/usePolling'
import { usePreferences } from '../preferences/usePreferences'
import type { AnimeItem } from '../services/anime'
import { errorReason } from '../services/api'
import {
  ANIME_PATH,
  episodeCode,
  episodeUrl,
  removeSeries,
  seriesPath,
  type AnimeLibraryEpisode,
  type AnimeSeries,
} from '../services/animeLibrary'
import { PENDING_POLL_MS } from '../services/localMedia'
import { AnimeBanner } from './anime/AnimeParts'
import { activeDownloads, genreLabel, hitOf } from './anime/animeShared'
import { EpisodeRow } from './anime/EpisodeList'
import './anime/anime.css'
import './AnimeSeriesPage.css'
import NotFoundPage from './NotFoundPage'
import { useToast } from '../context/useToast'

/** The first episode to play when nothing was played: the first one ready, in order. */
function firstReady(episodes: AnimeLibraryEpisode[]): AnimeLibraryEpisode | null {
  return episodes.find((episode) => episode.status === 'ready' && episode.id !== null) ?? null
}

/** The orders of a season's episodes, as Crunchyroll offers them. */
const EPISODE_SORTS = ['oldest', 'newest'] as const
type EpisodeSort = (typeof EPISODE_SORTS)[number]

/**
 * A series, `/series/:seriesId`, laid out as Crunchyroll's series page: the banner with its poster,
 * its facts, the one button that carries on where the user left it (the rest in a ⋮ menu), how much
 * is seen and its synopsis; then its episodes as 16:9 cards, with the season and the order in
 * dropdowns. Episodes reanime lists that are not on disk are shown dimmed, with their download
 * while it comes. An administrator downloads more episodes and takes the series out from the menu.
 */
function AnimeSeriesPage() {
  const { t, language } = usePreferences()
  const navigate = useNavigate()
  const { isAdmin } = useUser()
  const numbers = new Intl.NumberFormat(language)
  const seriesId = Number(useParams().seriesId)
  const valid = Number.isInteger(seriesId) && seriesId > 0
  const resource = useApiResource<AnimeSeries>(valid ? seriesPath(seriesId) : null)
  const queue = useAnimeQueue(isAdmin)
  const series = resource.data
  const [season, setSeason] = useState<string | null>(null)
  const [readMore, setReadMore] = useState(false)
  const [order, setOrder] = useState<EpisodeSort>('oldest')
  const [downloadOpen, setDownloadOpen] = useState(false)
  /** The episode whose row asked to download: the dialog opens with it picked. */
  const [downloadEpisode, setDownloadEpisode] = useState<number | undefined>(undefined)
  const [removeOpen, setRemoveOpen] = useState(false)
  const toast = useToast()

  const { reload } = resource
  const reading = series?.episodes.some((episode) => episode.status === 'pending') ?? false
  usePolling(reload, PENDING_POLL_MS, reading)

  // This series' episodes in the download queue, by number. One that finishes joins the list.
  const animeId = series?.anime_id ?? null
  const coming = useMemo(
    () => (animeId ? (activeDownloads(queue.items).get(animeId) ?? []) : []),
    [queue.items, animeId],
  )
  const comingByNumber = useMemo(() => new Map<number, AnimeItem>(coming.map((item) => [item.number, item])), [coming])
  const lastComing = useRef(coming.length)
  useEffect(() => {
    if (coming.length < lastComing.current) reload()
    lastComing.current = coming.length
  }, [coming.length, reload])

  if (!valid || resource.notFound) {
    return <NotFoundPage />
  }
  if (resource.error) {
    return (
      <StatusMessage error role="alert" onRetry={reload}>
        {t('animeSeries.loadFailed')}
      </StatusMessage>
    )
  }
  if (!series) {
    return null
  }

  const seasons = series.seasons.length > 0 ? series.seasons : ['']
  // The season shown: the one picked, else the one of the episode to carry on with, else the first.
  const resumeSeason = series.resume?.directory
  const shownSeason =
    season !== null && seasons.includes(season)
      ? season
      : resumeSeason !== undefined && seasons.includes(resumeSeason)
        ? resumeSeason
        : seasons[0]
  const inSeason = series.episodes.filter((episode) => episode.directory === shownSeason)
  const episodes = order === 'newest' ? [...inSeason].reverse() : inSeason
  const resume = series.resume
  const first = firstReady(series.episodes)
  const finished = series.episode_count > 0 && series.watched_count >= series.episode_count
  const hit = hitOf(series)
  const owned = new Set(
    series.episodes
      .filter((episode) => episode.directory === '' && episode.status !== 'missing' && episode.number !== null)
      .map((episode) => episode.number as number),
  )
  const missing = series.episodes.filter((episode) => episode.status === 'missing').length

  let play: { to: string; label: string } | null = null
  if (resume) {
    play = {
      to: episodeUrl(resume.video_id),
      label:
        resume.position > 0
          ? t('animeSeries.continueEpisode', { code: episodeCode(resume.number) })
          : t('animeSeries.playEpisode', { code: episodeCode(resume.number) }),
    }
  } else if (first?.id) {
    play = { to: episodeUrl(first.id), label: finished ? t('animeSeries.watchAgain') : t('animeSeries.start') }
  }

  const facts = [
    series.year ? String(series.year) : null,
    series.format,
    series.total_episodes && series.total_episodes > series.episode_count
      ? t('animeLibrary.cardEpisodesOf', {
          count: numbers.format(series.episode_count),
          total: numbers.format(series.total_episodes),
        })
      : t('animeLibrary.cardEpisodes', { count: numbers.format(series.episode_count) }),
  ].filter((fact): fact is string => Boolean(fact))

  const remove = async () => {
    setRemoveOpen(false)
    try {
      await removeSeries(series.id)
      navigate(ANIME_PATH)
      toast.success(t('animeSeries.removed', { title: series.title }))
    } catch (reason) {
      toast.error(errorReason(reason) ?? t('animeSeries.removeFailed'))
    }
  }

  // The less used actions, in the ⋮ menu beside the play button (administrators).
  const menu: MenuAction[] = isAdmin
    ? [
        ...(hit
          ? [
              {
                label:
                  missing > 0
                    ? t('animeSeries.downloadMissing', { count: numbers.format(missing) })
                    : t('animeSeries.downloadMore'),
                icon: <Download size={16} aria-hidden="true" />,
                onSelect: () => setDownloadOpen(true),
              },
            ]
          : []),
        {
          label: t('animeSeries.remove'),
          icon: <Trash2 size={16} aria-hidden="true" />,
          danger: true,
          onSelect: () => setRemoveOpen(true),
        },
      ]
    : []

  const seasonName = (name: string) => (name === '' ? t('animeSeries.seasonMain') : (name.split('/').pop() ?? name))

  return (
    <div className="anime-scope anime-series">
      <AnimeBanner
        seriesId={series.id}
        plainTitle={series.title}
        hasPoster={series.has_poster}
        title={series.title}
        kicker={series.airing ? t('animeSeries.airing') : undefined}
        level="h1"
        withPoster
      >
        {series.native_title && series.native_title !== series.title && (
          <p className="anime-series__native">{series.native_title}</p>
        )}
        <p className="anime-banner__meta">
          {facts.map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
        </p>
        {series.genres.length > 0 && (
          <ul className="anime-series__genres">
            {series.genres.map((genre) => (
              <li key={genre}>{genreLabel(genre, t)}</li>
            ))}
          </ul>
        )}
        <div className="anime-banner__actions">
          {play && (
            <Link to={play.to} className="button button--primary button--lg">
              <Play size={18} fill="currentColor" aria-hidden="true" />
              {play.label}
            </Link>
          )}
          <ActionMenu label={t('animeLibrary.moreActions')} size="lg" align="start" actions={menu} />
        </div>
        {series.episode_count > 0 && (
          <div className="anime-banner__resume">
            <span className="anime-seen" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (series.watched_count / series.episode_count) * 100)}%` }} />
            </span>
            <span>
              {t('animeSeries.seenOf', {
                watched: numbers.format(series.watched_count),
                total: numbers.format(series.episode_count),
              })}
            </span>
          </div>
        )}
        {series.description && (
          <div className="anime-series__synopsis">
            <p className={readMore ? undefined : 'anime-series__synopsis-text--clamped'}>{series.description}</p>
            {series.description.length > 200 && (
              <button type="button" className="anime-series__more" onClick={() => setReadMore(!readMore)}>
                {readMore ? t('animeSeries.readLess') : t('animeSeries.readMore')}
              </button>
            )}
          </div>
        )}
      </AnimeBanner>

      <section className="anime-series__episodes" aria-labelledby="anime-episodes-title">
        <div className="anime-series__episodes-head">
          <h2 id="anime-episodes-title" className={seasons.length > 1 ? 'visually-hidden' : 'anime-section-title'}>
            {t('animeSeries.episodes')}
          </h2>
          {/* The seasons go by position: a folder's name can have spaces, which an id cannot. */}
          {seasons.length > 1 && (
            <Select
              className="anime-caps anime-series__season"
              label={t('animeSeries.seasonLabel')}
              value={String(seasons.indexOf(shownSeason))}
              options={seasons.map((name, index) => ({
                value: String(index),
                label: `${seasonName(name)} (${numbers.format(
                  series.episodes.filter((episode) => episode.directory === name && episode.status !== 'missing').length,
                )})`,
              }))}
              onChange={(index) => setSeason(seasons[Number(index)] ?? null)}
            />
          )}
          <Select
            className="anime-caps"
            label={t('animeSeries.sortLabel')}
            value={order}
            options={EPISODE_SORTS.map((value) => ({
              value,
              label: value === 'oldest' ? t('animeSeries.sortOldest') : t('animeSeries.sortNewest'),
            }))}
            onChange={setOrder}
          />
        </div>
        {isAdmin && <span className="anime-series__path">{series.path}</span>}

        {episodes.length === 0 ? (
          <EmptyState
            compact
            icon={Clapperboard}
            title={coming.length > 0 ? t('animeSeries.emptyComing') : t('animeSeries.empty')}
          />
        ) : (
          <ol className="anime-episodes anime-episodes--grid">
            {episodes.map((episode) => (
              <EpisodeRow
                key={episode.id ?? `missing-${episode.number}`}
                episode={episode}
                next={resume !== null && episode.id === resume.video_id}
                download={
                  episode.status === 'missing' && episode.number !== null
                    ? comingByNumber.get(episode.number)
                    : undefined
                }
                onDownload={
                  isAdmin && hit && episode.number !== null
                    ? (picked) => {
                        setDownloadEpisode(picked.number ?? undefined)
                        setDownloadOpen(true)
                      }
                    : undefined
                }
              />
            ))}
          </ol>
        )}
      </section>

      {isAdmin && downloadOpen && hit && (
        <AnimeDownloadDialog
          hit={hit}
          owned={owned}
          preselect={downloadEpisode}
          onClose={() => {
            setDownloadOpen(false)
            setDownloadEpisode(undefined)
          }}
          onStarted={() => {
            setDownloadOpen(false)
            setDownloadEpisode(undefined)
            toast.success(t('animeSeries.downloadStarted'))
            void queue.refresh()
            reload()
          }}
        />
      )}

      <ConfirmDialog
        open={removeOpen}
        title={t('animeSeries.removeTitle')}
        message={t('animeSeries.removeMessage', { title: series.title })}
        confirmLabel={t('animeSeries.removeConfirm')}
        danger
        onConfirm={() => void remove()}
        onCancel={() => setRemoveOpen(false)}
      />
    </div>
  )
}

export default AnimeSeriesPage
