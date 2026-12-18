import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import AnimeDownloadDialog from '../../components/AnimeDownloadDialog'
import Button from '../../components/Button'
import IconButton from '../../components/IconButton'
import { Rail, RailItem } from '../../components/Rail'
import SegmentedControl from '../../components/SegmentedControl'
import StatusMessage from '../../components/StatusMessage'
import { useToast } from '../../context/useToast'
import { useApiResource } from '../../hooks/useApiResource'
import { usePersistedState } from '../../hooks/usePersistedState'
import { usePreferences } from '../../preferences/usePreferences'
import {
  ANIME_TOP_PERIODS,
  animeSchedulePath,
  animeTopPath,
  getAnimeList,
  type AnimeHit,
  type AnimeHomeList,
  type AnimeListItem,
  type AnimeSchedule,
  type AnimeTop,
  type AnimeTopPeriod,
} from '../../services/anime'
import { reanimeTitleUrl } from '../../services/animeLibrary'
import { joinDot } from '../../utils/joinDot'
import { oneOf } from '../../utils/oneOf'
import { CoverPoster } from './AnimeParts'
import { agoLabel, dateTimeLabel } from './reanimeLabels'
import './AnimeExplore.css'

/** The width of a poster in the rows. */
const CARD_WIDTH = 'clamp(136px, 14vw, 176px)'
/** A card of the top is wider: its number stands to the left of the poster. */
const RANK_WIDTH = 'clamp(188px, 19vw, 236px)'
/** Posters shown while a row loads. */
const PLACEHOLDERS = 8

/** The time zone of this browser, so the schedule's days and hours are the user's. */
function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

const TIME_ZONE = browserTimeZone()

/** Today as `YYYY-MM-DD`, in the browser's time. */
function todayKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** `YYYY-MM-DD` as a date at midnight of the browser's time. */
function dayOf(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, (month || 1) - 1, day || 1)
}

/** A row of blank posters while the real ones come. */
function PlaceholderRail({ width = CARD_WIDTH }: { width?: string }) {
  return (
    <Rail itemWidth={width}>
      {Array.from({ length: PLACEHOLDERS }, (_, index) => (
        <RailItem key={index}>
          <span className="anime-poster anime-explore__placeholder" aria-hidden="true" />
        </RailItem>
      ))}
    </Rail>
  )
}

/** Opens the download dialog of a title, from any card of the page. */
const DownloadContext = createContext<(hit: AnimeHit) => void>(() => undefined)

/** The download button over a card: the title's episodes are chosen in the dialog, without leaving the page. */
function DownloadButton({ hit }: { hit: AnimeHit }) {
  const { t } = usePreferences()
  const download = useContext(DownloadContext)
  return (
    <button
      type="button"
      className="anime-explore__get"
      aria-label={t('animeExplore.download', { title: hit.title })}
      title={t('animeExplore.download', { title: hit.title })}
      onClick={() => download(hit)}
    >
      <Download size={18} strokeWidth={2.2} aria-hidden="true" />
    </button>
  )
}

/** A title of reanime as a poster that opens its page; `badge` goes on the poster, `line` under the title. */
function TitleCard({ hit, badge, line, owned }: { hit: AnimeHit; badge?: string | null; line?: string | null; owned: boolean }) {
  const { t } = usePreferences()
  return (
    <div className="anime-explore__card">
    <Link to={reanimeTitleUrl(hit.anime_id)} className="anime-card__link">
      <span className="anime-card__frame">
        <CoverPoster src={hit.cover} title={hit.title} />
        {badge && <span className="anime-badge anime-card__badge">{badge}</span>}
        {owned && <span className="anime-explore__owned">{t('animeExplore.inLibrary')}</span>}
      </span>
      <span className="anime-card__title">{hit.title}</span>
      {line && <span className="anime-card__line">{line}</span>}
    </Link>
    <DownloadButton hit={hit} />
    </div>
  )
}

/** A section of the page: its heading, what sits beside it, and its row. */
function Section({ id, title, aside, children }: { id: string; title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="anime-explore__section" aria-labelledby={id}>
      <div className="anime-explore__head">
        <h2 id={id} className="anime-section-title">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

/** reanime's 10 most watched of the day, the week or the month, with their numbers. */
function TopSection({ owned }: { owned: ReadonlySet<string> }) {
  const { t } = usePreferences()
  const [period, setPeriod] = usePersistedState<AnimeTopPeriod>('animeExplore.period', 'today', oneOf(ANIME_TOP_PERIODS))
  const top = useApiResource<AnimeTop>(animeTopPath(period))
  return (
    <Section
      id="anime-explore-top"
      title={t('animeExplore.topTitle')}
      aside={
        <SegmentedControl<AnimeTopPeriod>
          label={t('animeExplore.periodLabel')}
          options={ANIME_TOP_PERIODS.map((value) => ({ value, label: t(`animeExplore.period.${value}`) }))}
          value={period}
          onChange={setPeriod}
          variant="chips"
        />
      }
    >
      {top.error ? (
        <StatusMessage error role="alert" onRetry={top.reload}>
          {t('animeExplore.loadFailed')}
        </StatusMessage>
      ) : !top.data ? (
        <PlaceholderRail width={RANK_WIDTH} />
      ) : (
        <Rail itemWidth={RANK_WIDTH} label={t('animeExplore.topTitle')}>
          {top.data.results.map((hit) => (
            <RailItem key={hit.anime_id}>
              <div className="anime-explore__card">
              <Link
                to={reanimeTitleUrl(hit.anime_id)}
                className="anime-rank"
                aria-label={t('animeExplore.rankLabel', { rank: hit.rank, title: hit.title })}
              >
                <span className="anime-rank__row">
                  <span className="anime-rank__number" aria-hidden="true">
                    {hit.rank}
                  </span>
                  <span className="anime-card__frame anime-rank__frame">
                    <CoverPoster src={hit.cover} title={hit.title} />
                    {owned.has(hit.anime_id) && <span className="anime-explore__owned">{t('animeExplore.inLibrary')}</span>}
                  </span>
                </span>
                <span className="anime-card__title anime-rank__text">{hit.title}</span>
                <span className="anime-card__line anime-rank__text">{joinDot([hit.year, hit.format])}</span>
              </Link>
              <DownloadButton hit={hit} />
              </div>
            </RailItem>
          ))}
        </Rail>
      )}
    </Section>
  )
}

/** One of reanime's home lists, part by part: the row ends with a tile that brings the next part. */
function useHomeList(name: AnimeHomeList) {
  const [items, setItems] = useState<AnimeListItem[] | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(
    async (from: string | null) => {
      setLoading(true)
      setFailed(false)
      try {
        const page = await getAnimeList(name, from)
        setItems((before) => {
          if (!from || !before) return page.results
          const seen = new Set(before.map((item) => `${item.anime_id}-${item.episode ?? ''}`))
          return [...before, ...page.results.filter((item) => !seen.has(`${item.anime_id}-${item.episode ?? ''}`))]
        })
        setCursor(page.next_cursor)
      } catch {
        setFailed(true)
      } finally {
        setLoading(false)
      }
    },
    [name],
  )

  useEffect(() => {
    void load(null)
  }, [load])

  return { items, cursor, loading, failed, more: () => void load(cursor), retry: () => void load(items ? cursor : null) }
}

interface ListSectionProps {
  name: AnimeHomeList
  title: string
  owned: ReadonlySet<string>
  badgeOf?: (item: AnimeListItem) => string | null
  lineOf: (item: AnimeListItem) => string | null
}

function ListSection({ name, title, owned, badgeOf, lineOf }: ListSectionProps) {
  const { t } = usePreferences()
  const list = useHomeList(name)
  const id = `anime-explore-${name}`
  return (
    <Section id={id} title={title}>
      {list.failed && !list.items ? (
        <StatusMessage error role="alert" onRetry={list.retry}>
          {t('animeExplore.loadFailed')}
        </StatusMessage>
      ) : !list.items ? (
        <PlaceholderRail />
      ) : list.items.length === 0 ? (
        <p className="anime-explore__empty">{t('animeExplore.empty')}</p>
      ) : (
        <Rail itemWidth={CARD_WIDTH} label={title}>
          {list.items.map((item) => (
            <RailItem key={`${item.anime_id}-${item.episode ?? ''}`}>
              <TitleCard hit={item} badge={badgeOf?.(item)} line={lineOf(item)} owned={owned.has(item.anime_id)} />
            </RailItem>
          ))}
          {(list.cursor || list.failed) && (
            <RailItem>
              <button
                type="button"
                className="anime-poster anime-explore__more"
                onClick={list.failed ? list.retry : list.more}
                disabled={list.loading}
              >
                <ChevronRight size={28} aria-hidden="true" />
                {list.failed ? t('animeExplore.loadFailed') : t('animeExplore.more')}
              </button>
            </RailItem>
          )}
        </Rail>
      )}
    </Section>
  )
}

/** The episodes that air in a week, a day at a time, in the user's time zone. */
function ScheduleSection({ owned }: { owned: ReadonlySet<string> }) {
  const { t, language } = usePreferences()
  const [week, setWeek] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const schedule = useApiResource<AnimeSchedule>(animeSchedulePath(week, TIME_ZONE))
  const data = schedule.data
  const days = data?.days ?? []

  // The day shown: the one picked, else today when it is in this week, else the first with episodes.
  const today = todayKey()
  const shown =
    days.find((day) => day.date === picked) ??
    days.find((day) => day.date === today) ??
    days.find((day) => day.episodes.length > 0) ??
    days[0]

  const dayName = (value: string) =>
    new Intl.DateTimeFormat(language, { weekday: 'short', day: 'numeric' }).format(dayOf(value))
  const range =
    data && data.week_start && data.week_end
      ? new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' }).formatRange(dayOf(data.week_start), dayOf(data.week_end))
      : null
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' })
  const goTo = (next: number) => {
    setWeek(next)
    setPicked(null)
  }

  return (
    <Section
      id="anime-explore-schedule"
      title={
        <>
          {t('animeExplore.scheduleTitle')}
          {range && <small>{range}</small>}
        </>
      }
      aside={
        <div className="anime-explore__week">
          <IconButton label={t('animeExplore.weekPrevious')} onClick={() => goTo(week - 1)} disabled={week <= -8}>
            <ChevronLeft size={20} aria-hidden="true" />
          </IconButton>
          <Button onClick={() => goTo(0)} disabled={week === 0}>
            {t('animeExplore.weekThis')}
          </Button>
          <IconButton label={t('animeExplore.weekNext')} onClick={() => goTo(week + 1)} disabled={week >= 8}>
            <ChevronRight size={20} aria-hidden="true" />
          </IconButton>
        </div>
      }
    >
      {schedule.error ? (
        <StatusMessage error role="alert" onRetry={schedule.reload}>
          {t('animeExplore.loadFailed')}
        </StatusMessage>
      ) : !data || !shown ? (
        <div className="anime-explore__placeholder anime-schedule__placeholder" aria-hidden="true" />
      ) : (
        <>
          <SegmentedControl<string>
            label={t('animeExplore.dayLabel')}
            options={days.map((day) => ({ value: day.date, label: `${dayName(day.date)} (${day.episodes.length})` }))}
            value={shown.date}
            onChange={setPicked}
            variant="chips"
            className="anime-schedule__days"
          />
          {shown.episodes.length === 0 ? (
            <p className="anime-explore__empty">{t('animeExplore.noEpisodes')}</p>
          ) : (
            <ol className={schedule.loading ? 'anime-schedule anime-schedule--stale' : 'anime-schedule'}>
              {shown.episodes.map((item) => (
                <li key={`${item.anime_id}-${item.episode ?? ''}-${item.airs_at ?? ''}`} className="anime-schedule__item">
                  <Link to={reanimeTitleUrl(item.anime_id)} className="anime-schedule__row">
                    <time className="anime-schedule__time" dateTime={item.airs_at ?? undefined}>
                      {item.airs_at ? time.format(new Date(item.airs_at)) : '—'}
                    </time>
                    <CoverPoster src={item.cover} title={item.title} className="anime-schedule__cover" />
                    <span className="anime-schedule__text">
                      <span className="anime-schedule__title">{item.title}</span>
                      <span className="anime-schedule__meta">
                        {joinDot([item.episode ? t('animeExplore.episode', { number: item.episode }) : null, item.format])}
                      </span>
                    </span>
                    <span className="anime-schedule__tags">
                      {owned.has(item.anime_id) && <span className="anime-tag">{t('animeExplore.inLibrary')}</span>}
                      {item.aired && <span className="anime-tag">{t('animeExplore.aired')}</span>}
                    </span>
                  </Link>
                  <DownloadButton hit={item} />
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </Section>
  )
}

/**
 * Descubrir, for administrators: what reanime shows on its home page (its top 10, the episodes just
 * out, the titles it added and those still to come) and the week's schedule. Every title opens its
 * page; its button downloads it from here. `owned` holds the reanime ids already in the library,
 * which are marked; `onDownloaded` runs when a download was queued.
 */
function AnimeExplore({ owned, onDownloaded }: { owned: ReadonlySet<string>; onDownloaded?: () => void }) {
  const { t, language } = usePreferences()
  const toast = useToast()
  const [chosen, setChosen] = useState<AnimeHit | null>(null)
  return (
    <DownloadContext.Provider value={setChosen}>
    <div className="anime-explore">
      <TopSection owned={owned} />
      <ListSection
        name="latest-aired"
        title={t('animeExplore.latestTitle')}
        owned={owned}
        badgeOf={(item) => (item.episode ? t('animeExplore.episode', { number: item.episode }) : null)}
        lineOf={(item) => agoLabel(item.aired_at, language)}
      />
      <ListSection
        name="new-on-site"
        title={t('animeExplore.newTitle')}
        owned={owned}
        lineOf={(item) => joinDot([item.year, item.format])}
      />
      <ListSection
        name="upcoming"
        title={t('animeExplore.upcomingTitle')}
        owned={owned}
        lineOf={(item) =>
          item.next_episode
            ? joinDot([
                t('animeExplore.episode', { number: item.next_episode.number }),
                dateTimeLabel(item.next_episode.airing_at, language),
              ])
            : joinDot([item.year, item.format])
        }
      />
      <ScheduleSection owned={owned} />
      {chosen && (
        <AnimeDownloadDialog
          hit={chosen}
          onClose={() => setChosen(null)}
          onStarted={() => {
            setChosen(null)
            toast.success(t('anime.addedToLibrary', { title: chosen.title }))
            onDownloaded?.()
          }}
        />
      )}
    </div>
    </DownloadContext.Provider>
  )
}

export default AnimeExplore
