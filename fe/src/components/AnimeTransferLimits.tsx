import { useApiResource } from '../hooks/useApiResource'
import { usePreferences } from '../preferences/usePreferences'
import { ANIME_SETTINGS_PATH, MAX_ANIME_THREADS, saveAnimeSettings, type AnimeSettings } from '../services/anime'
import TransferLimitsDialog from './TransferLimitsDialog'

/** The segments at once and the speed limit of the anime downloads, for the header of their page. */
function AnimeTransferLimits() {
  const { t } = usePreferences()
  const settings = useApiResource<AnimeSettings>(ANIME_SETTINGS_PATH)

  return (
    <TransferLimitsDialog
      idPrefix="limits-anime"
      workers={settings.data?.threads}
      speedLimit={settings.data?.speed_limit}
      maxWorkers={MAX_ANIME_THREADS}
      workersLabel={t('limits.anime.workers')}
      workersHint={t('limits.anime.workersHint')}
      speedHint={t('limits.anime.speedHint')}
      onSave={async (change) => {
        settings.setData(await saveAnimeSettings({ threads: change.workers, speed_limit: change.speedLimit }))
      }}
    />
  )
}

export default AnimeTransferLimits
