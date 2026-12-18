import { API_BASE } from './api'

/** `pending` is not read yet. `ready` plays from its file. `failed` could not be read. */
type LocalVideoStatus = 'pending' | 'ready' | 'failed'

/** A video of a folder of this PC: an episode of the anime library. */
export interface LocalVideo {
  id: number
  /** The folder it is in: the series, in the anime library. */
  folder_id: number
  title: string
  /** Subfolder that holds the video, '' for the folder itself. */
  directory: string
  duration: number
  status: LocalVideoStatus
  last_position: number
}

/** How often a page reads its videos again while some are still being read. */
export const PENDING_POLL_MS = 5000

export const localThumbnailUrl = (videoId: number) => `${API_BASE}/local-videos/${videoId}/thumbnail`
