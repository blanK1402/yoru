import { useCallback, useEffect, useMemo, useState } from 'react'

import { listAnimeDownloads, type AnimeItem } from '../services/anime'
import { usePolling } from './usePolling'

/** How often the queue is read again while an episode is waiting, running or paused. */
const POLL_MS = 2000

/** What the screen shows for some episodes while an action on them is still being answered. */
export interface Optimistic {
  ids: string[]
  status: AnimeItem['status']
}

/** Whether an episode still has something to do: waiting, downloading or paused. */
export function isActiveItem(item: AnimeItem): boolean {
  return item.status === 'queued' || item.status === 'running' || item.status === 'paused'
}

/**
 * Anime download queue, read from the API, polled while an episode is active. With `enabled`
 * false nothing is asked: the queue is for administrators only.
 */
export function useAnimeQueue(enabled = true) {
  const [items, setItems] = useState<AnimeItem[]>([])
  /** Episodes with an action in flight, and the state the action is taking them to. */
  const [pending, setPending] = useState<Record<string, AnimeItem['status']>>({})
  /** Episodes with an action in flight that does not change their state at once (retry, discard...). */
  const [working, setWorking] = useState<Record<string, true>>({})
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const refresh = useCallback(() => {
    return listAnimeDownloads()
      .then((list) => {
        setItems(list)
        setFailed(false)
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (enabled) {
      void refresh()
    }
  }, [enabled, refresh])

  const hasActive = enabled && items.some(isActiveItem)
  usePolling(refresh, POLL_MS, hasActive)

  /** Adds `ids` to (or drops them from) a record of episodes. */
  const change = <V,>(setRecord: (update: (current: Record<string, V>) => Record<string, V>) => void, ids: string[], value: V | null) =>
    setRecord((current) => {
      const next = { ...current }
      for (const id of ids) {
        if (value === null) {
          delete next[id]
        } else {
          next[id] = value
        }
      }
      return next
    })

  /** An episode has an action in flight: its buttons show a spinner. */
  const busy = (id: string) => id in pending || id in working

  /**
   * Runs `action` with the episodes marked: they show the state it is taking them to (`status`) at
   * once, because the API can take a while to answer, and their buttons wait (`busyIds`). Then
   * the queue is read again, also when the action fails, so the real state comes back.
   */
  const withMarks = async <T,>(action: () => Promise<T>, status: AnimeItem['status'] | undefined, statusIds: string[], busyIds: string[]) => {
    if (status) {
      change(setPending, statusIds, status)
    }
    change(setWorking, busyIds, true as const)
    try {
      return await action()
    } finally {
      await refresh()
      change(setWorking, busyIds, null)
      if (status) {
        change(setPending, statusIds, null)
      }
    }
  }

  /** Runs one action. `busyIds` are the episodes it works on, for their buttons to wait. */
  const act = <T,>(action: () => Promise<T>, optimistic?: Optimistic, busyIds: string[] = []) =>
    withMarks(action, optimistic?.status, optimistic?.ids ?? [], busyIds)

  /** Runs an action on each episode, then refreshes the queue once. Returns how many failed. */
  const many = async (ids: string[], action: (id: string) => Promise<unknown>, status?: AnimeItem['status']) => {
    let failures = 0
    await withMarks(
      async () => {
        for (const id of ids) {
          try {
            await action(id)
          } catch {
            failures += 1
          }
        }
      },
      status,
      ids,
      ids,
    )
    return failures
  }

  const shown = useMemo(
    () => items.map((item) => (pending[item.id] ? { ...item, status: pending[item.id] } : item)),
    [items, pending],
  )

  return { items: shown, busy, loading, failed, refresh, act, many }
}

/** The queue as `useAnimeQueue` gives it, for a component that shows the page's queue. */
export type AnimeQueue = ReturnType<typeof useAnimeQueue>
