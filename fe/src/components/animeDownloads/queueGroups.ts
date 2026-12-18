import type { Language, MessageKey } from '../../i18n'
import type { AnimeItem } from '../../services/anime'
import { formatBytes } from '../../utils/formatBytes'
import { formatDuration } from '../../utils/formatDuration'
import { joinDot } from '../../utils/joinDot'
import type { VideoStatus } from '../VideoStatusBadge'

/** The `t` of the preferences. */
export type Translate = (key: MessageKey, params?: Record<string, string | number>) => string

export function isFailedItem(item: AnimeItem): boolean {
  return item.status === 'failed' || item.status === 'cancelled'
}

export function isCancelled(item: AnimeItem): boolean {
  return item.status === 'cancelled' || (item.status === 'failed' && item.message === 'Cancelled')
}

/** The episodes of one anime, in queue order: a folder of the downloads. */
export interface Group {
  key: string
  title: string
  cover: string | null
  items: AnimeItem[]
}

/** Groups the queue by anime, in the order they came into the queue (the order the server runs them in). */
export function groupsOf(items: AnimeItem[]): Group[] {
  const byKey = new Map<string, Group>()
  for (const item of items) {
    const key = `${item.anime_id}:${item.title}`
    const group = byKey.get(key) ?? { key, title: item.title, cover: null, items: [] }
    group.cover = group.cover ?? item.cover
    group.items.push(item)
    byKey.set(key, group)
  }
  // The animes by arrival in the queue; the episodes of each one from the lowest number to the highest.
  const groups = [...byKey.values()]
  for (const group of groups) {
    group.items.sort((a, b) => a.number - b.number)
  }
  const arrived = (group: Group) => Math.min(...group.items.map((item) => item.created))
  return groups.sort((a, b) => arrived(a) - arrived(b) || a.title.localeCompare(b.title))
}

/** The size of an episode: known once it is done, estimated while it downloads, else unknown. */
function sizeOf(item: AnimeItem): number | null {
  if (item.status === 'done') {
    return Math.max(item.bytes_done, item.bytes_total ?? 0) || null
  }
  return item.bytes_total
}

/**
 * The progress of a whole anime: the bytes on disk over the size of all its episodes. Episodes
 * not started yet count as the average of the ones whose size is known, so the total is an
 * estimate (shown with ~) until every episode has begun. Without any size yet, there is none.
 */
export function progressOf(group: Group): { done: number; total: number | null; estimated: boolean; percent: number } {
  const items = group.items
  if (items.length === 0) {
    return { done: 0, total: null, estimated: true, percent: 0 }
  }
  const sizes = items.map(sizeOf)
  const known = sizes.filter((size): size is number => size !== null && size > 0)
  const done = items.reduce((sum, item, index) => sum + (item.status === 'done' ? (sizes[index] ?? 0) : item.bytes_done), 0)
  const finished = items.filter((item) => item.status === 'done').length
  if (known.length === 0) {
    return { done, total: null, estimated: true, percent: (100 * finished) / items.length }
  }
  const average = known.reduce((sum, size) => sum + size, 0) / known.length
  const total = sizes.reduce<number>((sum, size) => sum + (size && size > 0 ? size : average), 0)
  // Only finished episodes have an exact size; the others are estimates.
  const estimated = items.some((item) => item.status !== 'done')
  return { done, total, estimated, percent: Math.min(100, (100 * done) / total) }
}

/** The badge of an episode: downloading, waiting, paused, done or failed. */
export function badgeOf(item: AnimeItem): VideoStatus {
  if (item.status === 'running') return 'downloading'
  if (item.status === 'queued') return 'queued'
  if (item.status === 'paused') return 'paused'
  if (item.status === 'done') return 'ready'
  return 'failed'
}

/** Waiting or downloading: what a pause can stop. */
export function isPausable(item: AnimeItem): boolean {
  return item.status === 'queued' || item.status === 'running'
}

/** The bytes and percent of a whole anime (`1.2 GB / ~3 GB · 40%`), or how many episodes are done while no size is known. */
export function groupSizeText(group: Group, t: Translate, language: Language): string {
  const { done, total, estimated, percent } = progressOf(group)
  return total !== null
    ? `${formatBytes(done, language)} / ${estimated ? '~' : ''}${formatBytes(total, language)} · ${Math.round(percent)}%`
    : t('anime.groupDone', { done: group.items.filter((item) => item.status === 'done').length, total: group.items.length })
}

/** What an episode row says under its bar: the stage, bytes, percent, speed and time left. */
export function episodeDetail(item: AnimeItem, t: Translate, language: Language): string | null {
  const started = item.stage !== null
  const showProgress = item.status === 'running' || (item.status === 'paused' && started)
  if (!showProgress) {
    return item.status === 'done' && item.bytes_done > 0 ? formatBytes(item.bytes_done, language) : null
  }
  if (item.stage === 'resolving' || item.stage === null) {
    return t('anime.resolving')
  }
  const percent = Math.min(100, Math.round(item.percent))
  if (item.stage === 'compile') {
    return `${t('anime.muxing')} · ${percent}%`
  }
  const running = item.status === 'running'
  const bytes = item.bytes_total
    ? `${formatBytes(item.bytes_done, language)} / ~${formatBytes(item.bytes_total, language)}`
    : item.bytes_done > 0
      ? formatBytes(item.bytes_done, language)
      : null
  return joinDot([
    bytes,
    `${percent}%`,
    running && item.speed ? `${formatBytes(item.speed, language)}/s` : null,
    running && item.eta ? t('downloads.remaining', { time: formatDuration(item.eta) }) : null,
  ])
}
