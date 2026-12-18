import { Download, ExternalLink, Library } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'

import AnimeDownloadDialog from '../components/AnimeDownloadDialog'
import Button from '../components/Button'
import '../components/Button.css'
import { Rail, RailItem } from '../components/Rail'
import StatusMessage from '../components/StatusMessage'
import { useToast } from '../context/useToast'
import { useApiResource } from '../hooks/useApiResource'
import { usePreferences } from '../preferences/usePreferences'
import { animeTitlePath, type AnimeTitle } from '../services/anime'
import { ANIME_LIBRARY_PATH, reanimeTitleUrl, seriesUrl, type AnimeSeriesCard } from '../services/animeLibrary'
import { joinDot } from '../utils/joinDot'
import { AnimeBanner, CoverPoster } from './anime/AnimeParts'
import { genreLabel } from './anime/animeShared'
import {
  dateTimeLabel,
  partialDateLabel,
  rankingLabel,
  relationLabel,
  seasonLabel,
  sourceLabel,
  statusLabel,
} from './anime/reanimeLabels'
import './anime/anime.css'
import './anime/AnimeExplore.css'
import './AnimeLibraryPage.css'
import './AnimeSeriesPage.css'
import './AnimeTitlePage.css'
import NotFoundPage from './NotFoundPage'

/** reanime's ids: lowercase slugs. Anything else is not asked for. */
const ANIME_ID = /^[a-z0-9][a-z0-9-]{0,119}$/

/** A row of the details: its name and its value; left out when there is no value. */
function Fact({ name, children }: { name: string; children: ReactNode }) {
  if (children === null || children === undefined || children === '' || children === false) return null
  return (
    <div className="anime-title__fact">
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/**
 * A title of reanime, `/anime/reanime/:animeId`, for who manages the downloads: its banner with its
 * synopsis and the button that downloads its episodes, then the rest of its page on reanime (dates,
 * studios, source, tags, rankings) and the titles related to it. A title already in the library links
 * to its series.
 */
function AnimeTitlePage() {
  const { t, language } = usePreferences()
  const toast = useToast()
  const animeId = useParams().animeId ?? ''
  const valid = ANIME_ID.test(animeId)
  const resource = useApiResource<AnimeTitle>(valid ? animeTitlePath(animeId) : null)
  const library = useApiResource<AnimeSeriesCard[]>(ANIME_LIBRARY_PATH)
  const [readMore, setReadMore] = useState(false)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const numbers = new Intl.NumberFormat(language)

  if (!valid || resource.notFound) {
    return <NotFoundPage />
  }
  if (resource.error) {
    return (
      <StatusMessage error role="alert" onRetry={resource.reload}>
        {t('animeTitle.loadFailed')}
      </StatusMessage>
    )
  }
  const title = resource.data
  // A page left from another title shows nothing until this one arrives.
  if (!title || title.anime_id !== animeId) {
    return <div className="anime-scope anime-title anime-title--loading" aria-busy="true" />
  }

  const series = library.data?.find((card) => card.anime_id === title.anime_id) ?? null
  const status = statusLabel(title.status, t)
  const season = seasonLabel(title.season, t)
  const facts = [
    title.year ? String(title.year) : null,
    title.format,
    title.episodes ? t('animeLibrary.cardEpisodes', { count: numbers.format(title.episodes) }) : null,
    title.duration ? t('animeTitle.minutes', { count: title.duration }) : null,
    title.score ? `★ ${t('animeTitle.scoreValue', { score: title.score })}` : null,
  ].filter((fact): fact is string => Boolean(fact))
  const start = partialDateLabel(title.start_date, language)
  const end = partialDateLabel(title.end_date, language)
  const aired = start && end ? t('animeTitle.dateRange', { start, end }) : start ? t('animeTitle.dateFrom', { start }) : null
  const next = title.next_episode
    ? joinDot([t('animeExplore.episode', { number: title.next_episode.number }), dateTimeLabel(title.next_episode.airing_at, language)])
    : null
  const onReanime =
    title.subbed !== null || title.dubbed !== null
      ? t('animeTitle.subDub', { sub: numbers.format(title.subbed ?? 0), dub: numbers.format(title.dubbed ?? 0) })
      : null

  return (
    <div className="anime-scope anime-title">
      <AnimeBanner
        artUrl={title.cover}
        plainTitle={title.title}
        hasPoster={Boolean(title.cover)}
        title={title.title}
        kicker={status ?? undefined}
        level="h1"
        className="anime-series__banner"
      >
        {facts.length > 0 && (
          <p className="anime-banner__meta">
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </p>
        )}
        {title.genres.length > 0 && (
          <ul className="anime-series__genres">
            {title.genres.map((genre) => (
              <li key={genre}>{genreLabel(genre, t)}</li>
            ))}
          </ul>
        )}
        {title.description && (
          <div className="anime-series__synopsis">
            <p className={readMore ? undefined : 'anime-series__synopsis-text--clamped'}>{title.description}</p>
            {title.description.length > 200 && (
              <button type="button" className="anime-series__more" onClick={() => setReadMore(!readMore)}>
                {readMore ? t('animeSeries.readLess') : t('animeSeries.readMore')}
              </button>
            )}
          </div>
        )}
        <div className="anime-banner__actions">
          <Button size="lg" variant="primary" onClick={() => setDownloadOpen(true)}>
            <Download size={18} aria-hidden="true" />
            {t('animeTitle.download')}
          </Button>
          {series && (
            <Link to={seriesUrl(series.id)} className="button button--lg">
              <Library size={18} aria-hidden="true" />
              {t('animeTitle.openLibrary')}
            </Link>
          )}
          {title.trailer && (
            <a href={title.trailer} target="_blank" rel="noreferrer" className="button button--lg">
              <ExternalLink size={18} aria-hidden="true" />
              {t('animeTitle.trailer')}
            </a>
          )}
        </div>
      </AnimeBanner>

      <section className="anime-title__details" aria-labelledby="anime-title-details">
        <h2 id="anime-title-details" className="anime-section-title">
          {t('animeTitle.details')}
        </h2>
        <dl className="anime-title__facts">
          <Fact name={t('animeTitle.nativeTitle')}>{title.native_title !== title.title ? title.native_title : null}</Fact>
          <Fact name={t('animeTitle.synonyms')}>{title.synonyms.slice(0, 4).join(' · ')}</Fact>
          <Fact name={t('animeTitle.aired')}>{aired}</Fact>
          <Fact name={t('animeTitle.season')}>{season && title.year ? `${season} ${title.year}` : season}</Fact>
          <Fact name={t('animeTitle.nextEpisode')}>{next}</Fact>
          <Fact name={t('animeTitle.onReanime')}>{onReanime}</Fact>
          <Fact name={t('animeTitle.studios')}>{title.studios.join(', ')}</Fact>
          <Fact name={t('animeTitle.source')}>{sourceLabel(title.source, t)}</Fact>
          <Fact name={t('animeTitle.rating')}>{title.rating}</Fact>
          <Fact name={t('animeTitle.score')}>{title.score ? t('animeTitle.scoreValue', { score: title.score }) : null}</Fact>
          <Fact name={t('animeTitle.popularity')}>
            {title.popularity ? t('animeTitle.popularityValue', { count: numbers.format(title.popularity) }) : null}
          </Fact>
          <Fact name={t('animeTitle.favourites')}>{title.favourites ? numbers.format(title.favourites) : null}</Fact>
        </dl>

        {title.rankings.length > 0 && (
          <div className="anime-title__group">
            <h3 className="anime-title__group-title">{t('animeTitle.rankings')}</h3>
            <ul className="anime-title__rankings">
              {title.rankings.map((ranking) => (
                <li key={`${ranking.rank}-${ranking.context}-${ranking.year ?? ''}-${ranking.season ?? ''}`}>{rankingLabel(ranking, t)}</li>
              ))}
            </ul>
          </div>
        )}

        {title.tags.length > 0 && (
          <div className="anime-title__group">
            <h3 className="anime-title__group-title">{t('animeTitle.tags')}</h3>
            <ul className="anime-title__tags">
              {title.tags.map((tag) => (
                <li key={tag} className="anime-tag">
                  {tag}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {title.relations.length > 0 && (
        <section className="anime-explore__section" aria-labelledby="anime-title-relations">
          <h2 id="anime-title-relations" className="anime-section-title">
            {t('animeTitle.relations')}
          </h2>
          <Rail itemWidth="clamp(136px, 14vw, 176px)" label={t('animeTitle.relations')}>
            {title.relations.map((relation) => (
              <RailItem key={relation.anime_id}>
                <Link to={reanimeTitleUrl(relation.anime_id)} className="anime-card__link">
                  <span className="anime-card__frame">
                    <CoverPoster src={relation.cover} title={relation.title} />
                    {relation.relation && <span className="anime-badge anime-card__badge">{relationLabel(relation.relation, t)}</span>}
                  </span>
                  <span className="anime-card__title">{relation.title}</span>
                  <span className="anime-card__line">{joinDot([relation.year, relation.format])}</span>
                </Link>
              </RailItem>
            ))}
          </Rail>
        </section>
      )}

      {downloadOpen && (
        <AnimeDownloadDialog
          hit={title}
          onClose={() => setDownloadOpen(false)}
          onStarted={() => {
            setDownloadOpen(false)
            toast.success(t('anime.addedToLibrary', { title: title.title }))
            library.reload()
          }}
        />
      )}
    </div>
  )
}

/** A related title opens the same page: it starts afresh (synopsis folded, dialog closed). */
function AnimeTitleRoute() {
  return <AnimeTitlePage key={useParams().animeId} />
}

export default AnimeTitleRoute
