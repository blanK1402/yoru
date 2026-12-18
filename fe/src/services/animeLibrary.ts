import { API_BASE, apiFetch, apiSend } from './api'

/** The anime module: the library at its root, a series, the player and (administrators) the downloads. */
export const ANIME_PATH = '/'
export const DISCOVER_PATH = '/discover'
export const SEARCH_PATH = '/search'
export const DOWNLOADS_PATH = '/downloads'
export const ANIME_LIBRARY_PATH = '/anime-library'

/** The episode to carry on with: the one last played, or the next one when it was finished. */
export interface AnimeResume {
  video_id: number
  number: number | null
  title: string
  /** Seconds already seen; 0 for an episode not started. */
  position: number
  duration: number
  /** Season (subfolder) of the episode, '' for the top of the series. */
  directory: string
}

/** A series as the library shows it, for the signed-in user. */
export interface AnimeSeriesCard {
  id: number
  title: string
  native_title: string | null
  /** reanime's id; null for a folder from before the library. */
  anime_id: string | null
  year: number | null
  format: string | null
  /** reanime's status: `Releasing`, `Finished`...; null when not known yet. */
  status: string | null
  /** Still airing: its new episodes are counted. */
  airing: boolean
  genres: string[]
  has_poster: boolean
  /** Episodes ready to play. */
  episode_count: number
  /** Episodes reanime lists for the series; null when unknown. */
  total_episodes: number | null
  /** Episodes still being read (length and thumbnail). */
  reading_count: number
  watched_count: number
  /** Of an airing series: episodes that came out and are not on this PC. */
  new_count: number
  added_at: string | null
  /** When its last episode arrived. */
  updated_at: string | null
  last_watched_at: string | null
  resume: AnimeResume | null
}

/** `missing` is listed by reanime but not on disk (its `id` is null). */
export type AnimeEpisodeStatus = 'pending' | 'ready' | 'failed' | 'missing'

export interface AnimeLibraryEpisode {
  id: number | null
  number: number | null
  /** The title reanime gives it, else the file's name. */
  title: string
  file_title: string | null
  directory: string
  duration: number
  status: AnimeEpisodeStatus
  position: number
  watched: boolean
  is_new: boolean
  filler: boolean
  aired: string | null
}

export interface AnimeSeries extends AnimeSeriesCard {
  description: string | null
  /** The cover on the internet, to download more episodes from the series page. */
  cover_url: string | null
  /** The folder on this PC. */
  path: string
  /** The seasons: subfolders with episodes, '' for the top of the series. */
  seasons: string[]
  episodes: AnimeLibraryEpisode[]
}

/** How the refresh of the airing series goes (administrators). */
export interface AnimeRefresh {
  running: boolean
  /** Series already asked, of `total`; `failed` of them could not be. */
  done: number
  total: number
  failed: number
  /** When the last refresh ended; null if none has run since the API started. */
  finished_at: string | null
}

const REFRESH_PATH = `${ANIME_LIBRARY_PATH}/refresh`

export function readRefresh(): Promise<AnimeRefresh> {
  return apiFetch<AnimeRefresh>(REFRESH_PATH)
}

/** Asks reanime again, in the background, for the series that air. */
export function startRefresh(): Promise<AnimeRefresh> {
  return apiSend<AnimeRefresh>(REFRESH_PATH, { method: 'POST' })
}

export function seriesUrl(seriesId: number): string {
  return `/series/${seriesId}`
}

/** The page of a title on reanime, which may not be in the library: its synopsis and its download. */
export function reanimeTitleUrl(animeId: string): string {
  return `/title/${encodeURIComponent(animeId)}`
}

export function episodeUrl(videoId: number): string {
  return `/watch/${videoId}`
}

export function posterUrl(seriesId: number): string {
  return `${API_BASE}${ANIME_LIBRARY_PATH}/${seriesId}/poster`
}

export const seriesPath = (seriesId: number) => `${ANIME_LIBRARY_PATH}/${seriesId}`

/** Takes a series out of the library. Its files stay on disk. */
export function removeSeries(seriesId: number): Promise<unknown> {
  return apiSend(seriesPath(seriesId), { method: 'DELETE' })
}

/** Whether a series is finished for the user: every episode on disk watched. */
export function isFinished(card: AnimeSeriesCard): boolean {
  return card.episode_count > 0 && card.watched_count >= card.episode_count
}

/** The episode code as the library shows it: `01`, `12`, `104`. */
export function episodeCode(number: number | null): string {
  return number === null ? '—' : String(number).padStart(2, '0')
}
