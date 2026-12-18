import type { MessageKey } from '../../i18n'
import type { AnimeRanking } from '../../services/anime'

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string

/** reanime's (AniList's) words, `NOT_YET_RELEASED` or `Not Yet Released`, as one key: `notyetreleased`. */
function keyOf(value: string): string {
  return value.toLowerCase().replace(/[^a-z]/g, '')
}

/** A word of AniList's that has no text of its own, readable: `LIGHT_NOVEL` as `Light novel`. */
function plain(value: string): string {
  const words = value.replace(/_/g, ' ').toLowerCase().trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function labelFrom(table: Record<string, MessageKey>, value: string | null | undefined, t: Translate): string | null {
  if (!value) return null
  const key = table[keyOf(value)]
  return key ? t(key) : plain(value)
}

const STATUS: Record<string, MessageKey> = {
  releasing: 'animeStatus.releasing',
  finished: 'animeStatus.finished',
  notyetreleased: 'animeStatus.notYetReleased',
  cancelled: 'animeStatus.cancelled',
  hiatus: 'animeStatus.hiatus',
}

const SEASON: Record<string, MessageKey> = {
  winter: 'animeSeason.winter',
  spring: 'animeSeason.spring',
  summer: 'animeSeason.summer',
  fall: 'animeSeason.fall',
}

const RELATION: Record<string, MessageKey> = {
  sequel: 'animeRelation.sequel',
  prequel: 'animeRelation.prequel',
  sidestory: 'animeRelation.sideStory',
  spinoff: 'animeRelation.spinOff',
  alternative: 'animeRelation.alternative',
  parent: 'animeRelation.parent',
  summary: 'animeRelation.summary',
  character: 'animeRelation.character',
  adaptation: 'animeRelation.adaptation',
  compilation: 'animeRelation.compilation',
  contains: 'animeRelation.contains',
  other: 'animeRelation.other',
}

const SOURCE: Record<string, MessageKey> = {
  manga: 'animeSource.manga',
  lightnovel: 'animeSource.lightNovel',
  webnovel: 'animeSource.webNovel',
  novel: 'animeSource.novel',
  original: 'animeSource.original',
  videogame: 'animeSource.videoGame',
  visualnovel: 'animeSource.visualNovel',
  other: 'animeSource.other',
}

/** `Releasing` as `En emisión`. */
export const statusLabel = (status: string | null | undefined, t: Translate) => labelFrom(STATUS, status, t)
/** `FALL` as `Otoño`. */
export const seasonLabel = (season: string | null | undefined, t: Translate) => labelFrom(SEASON, season, t)
/** `SIDE_STORY` as `Historia paralela`. */
export const relationLabel = (relation: string | null | undefined, t: Translate) => labelFrom(RELATION, relation, t)
/** `LIGHT_NOVEL` as `Novela ligera`. */
export const sourceLabel = (source: string | null | undefined, t: Translate) => labelFrom(SOURCE, source, t)

/** A ranking of AniList's in the user's language: `#24 mejor valorado de todos los tiempos`. */
export function rankingLabel(ranking: AnimeRanking, t: Translate): string {
  const context = ranking.context.toLowerCase()
  const kind = context.includes('rated')
    ? t('animeTitle.rankRated', { rank: ranking.rank })
    : context.includes('popular')
      ? t('animeTitle.rankPopular', { rank: ranking.rank })
      : null
  if (!kind) return `#${ranking.rank} ${ranking.context}`
  const season = seasonLabel(ranking.season, t)
  const scope =
    ranking.year && season
      ? t('animeTitle.rankSeason', { season: season.toLocaleLowerCase(), year: ranking.year })
      : ranking.year
        ? t('animeTitle.rankYear', { year: ranking.year })
        : t('animeTitle.rankAllTime')
  return `${kind} ${scope}`
}

/** `2023-09-29` (or `2023-09`, `2023`) as a date of the user's language: `29 sept 2023`. */
export function partialDateLabel(value: string | null | undefined, language: string): string | null {
  if (!value) return null
  const [year, month, day] = value.split('-').map(Number)
  if (!year) return null
  if (!month) return String(year)
  const date = new Date(year, month - 1, day || 1)
  return new Intl.DateTimeFormat(language, day ? { day: 'numeric', month: 'short', year: 'numeric' } : { month: 'long', year: 'numeric' }).format(date)
}

/** An instant (ISO 8601) as a short date and time of the user's language: `3 ene, 14:16`. */
export function dateTimeLabel(value: string | null | undefined, language: string): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date)
}

/** How long ago an instant was, in the user's language: `hace 3 horas`. */
export function agoLabel(value: string | null | undefined, language: string, now = Date.now()): string | null {
  if (!value) return null
  const time = new Date(value).getTime()
  if (Number.isNaN(time)) return null
  const seconds = Math.round((time - now) / 1000)
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' })
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit)
  }
  return format.format(0, 'minute')
}
