import { useMemo, useRef } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Player } from '@blank1402/player-kit'
import '@blank1402/player-kit/style.css'

import '../components/Button.css'
import StatusMessage from '../components/StatusMessage'
import { useActiveUser, useUser } from '../context/useUser'
import { useApiResource } from '../hooks/useApiResource'
import { useWatchProgress } from '../hooks/useWatchProgress'
import { usePreferences } from '../preferences/usePreferences'
import { episodeUrl, seriesPath, seriesUrl, type AnimeSeries } from '../services/animeLibrary'
import { episodeSource, episodeSubtitles } from '../services/episodePlayer'
import type { LocalVideo } from '../services/localMedia'
import { episodeLabel, minutesOf } from './anime/animeShared'
import { EpisodeRow } from './anime/EpisodeList'
import './anime/anime.css'
import './AnimeSeriesPage.css'
import './AnimeWatchPage.css'
import NotFoundPage from './NotFoundPage'

/** The player of one episode, which keeps its watch progress. */
function EpisodePlayer({ videoId, onEnded }: { videoId: number; onEnded: () => void }) {
  const { language } = usePreferences()
  const { isAdmin } = useUser()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const source = useMemo(() => episodeSource(videoId), [videoId])
  // Only administrators may use OpenSubtitles.
  const subtitles = useMemo(() => (isAdmin ? episodeSubtitles(videoId) : undefined), [isAdmin, videoId])
  // After the player's own effects, so the <video> is in videoRef.
  useWatchProgress(videoRef, videoId)
  return (
    <Player source={source} language={language} subtitles={subtitles} videoRef={videoRef} onEnded={onEnded} />
  )
}

/**
 * An episode playing, `/anime/watch/:videoId`, laid out as Crunchyroll's player page: the video on a
 * black band edge to edge; under it, the series and the episode on the left, and the next episode
 * and the rest of the season on the right. When it ends, the next episode starts.
 */
function AnimeWatchPage() {
  const { t } = usePreferences()
  const navigate = useNavigate()
  const userId = useActiveUser().id
  const videoId = Number(useParams().videoId)
  const valid = Number.isInteger(videoId) && videoId > 0
  const { data: video, error, notFound } = useApiResource<LocalVideo>(
    valid ? `/local-videos/${videoId}?user_id=${userId}` : null,
  )
  const { data: series } = useApiResource<AnimeSeries>(video ? seriesPath(video.folder_id) : null)

  const season = series && video ? series.episodes.filter((episode) => episode.directory === video.directory) : []
  const index = season.findIndex((episode) => episode.id === videoId)
  const episode = index >= 0 ? season[index] : null
  const next = index >= 0 ? season.slice(index + 1).find((item) => item.status === 'ready' && item.id !== null) : undefined
  const nextId = next?.id ?? null
  // The player keeps the latest callback itself, so a new one on each render costs nothing.
  const playNext = () => {
    if (nextId !== null) navigate(episodeUrl(nextId))
  }

  if (!valid || notFound) {
    return <NotFoundPage />
  }
  if (error) {
    return <StatusMessage error>{t('animeWatch.loadFailed')}</StatusMessage>
  }
  if (!video) {
    return null
  }

  const title = episode?.title ?? video.title
  const number = episode?.number ?? null
  const seasonName = video.directory ? (video.directory.split('/').pop() ?? video.directory) : t('animeSeries.episodes')
  const others = season.filter((item) => item.status !== 'missing')

  return (
    <div className="anime-scope anime-watch">
      <div className="anime-watch__stage">
        <div className="anime-watch__player">
          <EpisodePlayer key={video.id} videoId={video.id} onEnded={playNext} />
        </div>
      </div>

      <div className="anime-watch__below">
        <div className="anime-watch__info">
          {series && (
            <Link to={seriesUrl(series.id)} className="anime-watch__series">
              {series.title}
            </Link>
          )}
          <h1 className="anime-watch__title">{episodeLabel(number, title, t)}</h1>
          {episode && episode.duration > 0 && (
            <p className="anime-watch__meta">{t('animeSeries.minutes', { count: minutesOf(episode.duration) })}</p>
          )}
        </div>

        {(next || others.length > 1) && (
          <aside className="anime-watch__side">
            {next && (
              <section className="anime-watch__block" aria-labelledby="anime-watch-next-title">
                <h2 id="anime-watch-next-title" className="anime-watch__block-title">
                  {t('animeWatch.nextUp')}
                </h2>
                <ol className="anime-episodes">
                  <EpisodeRow episode={next} next compact />
                </ol>
              </section>
            )}
            {others.length > 1 && (
              <section className="anime-watch__block" aria-labelledby="anime-watch-list-title">
                <h2 id="anime-watch-list-title" className="anime-watch__block-title">
                  {seasonName}
                </h2>
                <ol className="anime-episodes anime-watch__list">
                  {others.map((item) => (
                    <EpisodeRow
                      key={item.id ?? `missing-${item.number}`}
                      episode={item}
                      next={item.id === nextId}
                      current={item.id === videoId}
                      compact
                    />
                  ))}
                </ol>
              </section>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}

export default AnimeWatchPage
