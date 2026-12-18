import { RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { useToast } from '../context/useToast'
import { usePreferences } from '../preferences/usePreferences'
import { errorReason } from '../services/api'
import { readRefresh, startRefresh, type AnimeRefresh } from '../services/animeLibrary'
import { usePolling } from '../hooks/usePolling'
import Button from './Button'

const POLL_MS = 3000

/**
 * The one button that asks reanime again for the series that air (status and new episodes): nothing
 * else does it. The refresh runs in the API; while it does, the button shows how far it is.
 */
function AnimeRefreshButton({ onFinished }: { onFinished: () => void }) {
  const { t } = usePreferences()
  const toast = useToast()
  const [state, setState] = useState<AnimeRefresh | null>(null)
  const wasRunning = useRef(false)
  const running = state?.running ?? false

  // One already running (started before this page opened) shows up too.
  useEffect(() => {
    readRefresh().then(setState, () => undefined)
  }, [])

  usePolling(() => readRefresh().then(setState, () => undefined), POLL_MS, running)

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

  return (
    <Button loading={running} onClick={() => void start()} title={t('animeLibrary.refreshHint')}>
      <RefreshCw size={16} aria-hidden="true" />
      {running && state && state.total > 0
        ? t('animeLibrary.refreshing', { done: state.done, total: state.total })
        : t('animeLibrary.refresh')}
    </Button>
  )
}

export default AnimeRefreshButton
