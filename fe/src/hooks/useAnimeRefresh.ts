import { useEffect, useRef, useState } from 'react'

import { useToast } from '../context/useToast'
import { usePreferences } from '../preferences/usePreferences'
import { errorReason } from '../services/api'
import { readRefresh, startRefresh, type AnimeRefresh } from '../services/animeLibrary'
import { usePolling } from './usePolling'

const POLL_MS = 3000

/**
 * Asking reanime again for the series that air (their status and new episodes): nothing else does
 * it. The refresh runs in the API; while it does, `state` says how far it is, and `onFinished` runs
 * when it ends. One already running when the page opens shows up too.
 */
export function useAnimeRefresh(onFinished: () => void, enabled = true) {
  const { t } = usePreferences()
  const toast = useToast()
  const [state, setState] = useState<AnimeRefresh | null>(null)
  const wasRunning = useRef(false)
  const running = state?.running ?? false

  useEffect(() => {
    if (enabled) readRefresh().then(setState, () => undefined)
  }, [enabled])

  usePolling(() => readRefresh().then(setState, () => undefined), POLL_MS, enabled && running)

  useEffect(() => {
    if (wasRunning.current && !running && state) {
      onFinished()
      if (state.failed > 0) toast.error(t('animeLibrary.refreshFailed', { count: state.failed }))
      else toast.success(t('animeLibrary.refreshDone'))
    }
    wasRunning.current = running
  }, [running, state, onFinished, toast, t])

  const start = async () => {
    try {
      setState(await startRefresh())
    } catch (error) {
      toast.error(errorReason(error) ?? t('animeLibrary.refreshStartFailed'))
    }
  }

  return { running, state, start }
}
