import { apiSend } from './api'

const ANIME_BASE = '/anime'

/** A read that, when refused, throws with the reason the API gives (apiFetch would drop it). */
function readAnime<T>(path: string): Promise<T> {
  return apiSend<T>(path, { method: 'GET' })
}

/** A title the search found: what the list shows, and what a download needs (`anime_id`). */
export interface AnimeHit {
  anime_id: string
  title: string
  /** The title in Japanese. */
  native_title: string | null
  year: number | null
  format: string | null
  status: string | null
  episodes: number | null
  subbed: number | null
  dubbed: number | null
  cover: string | null
  genres: string[]
  /** The synopsis, as plain text. */
  description: string | null
  /** The wide picture, when reanime has one. */
  banner?: string | null
  /** AniList's average score, 1-100. */
  score?: number | null
  /** How many AniList users have the title in a list. */
  popularity?: number | null
  next_episode?: AnimeNextEpisode | null
}

/** The next episode of a title that is airing. */
export interface AnimeNextEpisode {
  number: number
  /** ISO 8601. */
  airing_at: string
}

/** The periods of reanime's top. */
export const ANIME_TOP_PERIODS = ['today', 'week', 'month'] as const
export type AnimeTopPeriod = (typeof ANIME_TOP_PERIODS)[number]

/** A title of the top: `rank` 1 is the most watched of the period. */
export interface AnimeRanked extends AnimeHit {
  rank: number
}

export interface AnimeTop {
  period: AnimeTopPeriod
  results: AnimeRanked[]
}

/** The lists of reanime's home page. */
export type AnimeHomeList = 'latest-aired' | 'new-on-site' | 'upcoming'

/** A title of a home list. In `latest-aired`, the episode that came out and when (ISO 8601). */
export interface AnimeListItem extends AnimeHit {
  episode: number | null
  episode_title: string | null
  aired_at: string | null
}

export interface AnimeListPage {
  name: AnimeHomeList
  results: AnimeListItem[]
  /** Asks for the next part; null when this is the last one. */
  next_cursor: string | null
}

/** An episode of the weekly schedule. */
export interface AnimeScheduled extends AnimeHit {
  episode: number | null
  /** When it airs, ISO 8601. */
  airs_at: string | null
  aired: boolean
}

export interface AnimeSchedule {
  /** `YYYY-MM-DD`, Monday. */
  week_start: string
  week_end: string
  timezone: string
  days: { date: string; episodes: AnimeScheduled[] }[]
}

/** A place in AniList's rankings; `context` is AniList's English, such as `highest rated all time`. */
export interface AnimeRanking {
  rank: number
  context: string
  year: number | null
  season: string | null
}

/** A title related to another: `relation` is `SEQUEL`, `PREQUEL`, `SIDE_STORY`... */
export interface AnimeRelation extends AnimeHit {
  relation: string | null
}

/** A title as its page on reanime describes it. */
export interface AnimeTitle extends AnimeHit {
  synonyms: string[]
  /** `WINTER`, `SPRING`, `SUMMER`, `FALL`. */
  season: string | null
  /** `YYYY-MM-DD`, or `YYYY-MM` / `YYYY` when the day is not known. */
  start_date: string | null
  end_date: string | null
  /** Minutes of an episode. */
  duration: number | null
  source: string | null
  country: string | null
  rating: string | null
  studios: string[]
  tags: string[]
  favourites: number | null
  /** The last episode out on reanime. */
  last_episode: number | null
  /** The address of the trailer (YouTube or Dailymotion). */
  trailer: string | null
  relations: AnimeRelation[]
  rankings: AnimeRanking[]
}

export const animeTopPath = (period: AnimeTopPeriod) => `${ANIME_BASE}/top?period=${period}`
export const animeTitlePath = (animeId: string) => `${ANIME_BASE}/titles/${encodeURIComponent(animeId)}`
export const animeSchedulePath = (week: number, timezone: string) =>
  `${ANIME_BASE}/schedule?${new URLSearchParams({ week: String(week), tz: timezone }).toString()}`

/** A part of one of reanime's home lists; `cursor` is the `next_cursor` of the part before. */
export function getAnimeList(name: AnimeHomeList, cursor: string | null, limit = 24): Promise<AnimeListPage> {
  const params = new URLSearchParams({ limit: String(limit) })
  if (cursor) params.set('cursor', cursor)
  return readAnime<AnimeListPage>(`${ANIME_BASE}/lists/${name}?${params.toString()}`)
}

export interface AnimeEpisode {
  number: number
  title: string
  aired: string | null
  filler: boolean
  /** Whether the episode has the Japanese audio with subtitles, and an English dub. */
  subbed: boolean
  dubbed: boolean
}

/**
 * `jpn` the Japanese audio, `eng` the English dub, `dual` both in one file. The English subtitles
 * are tracks of the MKV whatever the audio.
 */
export type AnimeAudio = 'jpn' | 'eng' | 'dual'
/** `best`, or the highest at or below that height. */
export type AnimeQuality = 'best' | '1080' | '720' | '480' | '360'
type AnimeItemStatus = 'queued' | 'running' | 'paused' | 'done' | 'failed' | 'cancelled'
/** While it runs: finding the stream, downloading the segments, or making the MKV. */
type AnimeStage = 'resolving' | 'download' | 'compile'

/** One episode in the download queue: its progress while it runs, and why it failed. */
export interface AnimeItem {
  id: string
  anime_id: string
  title: string
  number: number
  audio: AnimeAudio
  quality: AnimeQuality
  folder: string
  /** The MKV the episode ends up as. */
  output: string
  /** The cover of the title. */
  cover: string | null
  status: AnimeItemStatus
  stage: AnimeStage | null
  /** Of the current stage, from 0 to 100. */
  percent: number
  segments_done: number
  segments_total: number
  bytes_done: number
  /** Estimated from the segments done; null until the first one arrives. */
  bytes_total: number | null
  /** Bytes per second. */
  speed: number | null
  /** Seconds left. */
  eta: number | null
  /** Why it failed. */
  message: string | null
  /** Something to know about a download that went on, such as a missing audio track. */
  note: string | null
  created: number
}

export const ANIME_SETTINGS_PATH = `${ANIME_BASE}/settings`

/** How the anime downloads go. The folders are fixed: each title gets one of its own inside the anime folder. */
export interface AnimeSettings {
  /** Segments downloaded at the same time. */
  threads: number
  /** Speed of the episode in KB/s. 0: no limit. */
  speed_limit: number
}

/** Most segments that can be downloaded at once. */
export const MAX_ANIME_THREADS = 32

interface AnimeDownloadRequest {
  anime_id: string
  title: string
  episodes: number[]
  audio: AnimeAudio
  quality: AnimeQuality
  cover: string | null
  /** What the search said of the title, kept by the library. Left out, the library keeps what it has. */
  native_title?: string | null
  description?: string | null
  genres?: string[]
  year?: number | null
  format?: string | null
  status?: string | null
}

/** Searches reanime by the name as typed. */
export function searchAnime(name: string): Promise<{ results: AnimeHit[] }> {
  const params = new URLSearchParams()
  params.set('q', name.trim())
  return readAnime<{ results: AnimeHit[] }>(`${ANIME_BASE}/search?${params.toString()}`)
}

export function getAnimeEpisodes(animeId: string): Promise<{ anime_id: string; episodes: AnimeEpisode[] }> {
  return readAnime<{ anime_id: string; episodes: AnimeEpisode[] }>(`${ANIME_BASE}/${encodeURIComponent(animeId)}/episodes`)
}

export function getAnimeSettings(): Promise<AnimeSettings> {
  return readAnime<AnimeSettings>(ANIME_SETTINGS_PATH)
}

/** Saves only the fields sent; the segments and the speed apply from the next episode. */
export function saveAnimeSettings(change: Partial<Pick<AnimeSettings, 'threads' | 'speed_limit'>>): Promise<AnimeSettings> {
  return apiSend<AnimeSettings>(ANIME_SETTINGS_PATH, { method: 'PUT', body: JSON.stringify(change) })
}

export function listAnimeDownloads(): Promise<AnimeItem[]> {
  return readAnime<AnimeItem[]>(`${ANIME_BASE}/downloads`)
}

/** Queues the episodes of a title: one queue item per episode. */
export function startAnimeDownload(request: AnimeDownloadRequest): Promise<AnimeItem[]> {
  return apiSend<AnimeItem[]>(`${ANIME_BASE}/downloads`, {
    method: 'POST',
    body: JSON.stringify(request),
  })
}

function itemAction(itemId: string, action: 'pause' | 'resume' | 'cancel' | 'retry'): Promise<AnimeItem> {
  return apiSend<AnimeItem>(`${ANIME_BASE}/downloads/${encodeURIComponent(itemId)}/${action}`, { method: 'POST' })
}

export const pauseAnimeItem = (itemId: string) => itemAction(itemId, 'pause')
export const resumeAnimeItem = (itemId: string) => itemAction(itemId, 'resume')
export const cancelAnimeItem = (itemId: string) => itemAction(itemId, 'cancel')
export const retryAnimeItem = (itemId: string) => itemAction(itemId, 'retry')

/** How many episodes a queue-wide action changed. */
interface AnimeCount {
  count: number
}

function queueAction(action: 'pause-all' | 'resume-all' | 'retry-all' | 'clear'): Promise<AnimeCount> {
  return apiSend<AnimeCount>(`${ANIME_BASE}/downloads/${action}`, { method: 'POST' })
}

export const pauseAllAnimeItems = () => queueAction('pause-all')
export const resumeAllAnimeItems = () => queueAction('resume-all')
export const retryAllAnimeItems = () => queueAction('retry-all')
/** Stops and removes the waiting, running and paused episodes; the finished ones stay. */
export const clearAnimeQueue = () => queueAction('clear')

/** Takes finished and failed episodes out of the list. Their files are kept. */
export function discardAnimeItems(ids: string[]): Promise<AnimeCount> {
  return apiSend<AnimeCount>(`${ANIME_BASE}/downloads/discard`, {
    method: 'POST',
    body: JSON.stringify({ ids }),
  })
}
