import { isActiveItem } from '../../hooks/useAnimeQueue'
import type { MessageKey } from '../../i18n'
import type { AnimeHit, AnimeItem } from '../../services/anime'
import type { AnimeSeries, AnimeSeriesCard } from '../../services/animeLibrary'

/** An episode as Crunchyroll names it: `E5 - Its title`; only the title when it has no number. */
export function episodeLabel(
  number: number | null,
  title: string,
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
): string {
  return number === null ? title : t('animeLibrary.episodeShort', { number, title })
}

/** Minutes of a duration in seconds, rounded, at least 1. */
export function minutesOf(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60))
}

/** The library by its state: everything, with new episodes to download, still airing, finished. */
export const STATUS_FILTERS = ['all', 'new', 'airing', 'finished'] as const
export type StatusFilter = (typeof STATUS_FILTERS)[number]

export const STATUS_LABEL: Record<StatusFilter, MessageKey> = {
  all: 'animeLibrary.statusAll',
  new: 'animeLibrary.statusNew',
  airing: 'animeLibrary.statusAiring',
  finished: 'animeLibrary.statusFinished',
}

export function matchesStatus(card: AnimeSeriesCard, filter: StatusFilter): boolean {
  if (filter === 'new') return card.new_count > 0
  if (filter === 'airing') return card.airing
  if (filter === 'finished') return (card.status ?? '').trim().toLowerCase() === 'finished'
  return true
}

/** A saved category: any short text; one the library no longer has falls back to all of them. */
export function isGenre(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64
}

/** The categories (reanime's genres) of the series in the library, in alphabetical order. */
export function genresOf(cards: AnimeSeriesCard[], label: (genre: string) => string, language: string): string[] {
  const genres = new Set(cards.flatMap((card) => card.genres))
  return [...genres].sort((a, b) => label(a).localeCompare(label(b), language))
}

/** reanime's genres (AniList's list) in the app's language; another one keeps its own name. */
const GENRE_LABEL: Record<string, MessageKey> = {
  Action: 'animeGenre.action',
  Adventure: 'animeGenre.adventure',
  Comedy: 'animeGenre.comedy',
  Drama: 'animeGenre.drama',
  Ecchi: 'animeGenre.ecchi',
  Fantasy: 'animeGenre.fantasy',
  Hentai: 'animeGenre.hentai',
  Horror: 'animeGenre.horror',
  'Mahou Shoujo': 'animeGenre.mahouShoujo',
  Mecha: 'animeGenre.mecha',
  Music: 'animeGenre.music',
  Mystery: 'animeGenre.mystery',
  Psychological: 'animeGenre.psychological',
  Romance: 'animeGenre.romance',
  'Sci-Fi': 'animeGenre.sciFi',
  'Slice of Life': 'animeGenre.sliceOfLife',
  Sports: 'animeGenre.sports',
  Supernatural: 'animeGenre.supernatural',
  Thriller: 'animeGenre.thriller',
}

export function genreLabel(genre: string, t: (key: MessageKey) => string): string {
  const key = GENRE_LABEL[genre]
  return key ? t(key) : genre
}

/** The orders of the library: by the year it came out (newest or oldest first), title, or when it was added. */
export const LIBRARY_SORTS = ['newest', 'oldest', 'title', 'added'] as const
export type LibrarySort = (typeof LIBRARY_SORTS)[number]

export const SORT_LABEL: Record<LibrarySort, MessageKey> = {
  newest: 'animeLibrary.sortNewest',
  oldest: 'animeLibrary.sortOldest',
  title: 'animeLibrary.sortTitle',
  added: 'animeLibrary.sortAdded',
}

const time = (value: string | null) => (value ? Date.parse(value) || 0 : 0)

export function sortCards(cards: AnimeSeriesCard[], sort: LibrarySort, language: string): AnimeSeriesCard[] {
  const byTitle = (a: AnimeSeriesCard, b: AnimeSeriesCard) => a.title.localeCompare(b.title, language, { numeric: true })
  const sorted = [...cards]
  if (sort === 'title') sorted.sort(byTitle)
  else if (sort === 'added') sorted.sort((a, b) => time(b.added_at) - time(a.added_at) || byTitle(a, b))
  else {
    // A series without a year (a folder from before the library) goes last either way.
    const sign = sort === 'newest' ? -1 : 1
    sorted.sort((a, b) => {
      if (a.year === null || b.year === null) return (a.year === null ? 1 : 0) - (b.year === null ? 1 : 0) || byTitle(a, b)
      return sign * (a.year - b.year) || byTitle(a, b)
    })
  }
  return sorted
}

/** The series the user is watching: played before and with something left, the last played first. */
export function watchingSeries(cards: AnimeSeriesCard[]): AnimeSeriesCard[] {
  return cards
    .filter((card) => card.resume !== null && card.last_watched_at !== null)
    .sort((a, b) => time(b.last_watched_at) - time(a.last_watched_at))
}

/** How many series the banner of the library turns through. */
const BANNER_SLIDES = 5

/**
 * The series of the library's banner: the ones being watched, then the newest arrivals with
 * episodes to play. `resume` says the banner carries on with the series.
 */
export function bannerSeries(cards: AnimeSeriesCard[]): { card: AnimeSeriesCard; resume: boolean }[] {
  const watching = watchingSeries(cards)
  const taken = new Set(watching.map((card) => card.id))
  const newest = cards
    .filter((card) => card.episode_count > 0 && !taken.has(card.id))
    .sort((a, b) => time(b.updated_at) - time(a.updated_at))
  return [
    ...watching.map((card) => ({ card, resume: true })),
    ...newest.map((card) => ({ card, resume: false })),
  ].slice(0, BANNER_SLIDES)
}

/** Below this many series the home page shows no shelves: they would only repeat the catalogue. */
const SHELF_MIN_SERIES = 6
/** Most series in a shelf. */
const SHELF_SIZE = 14

export interface HomeShelf {
  id: string
  title: MessageKey
  cards: AnimeSeriesCard[]
}

/**
 * The shelves of the home page: what just arrived, what is airing and what was never started. A
 * shelf needs two series; a big enough library is needed at all.
 */
export function homeShelves(cards: AnimeSeriesCard[]): HomeShelf[] {
  if (cards.length < SHELF_MIN_SERIES) return []
  const playable = cards.filter((card) => card.episode_count > 0)
  const byArrival = (a: AnimeSeriesCard, b: AnimeSeriesCard) => time(b.updated_at) - time(a.updated_at)
  const shelves: HomeShelf[] = [
    { id: 'arrived', title: 'animeHome.arrived', cards: [...playable].sort(byArrival) },
    { id: 'airing', title: 'animeHome.airing', cards: playable.filter((card) => card.airing).sort(byArrival) },
    {
      id: 'start',
      title: 'animeHome.start',
      cards: playable.filter((card) => card.watched_count === 0 && card.resume === null).sort(byArrival),
    },
  ]
  return shelves
    .map((shelf) => ({ ...shelf, cards: shelf.cards.slice(0, SHELF_SIZE) }))
    .filter((shelf) => shelf.cards.length >= 2)
}

/** The episodes of the download queue that are still coming, by the reanime id of their series. */
export function activeDownloads(items: AnimeItem[]): Map<string, AnimeItem[]> {
  const byAnime = new Map<string, AnimeItem[]>()
  for (const item of items) {
    if (!isActiveItem(item)) continue
    const list = byAnime.get(item.anime_id) ?? []
    list.push(item)
    byAnime.set(item.anime_id, list)
  }
  return byAnime
}

/** A series as the download dialog takes it, to download more of its episodes. */
export function hitOf(series: AnimeSeries): AnimeHit | null {
  if (!series.anime_id) return null
  return {
    anime_id: series.anime_id,
    title: series.title,
    native_title: series.native_title,
    year: series.year,
    format: series.format,
    status: series.status,
    episodes: series.total_episodes,
    subbed: null,
    dubbed: null,
    cover: series.cover_url,
    genres: series.genres,
    description: series.description,
  }
}
