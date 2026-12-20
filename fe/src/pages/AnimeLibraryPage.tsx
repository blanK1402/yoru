import { CheckSquare, LoaderCircle, Play, RefreshCw, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'

import '../components/Button.css'
import ActionMenu from '../components/ActionMenu'
import AnimeDownloadsCard from '../components/AnimeDownloadsCard'
import AnimeSearchCard from '../components/AnimeSearchCard'
import AnimeTransferLimits from '../components/AnimeTransferLimits'
import ConfirmDialog from '../components/ConfirmDialog'
import Button from '../components/Button'
import SelectMark from '../components/SelectMark'
import { NoResults } from '../components/EmptyState'
import SelectionBar from '../components/SelectionBar'
import Select from '../components/Select'
import { Rail, RailItem } from '../components/Rail'
import StatusMessage from '../components/StatusMessage'
import Thumbnail from '../components/Thumbnail'
import { useUser } from '../context/useUser'
import { isActiveItem, useAnimeQueue } from '../hooks/useAnimeQueue'
import { useAnimeRefresh } from '../hooks/useAnimeRefresh'
import { useApiResource } from '../hooks/useApiResource'
import { useSelectMode } from '../hooks/useSelectMode'
import { usePersistedState } from '../hooks/usePersistedState'
import { usePolling } from '../hooks/usePolling'
import { usePreferences } from '../preferences/usePreferences'
import type { AnimeItem } from '../services/anime'
import {
  ANIME_LIBRARY_PATH,
  DOWNLOADS_PATH,
  episodeCode,
  episodeUrl,
  isFinished,
  removeSeries,
  seriesUrl,
  type AnimeSeriesCard,
} from '../services/animeLibrary'
import { errorReason } from '../services/api'
import { localThumbnailUrl, PENDING_POLL_MS } from '../services/localMedia'
import { oneOf } from '../utils/oneOf'
import AnimeExplore from './anime/AnimeExplore'
import { AnimeBanner, SeenBar, SeriesPoster } from './anime/AnimeParts'
import {
  activeDownloads,
  bannerSeries,
  episodeLabel,
  genreLabel,
  genresOf,
  homeShelves,
  isGenre,
  LIBRARY_SORTS,
  matchesStatus,
  minutesOf,
  SORT_LABEL,
  sortCards,
  STATUS_FILTERS,
  STATUS_LABEL,
  watchingSeries,
  type LibrarySort,
  type StatusFilter,
} from './anime/animeShared'
import { useToast } from '../context/useToast'
import './anime/anime.css'
import './AnimeDownloadPage.css'
import './AnimeLibraryPage.css'

/**
 * The views of the page, one per entry of the top bar: the library for everyone; Descubrir (what
 * reanime shows), Buscar and the downloads, for administrators.
 */
export type View = 'library' | 'discover' | 'search' | 'downloads'

/** How long each series stays on the banner before the next one comes. */
const SLIDE_MS = 8000

/** The line under a card: how far the user is, or why it has nothing to play yet. */
function useCardLine() {
  const { t, language } = usePreferences()
  const numbers = new Intl.NumberFormat(language)
  return (card: AnimeSeriesCard, downloading: number): string => {
    if (card.episode_count === 0) {
      if (downloading > 0) return t('animeLibrary.cardDownloading', { count: numbers.format(downloading) })
      if (card.reading_count > 0) return t('animeLibrary.cardReading', { count: numbers.format(card.reading_count) })
      return t('animeLibrary.cardEmpty')
    }
    if (isFinished(card)) return t('animeLibrary.cardFinished', { count: numbers.format(card.episode_count) })
    if (card.watched_count > 0) {
      return t('animeLibrary.cardWatched', {
        watched: numbers.format(card.watched_count),
        total: numbers.format(card.episode_count),
      })
    }
    return card.total_episodes && card.total_episodes > card.episode_count
      ? t('animeLibrary.cardEpisodesOf', {
          count: numbers.format(card.episode_count),
          total: numbers.format(card.total_episodes),
        })
      : t('animeLibrary.cardEpisodes', { count: numbers.format(card.episode_count) })
  }
}

/** The year, the format and the episodes of a series, for its banner and its card. */
function useFacts() {
  const { t, language } = usePreferences()
  const numbers = new Intl.NumberFormat(language)
  return (card: AnimeSeriesCard): string[] =>
    [
      card.year ? String(card.year) : null,
      card.format,
      card.episode_count > 0 ? t('animeLibrary.cardEpisodes', { count: numbers.format(card.episode_count) }) : null,
    ].filter((fact): fact is string => Boolean(fact))
}

/**
 * A series of the catalogue: its poster, its title and a line under it. On a screen with a mouse,
 * the poster turns into its facts while the pointer is over it.
 */
function SeriesCard({
  card,
  downloading,
  selecting = false,
  selected = false,
  onToggle,
  element: Element = 'li',
}: {
  card: AnimeSeriesCard
  downloading: number
  selecting?: boolean
  selected?: boolean
  onToggle?: () => void
  /** `div` inside a shelf, whose row gives the list. */
  element?: 'li' | 'div'
}) {
  const { t, language } = usePreferences()
  const numbers = new Intl.NumberFormat(language)
  const lineOf = useCardLine()
  const factsOf = useFacts()
  return (
    <Element className={`anime-card${selected ? ' anime-card--selected' : ''}`}>
      <Link
        to={seriesUrl(card.id)}
        className="anime-card__link"
        onClick={(event) => {
          if (!selecting) return
          event.preventDefault()
          onToggle?.()
        }}
      >
        <span className="anime-card__frame">
          <SeriesPoster seriesId={card.id} title={card.title} hasPoster={card.has_poster} />
          {card.new_count > 0 && (
            <span className="anime-badge anime-card__badge">
              {t('animeLibrary.newCount', { count: numbers.format(card.new_count) })}
            </span>
          )}
          {selecting && <SelectMark checked={selected} overPicture className="anime-card__check" />}
          {downloading > 0 && !selecting && <span className="anime-card__pulse" title={t('animeLibrary.downloadingNow')} />}
          {card.episode_count > 0 && <SeenBar fraction={card.watched_count / card.episode_count} />}
          {!selecting && (
            <span className="anime-card__hover" aria-hidden="true">
              <span className="anime-card__hover-title">{card.title}</span>
              <span className="anime-card__hover-facts">{factsOf(card).join(' • ')}</span>
              {card.genres.length > 0 && (
                <span className="anime-card__hover-genres">
                  {card.genres.slice(0, 3).map((genre) => genreLabel(genre, t)).join(', ')}
                </span>
              )}
              <span className="anime-card__hover-line">{lineOf(card, downloading)}</span>
              <span className="anime-card__hover-play">
                <Play size={20} fill="currentColor" />
              </span>
            </span>
          )}
        </span>
        <span className="anime-card__title">{card.title}</span>
        <span className="anime-card__line">{lineOf(card, downloading)}</span>
      </Link>
    </Element>
  )
}

/** The width of a poster in the shelves. */
const SHELF_WIDTH = 'clamp(140px, 13vw, 180px)'

/** A row of the home page: a few series around one idea, sliding sideways. */
function Shelf({
  id,
  title,
  cards,
  downloadingOf,
}: {
  id: string
  title: string
  cards: AnimeSeriesCard[]
  downloadingOf: (card: AnimeSeriesCard) => number
}) {
  return (
    <section className="anime-shelf" aria-labelledby={id}>
      <h2 id={id} className="anime-section-title">
        {title}
      </h2>
      <Rail itemWidth={SHELF_WIDTH} label={title}>
        {cards.map((card) => (
          <RailItem key={card.id}>
            <SeriesCard card={card} downloading={downloadingOf(card)} element="div" />
          </RailItem>
        ))}
      </Rail>
    </section>
  )
}

/**
 * What the server is downloading, in one line under the banner (administrators): how many episodes
 * are coming, the one downloading now and how far it is. It opens the queue.
 */
function DownloadsStrip({ items }: { items: AnimeItem[] }) {
  const { t, language } = usePreferences()
  const numbers = new Intl.NumberFormat(language)
  const active = items.filter(isActiveItem)
  if (active.length === 0) return null
  const now = active.find((item) => item.status === 'running')
  const percent = now ? Math.round(now.percent) : 0
  return (
    <Link to={DOWNLOADS_PATH} className="anime-now">
      <span className={now ? 'anime-now__dot anime-now__dot--on' : 'anime-now__dot'} aria-hidden="true" />
      <span className="anime-now__count">{t('animeLibrary.cardDownloading', { count: numbers.format(active.length) })}</span>
      {now ? (
        <>
          <span className="anime-now__item">
            {t('animeLibrary.downloadingItem', { title: now.title, code: episodeCode(now.number) })}
          </span>
          <span className="anime-now__bar" aria-hidden="true">
            <span style={{ width: `${percent}%` }} />
          </span>
          <span className="anime-now__percent">{numbers.format(percent)} %</span>
        </>
      ) : (
        <span className="anime-now__item">
          {active.every((item) => item.status === 'paused') ? t('animeSeries.downloadPaused') : t('animeSeries.downloadQueued')}
        </span>
      )}
      <span className="anime-now__open">{t('animeLibrary.openQueue')}</span>
    </Link>
  )
}

/** An episode to carry on with: its frame with how much was seen, the series and the episode. */
function ContinueCard({ card }: { card: AnimeSeriesCard }) {
  const { t } = usePreferences()
  const resume = card.resume
  if (!resume) return null
  const left = resume.duration > 0 ? resume.duration - resume.position : 0
  return (
    <li className="anime-cw">
      <Link to={episodeUrl(resume.video_id)} className="anime-cw__link">
        <span className="anime-cw__frame">
          <Thumbnail src={localThumbnailUrl(resume.video_id)} alt="" className="anime-cw__image" />
          <span className="anime-cw__play" aria-hidden="true">
            <Play size={28} fill="currentColor" />
          </span>
          {left > 0 && resume.position > 0 && (
            <span className="anime-cw__left">{t('animeLibrary.minutesLeft', { count: minutesOf(left) })}</span>
          )}
          {resume.duration > 0 && <SeenBar fraction={resume.position / resume.duration} />}
        </span>
        <span className="anime-cw__series">{card.title}</span>
        <span className="anime-cw__title">{episodeLabel(resume.number, resume.title, t)}</span>
      </Link>
    </li>
  )
}

/** The banner of the library: the series being watched and the newest arrivals, one after another. */
function BannerCarousel({ slides }: { slides: { card: AnimeSeriesCard; resume: boolean }[] }) {
  const { t } = usePreferences()
  const factsOf = useFacts()
  const [index, setIndex] = useState(0)
  const [held, setHeld] = useState(false)
  const count = slides.length
  const current = Math.min(index, count - 1)

  // The next series comes by itself, unless the pointer or the focus is on the banner, or the user
  // asked for less motion.
  useEffect(() => {
    if (count < 2 || held || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setTimeout(() => setIndex((current + 1) % count), SLIDE_MS)
    return () => window.clearTimeout(timer)
  }, [current, count, held])

  const slide = slides[current]
  if (!slide) return null
  const { card } = slide
  const resume = card.resume
  const carryOn = slide.resume && resume
  const left = resume && resume.duration > 0 ? resume.duration - resume.position : 0
  const genres = card.genres.slice(0, 3).map((genre) => genreLabel(genre, t))

  return (
    <div
      className="anime-carousel"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <AnimeBanner
        key={card.id}
        seriesId={card.id}
        plainTitle={card.title}
        hasPoster={card.has_poster}
        kicker={carryOn ? t('animeLibrary.heroResume') : t('animeLibrary.heroNew')}
        title={<Link to={seriesUrl(card.id)}>{card.title}</Link>}
      >
        <p className="anime-banner__meta">
          {factsOf(card).map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
          {card.new_count > 0 && <span>{t('animeLibrary.newCount', { count: card.new_count })}</span>}
        </p>
        {genres.length > 0 && <p className="anime-banner__meta">{genres.join(', ')}</p>}
        {carryOn && resume.position > 0 && resume.duration > 0 && (
          <div className="anime-banner__resume">
            <SeenBar fraction={resume.position / resume.duration} />
            <span>{t('animeLibrary.minutesLeft', { count: minutesOf(left) })}</span>
          </div>
        )}
        <div className="anime-banner__actions">
          {resume ? (
            <Link to={episodeUrl(resume.video_id)} className="button button--primary button--lg">
              <Play size={18} fill="currentColor" aria-hidden="true" />
              {carryOn && resume.position > 0
                ? t('animeSeries.continueEpisode', { code: episodeCode(resume.number) })
                : t('animeSeries.playEpisode', { code: episodeCode(resume.number) })}
            </Link>
          ) : null}
          <Link to={seriesUrl(card.id)} className={resume ? 'button button--lg' : 'button button--primary button--lg'}>
            {t('animeLibrary.openSeries')}
          </Link>
        </div>
      </AnimeBanner>
      {count > 1 && (
        <div className="anime-carousel__dots">
          {slides.map((item, position) => (
            <button
              key={item.card.id}
              type="button"
              className={position === current ? 'anime-carousel__dot anime-carousel__dot--on' : 'anime-carousel__dot'}
              aria-label={t('animeLibrary.slideLabel', { title: item.card.title })}
              aria-current={position === current ? 'true' : undefined}
              onClick={() => setIndex(position)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * The anime library, `/anime`, laid out as Crunchyroll's home: a banner that turns through the
 * series being watched and the newest arrivals, the episodes to carry on with, then every series as
 * a poster to search, filter and sort. Who manages the downloads also reaches them from here.
 */
function AnimeLibraryPage({ view: wanted = 'library' }: { view?: View }) {
  const { t, language } = usePreferences()
  const { isAdmin } = useUser()
  const numbers = new Intl.NumberFormat(language)
  const library = useApiResource<AnimeSeriesCard[]>(ANIME_LIBRARY_PATH)
  const queue = useAnimeQueue(isAdmin)
  const [status, setStatus] = usePersistedState<StatusFilter>('animeLibrary.status', 'all', oneOf(STATUS_FILTERS))
  const [savedGenre, setGenre] = usePersistedState<string>('animeLibrary.genre', '', isGenre)
  const [sort, setSort] = usePersistedState<LibrarySort>('animeLibrary.sort', 'newest', oneOf(LIBRARY_SORTS))
  const [query, setQuery] = useState('')
  const select = useSelectMode<number>()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const toast = useToast()
  const view: View = isAdmin ? wanted : 'library'

  const cards = useMemo(() => library.data ?? [], [library.data])
  const downloads = useMemo(() => activeDownloads(queue.items), [queue.items])
  // reanime's ids of the series in the library, which Explorar marks.
  const owned = useMemo(() => new Set(cards.flatMap((card) => (card.anime_id ? [card.anime_id] : []))), [cards])
  const downloadingOf = (card: AnimeSeriesCard) => (card.anime_id ? (downloads.get(card.anime_id)?.length ?? 0) : 0)

  // Episodes still being read show up by themselves: the library is asked again meanwhile.
  const { reload } = library
  const refresh = useAnimeRefresh(reload, isAdmin && view === 'library')
  const reading = cards.some((card) => card.reading_count > 0)
  usePolling(reload, PENDING_POLL_MS, reading)

  // An episode that finishes downloading joins its series: the library is asked again.
  const activeCount = [...downloads.values()].reduce((sum, list) => sum + list.length, 0)
  const lastActive = useRef(activeCount)
  useEffect(() => {
    if (activeCount < lastActive.current) reload()
    lastActive.current = activeCount
  }, [activeCount, reload])

  const labelOf = (value: string) => genreLabel(value, t)
  const genres = genresOf(cards, labelOf, language)
  // A saved category that no series has any more shows everything.
  const genre = genres.includes(savedGenre) ? savedGenre : ''
  const slides = bannerSeries(cards)
  const watching = watchingSeries(cards)
  const needle = query.trim().toLocaleLowerCase(language)
  const shown = sortCards(
    cards.filter(
      (card) =>
        matchesStatus(card, status) &&
        (!genre || card.genres.includes(genre)) &&
        (!needle ||
          card.title.toLocaleLowerCase(language).includes(needle) ||
          (card.native_title ?? '').toLocaleLowerCase(language).includes(needle)),
    ),
    sort,
    language,
  )

  const removeChosen = async () => {
    setConfirmOpen(false)
    const results = await Promise.allSettled([...select.set].map((id) => removeSeries(id)))
    const failed = results.find((result) => result.status === 'rejected')
    const removed = results.length - results.filter((result) => result.status === 'rejected').length
    if (failed) toast.error(errorReason(failed.reason) ?? t('animeLibrary.removeFailed'))
    else toast.success(t('animeLibrary.removed', { count: removed }))
    select.stop()
    reload()
  }

  const shelves = homeShelves(cards)

  return (
    <div className={`anime-scope anime-library anime-library--${view}`}>
      <h1 className="visually-hidden">{t('animeLibrary.title')}</h1>

      {view === 'library' && slides.length > 0 && <BannerCarousel slides={slides} />}

      {view === 'library' && isAdmin && <DownloadsStrip items={queue.items} />}

      {view !== 'library' && (
        <div className="anime-library__bar">
          <AnimeTransferLimits />
        </div>
      )}

      {view === 'discover' && <AnimeExplore owned={owned} onDownloaded={reload} />}

      {view === 'search' && (
        <div className="subtitles-page anime-page">
          <AnimeSearchCard />
        </div>
      )}

      {view === 'downloads' && (
        <div className="subtitles-page anime-page">
          <AnimeDownloadsCard queue={queue} />
        </div>
      )}

      {view === 'library' && library.error && (
        <StatusMessage error role="alert" onRetry={reload}>
          {t('animeLibrary.loadFailed')}
        </StatusMessage>
      )}

      {view === 'library' && library.data && cards.length === 0 && (
        <div className="anime-library__empty">
          <p className="anime-library__empty-title">{t('animeLibrary.emptyTitle')}</p>
          <p>{isAdmin ? t('animeLibrary.emptyAdmin') : t('animeLibrary.emptyCustomer')}</p>
        </div>
      )}

      {view === 'library' && watching.length > 0 && (
        <section className="anime-continue" aria-labelledby="anime-continue-title">
          <h2 id="anime-continue-title" className="anime-section-title">
            {t('animeLibrary.continueWatching')}
          </h2>
          <ul className="anime-continue__track">
            {watching.map((card) => (
              <ContinueCard key={card.id} card={card} />
            ))}
          </ul>
        </section>
      )}

      {view === 'library' &&
        shelves.map((shelf) => (
          <Shelf
            key={shelf.id}
            id={`anime-shelf-${shelf.id}`}
            title={t(shelf.title)}
            cards={shelf.cards}
            downloadingOf={downloadingOf}
          />
        ))}

      {view === 'library' && cards.length > 0 && (
        <section className="anime-browse" aria-labelledby="anime-browse-title">
          <div className="anime-browse__head">
            <h2 id="anime-browse-title" className="anime-section-title">
              {t('animeLibrary.shelfTitle')}
              <small>{t('animeLibrary.seriesCount', { count: numbers.format(shown.length) })}</small>
            </h2>
            {refresh.running && (
              <span className="anime-browse__busy" role="status">
                <LoaderCircle size={16} className="anime-spin" aria-hidden="true" />
                {refresh.state && refresh.state.total > 0
                  ? t('animeLibrary.refreshing', { done: refresh.state.done, total: refresh.state.total })
                  : t('animeLibrary.refresh')}
              </span>
            )}
            <div className="anime-find">
              <Search size={20} strokeWidth={2} aria-hidden="true" className="anime-find__icon" />
              <input
                className="anime-find__input"
                type="search"
                value={query}
                placeholder={t('animeLibrary.searchPlaceholder')}
                aria-label={t('animeLibrary.searchPlaceholder')}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && query) {
                    event.preventDefault()
                    setQuery('')
                  }
                }}
              />
              {query && (
                <button type="button" className="anime-find__clear" aria-label={t('animeLibrary.searchClear')} onClick={() => setQuery('')}>
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </div>
            {isAdmin && (
              <ActionMenu
                label={t('animeLibrary.moreActions')}
                actions={[
                  {
                    label: t('animeLibrary.refresh'),
                    hint: t('animeLibrary.refreshHint'),
                    icon: <RefreshCw size={16} aria-hidden="true" />,
                    disabled: refresh.running,
                    onSelect: () => void refresh.start(),
                  },
                  {
                    label: t('animeLibrary.selectToRemove'),
                    icon: <CheckSquare size={16} aria-hidden="true" />,
                    disabled: select.active,
                    onSelect: select.start,
                  },
                ]}
              />
            )}
          </div>
          <div className="anime-browse__filters">
            <div className="anime-chips" role="group" aria-label={t('animeLibrary.statusLabel')}>
              {STATUS_FILTERS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={value === status ? 'anime-chip anime-chip--on' : 'anime-chip'}
                  aria-pressed={value === status}
                  onClick={() => setStatus(value)}
                >
                  {t(STATUS_LABEL[value])}
                </button>
              ))}
            </div>
            {genres.length > 0 && (
              <Select
                label={t('animeLibrary.genreLabel')}
                value={genre}
                options={[
                  { value: '', label: t('animeLibrary.genreAll') },
                  ...genres.map((value) => ({ value, label: labelOf(value) })),
                ]}
                onChange={setGenre}
              />
            )}
            <Select
              className="anime-browse__sort"
              label={t('animeLibrary.sortLabel')}
              value={sort}
              options={LIBRARY_SORTS.map((value) => ({ value, label: t(SORT_LABEL[value]) }))}
              onChange={setSort}
            />
          </div>

          {shown.length === 0 ? (
            <NoResults
              query={query}
              clearLabel={t('empty.clearFilters')}
              onClear={() => {
                setQuery('')
                setStatus('all')
                setGenre('')
              }}
            />
          ) : (
            <ul className="anime-grid">
              {shown.map((card) => (
                <SeriesCard
                  key={card.id}
                  card={card}
                  downloading={downloadingOf(card)}
                  selecting={select.active}
                  selected={select.has(card.id)}
                  onToggle={() => select.toggle(card.id)}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {select.active && (
        <SelectionBar select={select} ids={shown.map((card) => card.id)} count={select.set.size}>
          <Button variant="danger" disabled={select.set.size === 0} onClick={() => setConfirmOpen(true)}>
            <Trash2 size={16} aria-hidden="true" />
            {t('animeLibrary.removeSelected')}
          </Button>
        </SelectionBar>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={t('animeLibrary.removeTitle', { count: select.set.size })}
        message={t('animeLibrary.removeMessage', { count: select.set.size })}
        confirmLabel={t('animeLibrary.removeSelected')}
        danger
        onConfirm={() => void removeChosen()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}

export default AnimeLibraryPage
