import type { MediaTracks, PlayerSource, SubtitleService } from '@blank1402/player-kit'

import { API_BASE, apiFetch, apiSend, ApiError } from './api'
import { getOpenSubtitlesStatus } from './opensubtitles'

/** An episode on this machine, for the player: its file, a copy per audio track, and its subtitles. */
export function episodeSource(id: number): PlayerSource {
  const base = `/local-videos/${id}`
  return {
    id: `local-${id}`,
    fileUrl: (audio) => `${API_BASE}${base}/file${audio > 0 ? `?audio=${audio}` : ''}`,
    loadTracks: () => apiFetch<MediaTracks>(`${base}/tracks`),
    subtitleUrl: (trackId) => `${API_BASE}${base}/subtitles/${trackId}`,
  }
}

/** The OpenSubtitles search of an episode (administrators only). */
export function episodeSubtitles(id: number): SubtitleService {
  const base = `/opensubtitles/local/${id}`
  return {
    configured: () => getOpenSubtitlesStatus().then((status) => status.configured),
    search: (languages) => apiFetch(`${base}/search?${new URLSearchParams({ languages }).toString()}`),
    download: (choice) => apiSend(`${base}/download`, { method: 'POST', body: JSON.stringify(choice) }),
    errorCode: (error) => (error instanceof ApiError ? error.code : null),
  }
}
