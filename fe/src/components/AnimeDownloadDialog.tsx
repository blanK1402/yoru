import { Clapperboard } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'

import { usePersistedState } from '../hooks/usePersistedState'
import { useToggleSet } from '../hooks/useToggleSet'
import { usePreferences } from '../preferences/usePreferences'
import {
  getAnimeEpisodes,
  startAnimeDownload,
  type AnimeAudio,
  type AnimeEpisode,
  type AnimeHit,
  type AnimeQuality,
} from '../services/anime'
import { episodeTag } from '../utils/episodeTag'
import { joinDot } from '../utils/joinDot'
import { oneOf } from '../utils/oneOf'
import Button from './Button'
import Checkbox from './Checkbox'
import Modal from './Modal'
import SegmentedControl from './SegmentedControl'
import EmptyState from './EmptyState'
import SelectAll from './SelectAll'
import Select from './Select'
import StatusMessage from './StatusMessage'
import './Checkbox.css'
import './SelectAll.css'
import './AnimeDownloadDialog.css'

const AUDIO_MODES: AnimeAudio[] = ['jpn', 'eng', 'dual']
const QUALITIES: AnimeQuality[] = ['best', '1080', '720', '480', '360']

/** The text of an error, or the given fallback when the error has no text. */
function reasonOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** Whether an episode can be downloaded with that audio: the English one needs a dub. */
function canUse(episode: AnimeEpisode, audio: AnimeAudio): boolean {
  return audio !== 'eng' || episode.dubbed
}

interface AnimeDownloadDialogProps {
  /** The title chosen in the search. */
  hit: AnimeHit
  /** Episodes the library already has: they start unchecked and are marked. */
  owned?: ReadonlySet<number>
  /** An episode to have picked alone, such as the one whose row asked to download. */
  preselect?: number
  onClose: () => void
  /** Called once the episodes are queued, so the list can show them. */
  onStarted: () => void
}

/**
 * Asks what to download of a title before it is queued. The audio comes first, since it decides
 * which episodes can be downloaded (the English one needs a dub); then the episodes, where
 * Shift + click picks a range; then the quality. The folder is the title's own, which the server
 * chooses. The footer sums up what will be
 * queued. The last audio and quality chosen are kept for the next title.
 *
 * With `preselect` the episode is already chosen, so the dialog is the short one: the title and
 * that episode, the audio and the quality.
 */
function AnimeDownloadDialog({ hit, owned, preselect, onClose, onStarted }: AnimeDownloadDialogProps) {
  const { t } = usePreferences()
  const single = preselect !== undefined
  const titleId = useId()
  const [episodes, setEpisodes] = useState<AnimeEpisode[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const picked = useToggleSet<number>()
  const [audio, setAudio] = usePersistedState<AnimeAudio>('anime.audio', 'jpn', oneOf(AUDIO_MODES))
  const [quality, setQuality] = usePersistedState<AnimeQuality>('anime.quality', 'best', oneOf(QUALITIES))
  const [starting, setStarting] = useState(false)
  // Set at once, before the state updates, so a second Enter cannot queue the same episodes again.
  const startingRef = useRef(false)
  // The last episode clicked, and whether Shift was held: Shift + click picks the range between.
  const lastClicked = useRef<number | null>(null)
  const shiftHeld = useRef(false)
  const [error, setError] = useState<string | null>(null)

  // The episodes of the title, all picked at first.
  useEffect(() => {
    let cancelled = false
    getAnimeEpisodes(hit.anime_id)
      .then(({ episodes: list }) => {
        if (!cancelled) {
          setEpisodes(list)
          const numbers = list.map((episode) => episode.number)
          picked.replace(
            preselect !== undefined ? numbers.filter((number) => number === preselect) : numbers.filter((number) => !owned?.has(number)),
          )
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true)
        }
      })
    return () => {
      cancelled = true
    }
    // The episodes owned are read once, when the dialog opens: a refresh of the library behind it
    // must not undo the user's ticks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hit.anime_id, hit.title])

  const list = useMemo(() => episodes ?? [], [episodes])
  const usable = list.filter((episode) => canUse(episode, audio))
  // What is queued: the picked episodes that the audio allows. The others stay picked, so going
  // back to Japanese brings them back.
  const only = single ? list.find((episode) => episode.number === preselect) : undefined
  // The short dialog does not wait for the episode list (reanime takes long to answer): the episode
  // is known, so it can be queued at once. Once the list is in, an episode without the chosen audio is not.
  const queued =
    single && preselect !== undefined
      ? only && !canUse(only, audio)
        ? []
        : [preselect]
      : usable.filter((episode) => picked.has(episode.number)).map((episode) => episode.number)
  const skipped = list.filter((episode) => picked.has(episode.number) && !canUse(episode, audio)).length
  const allPicked = usable.length > 0 && usable.every((episode) => picked.has(episode.number))

  // Ctrl + A (Cmd + A on a Mac) checks every episode that the audio allows, as long as no text field has the focus.
  const { setMany } = picked
  const usableRef = useRef(usable)
  usableRef.current = usable
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a' || event.altKey || event.shiftKey) {
        return
      }
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) {
        return
      }
      event.preventDefault()
      const numbers = usableRef.current.map((episode) => episode.number)
      setMany(numbers, true)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [setMany])

  const toggle = (number: number) => {
    const on = !picked.has(number)
    const from = lastClicked.current
    const range =
      shiftHeld.current && from !== null
        ? usable
            .map((episode) => episode.number)
            .filter((value) => value >= Math.min(from, number) && value <= Math.max(from, number))
        : [number]
    picked.setMany(range, on)
    lastClicked.current = number
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (queued.length === 0 || startingRef.current) {
      return
    }
    startingRef.current = true
    setStarting(true)
    setError(null)
    try {
      await startAnimeDownload({
        anime_id: hit.anime_id,
        title: hit.title,
        episodes: queued,
        audio,
        quality,
        cover: hit.cover,
        native_title: hit.native_title,
        description: hit.description,
        genres: hit.genres,
        year: hit.year,
        format: hit.format,
        status: hit.status,
      })
      onStarted()
    } catch (reason) {
      setError(reasonOf(reason, t('anime.startFailed')))
    } finally {
      startingRef.current = false
      setStarting(false)
    }
  }

  const count = queued.length
  const total = list.length
  const canStart = !starting && (single || episodes !== null) && count > 0
  const qualityName = (value: AnimeQuality) => (value === 'best' ? t('anime.qualityBest') : `${value}p`)
  const meta = joinDot([hit.year, hit.format, hit.status, hit.episodes ? t('anime.episodeCount', { count: hit.episodes }) : null])
  const countText = count === 1 ? t('anime.episodesOne') : t('anime.episodesMany', { count })
  const summary =
    count === 0 ? t('anime.noneSelected') : joinDot([countText, t(`anime.audioName.${audio}`), qualityName(quality)])

  return (
    <Modal open onClose={onClose} labelledBy={titleId} className={single ? 'anime-dialog anime-dialog--single anime-scope' : 'anime-dialog anime-scope'}>
      <form className="anime-dialog__form" onSubmit={submit}>
        <header className="anime-dialog__header">
          {hit.cover ? (
            <img className="anime-dialog__cover" src={hit.cover} alt="" />
          ) : (
            <span className="anime-dialog__cover anime-dialog__cover--empty">
              <Clapperboard size={26} strokeWidth={1.5} aria-hidden="true" />
            </span>
          )}
          <div className="anime-dialog__heading">
            <h2 id={titleId} className="anime-dialog__title">
              {hit.title}
            </h2>
            {single ? (
              <p className="anime-dialog__meta">
                {[t('anime.episodeNumber', { number: preselect }), only?.title].filter(Boolean).join(' · ')}
              </p>
            ) : (
              meta && <p className="anime-dialog__meta">{meta}</p>
            )}
            {!single && (hit.subbed || hit.dubbed) && (
              <p className="anime-dialog__offers">
                {hit.subbed ? <span className="anime-dialog__offer">{t('anime.subCount', { count: hit.subbed })}</span> : null}
                {hit.dubbed ? (
                  <span className="anime-dialog__offer anime-dialog__offer--dub">{t('anime.dubCount', { count: hit.dubbed })}</span>
                ) : (
                  <span className="anime-dialog__offer">{t('anime.noDubTitle')}</span>
                )}
              </p>
            )}
          </div>
        </header>

        <div className="anime-dialog__columns">
          <section className="anime-dialog__panel anime-dialog__panel--options" aria-label={t('anime.optionsTitle')}>
            <div className="anime-dialog__option">
              <span className="anime-dialog__label" id={`${titleId}-audio`}>
                {t('anime.audio')}
              </span>
              <SegmentedControl
                label={t('anime.audio')}
                options={AUDIO_MODES.map((mode) => ({ value: mode, label: t(`anime.audioName.${mode}`) }))}
                value={audio}
                onChange={setAudio}
                variant="chips"
              />
              <span className="anime-dialog__hint">{t(`anime.audioHint.${audio}`)}</span>
            </div>

            <div className="anime-dialog__option">
              <span className="anime-dialog__label">{t('anime.quality')}</span>
              <Select
                label={t('anime.quality')}
                value={quality}
                options={QUALITIES.map((value) => ({ value, label: qualityName(value) }))}
                onChange={setQuality}
                disabled={starting}
              />
              <span className="anime-dialog__hint">{t('anime.qualityHint')}</span>
            </div>

            {single && episodes && only && !canUse(only, audio) && (
              <StatusMessage role="status">{t('anime.noDubEpisodes')}</StatusMessage>
            )}
            {loadFailed && single && (
              <StatusMessage error role="alert">
                {t('anime.episodesFailed')}
              </StatusMessage>
            )}

          </section>

          {!single && (
          <section className="anime-dialog__panel anime-dialog__panel--episodes" aria-labelledby={`${titleId}-episodes`}>
            <div className="anime-dialog__panel-head">
              <h3 id={`${titleId}-episodes`} className="anime-dialog__panel-title">
                {t('anime.episodes')}
              </h3>
              {total > 0 && <span className="anime-dialog__pill">{t('anime.pickedOf', { count, total: usable.length })}</span>}
              {usable.length > 0 && (
                <span className="anime-dialog__check-all">
                  <SelectAll
                    label={t('anime.checkAll')}
                    checked={allPicked}
                    disabled={starting}
                    onChange={(event) => {
                      picked.setMany(usable.map((episode) => episode.number), event.target.checked)
                    }}
                  />
                </span>
              )}
            </div>

            {!episodes && !loadFailed && <StatusMessage role="status">{t('anime.loadingEpisodes')}</StatusMessage>}
            {loadFailed && (
              <StatusMessage error role="alert">
                {t('anime.episodesFailed')}
              </StatusMessage>
            )}
            {episodes && total === 0 && <EmptyState compact icon={Clapperboard} title={t('anime.noEpisodes')} />}
            {episodes && total > 0 && usable.length === 0 && (
              <StatusMessage role="status">{t('anime.noDubEpisodes')}</StatusMessage>
            )}
            {episodes && total > 0 && (
              <>
                <ul
                  className="anime-dialog__episodes"
                  // Shift is read on the click itself, which a click and the Space key both give.
                  onClickCapture={(event) => {
                    shiftHeld.current = event.shiftKey
                  }}
                >
                  {list.map((episode) => {
                    const enabled = canUse(episode, audio)
                    const selected = enabled && picked.has(episode.number)
                    const name = episode.title || t('anime.episodeNumber', { number: episode.number })
                    const classes = [
                      'anime-dialog__episode',
                      selected ? 'anime-dialog__episode--on' : '',
                      enabled ? '' : 'anime-dialog__episode--off',
                    ]
                      .filter(Boolean)
                      .join(' ')
                    return (
                      <li key={episode.number}>
                        <label className={classes}>
                          <Checkbox
                            checked={selected}
                            onChange={() => toggle(episode.number)}
                            disabled={starting || !enabled}
                            label={name}
                          />
                          <span className="anime-dialog__code">{episodeTag(episode.number)}</span>
                          <span className="anime-dialog__episode-title">{name}</span>
                          {owned?.has(episode.number) && <span className="anime-dialog__tag">{t('anime.owned')}</span>}
                          {episode.filler && <span className="anime-dialog__tag">{t('anime.filler')}</span>}
                          {audio !== 'jpn' && !episode.dubbed && <span className="anime-dialog__tag">{t('anime.noDub')}</span>}
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </section>
          )}
        </div>

        {error && (
          <StatusMessage error role="alert">
            {error}
          </StatusMessage>
        )}

        <footer className="anime-dialog__footer">
          {!single && (
            <div className="anime-dialog__summary">
              <p className="anime-dialog__summary-main">{summary}</p>
              {skipped > 0 && <p className="anime-dialog__summary-note">{t('anime.skippedNoDub', { count: skipped })}</p>}
            </div>
          )}
          <div className="anime-dialog__actions">
            <Button onClick={onClose} disabled={starting}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={!canStart} loading={starting}>
              {single
                  ? t('anime.start')
                  : count === 1
                  ? t('anime.startOne')
                  : count > 1
                    ? t('anime.startMany', { count })
                    : t('anime.start')}
            </Button>
          </div>
        </footer>
      </form>
    </Modal>
  )
}

export default AnimeDownloadDialog
