import { Clapperboard } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { useFitRows, WINDOW_BOTTOM_ROOM } from '../hooks/useFitRows'
import { usePreferences } from '../preferences/usePreferences'
import { searchAnime, type AnimeHit } from '../services/anime'
import { reanimeTitleUrl } from '../services/animeLibrary'
import { joinDot } from '../utils/joinDot'
import Button from './Button'
import { NoResults } from './EmptyState'
import Pager from './Pager'
import SearchField from './SearchField'
import StatusMessage from './StatusMessage'

const ROWS_MIN = 1
const ROWS_MAX = 30

/** The text of an error, or the given fallback when the error has no text. */
function reasonOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/**
 * The last searches and what they found, so that coming back from a title's page shows its list at
 * once: reanime takes long to answer.
 */
const found = new Map<string, AnimeHit[]>()
const FOUND_KEPT = 10

/**
 * Search of reanime, for the anime page's "Buscar" view: the titles found; one opens its page, where
 * its episodes are downloaded. The name searched is in the address (`q`), so going back to the
 * search finds it as it was.
 */
function AnimeSearchCard() {
  const { t } = usePreferences()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const asked = (params.get('q') ?? '').trim()
  const listRef = useRef<HTMLUListElement>(null)
  const [name, setName] = useState(asked)
  const [searched, setSearched] = useState(asked && found.has(asked) ? asked : '')
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [results, setResults] = useState<AnimeHit[] | null>(asked ? (found.get(asked) ?? null) : null)
  const [page, setPage] = useState(1)

  const rows = useFitRows(listRef, ROWS_MIN, ROWS_MAX, [results, searching, searchError])
  const pages = Math.max(1, Math.ceil((results?.length ?? 0) / rows))
  const shownPage = Math.min(Math.max(page, 1), pages)
  const pageItems = (results ?? []).slice((shownPage - 1) * rows, shownPage * rows)

  // The card fills the window below its top, so the rows that fit are measured.
  const cardRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const fill = () => {
      const element = cardRef.current
      if (element) element.style.minHeight = `${Math.max(0, window.innerHeight - element.getBoundingClientRect().top - WINDOW_BOTTOM_ROOM)}px`
    }
    fill()
    window.addEventListener('resize', fill)
    return () => window.removeEventListener('resize', fill)
  }, [])

  // The name in the address is searched, unless its results are already kept (going back to a
  // search shows them again). `again` asks reanime once more for the same name.
  const [again, setAgain] = useState(0)
  useEffect(() => {
    if (!asked) return
    const kept = found.get(asked)
    if (kept) {
      setResults(kept)
      setSearched(asked)
      setSearchError(null)
      return
    }
    let cancelled = false
    setSearching(true)
    setSearchError(null)
    searchAnime(asked)
      .then(({ results: hits }) => {
        found.delete(asked)
        found.set(asked, hits)
        if (found.size > FOUND_KEPT) found.delete(found.keys().next().value as string)
        if (cancelled) return
        setResults(hits)
        setSearched(asked)
        setPage(1)
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        setResults(null)
        setSearchError(reasonOf(reason, t('anime.searchFailed')))
      })
      .finally(() => {
        if (!cancelled) setSearching(false)
      })
    return () => {
      cancelled = true
    }
  }, [asked, again, t])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const query = name.trim()
    if (!query || searching) return
    setPage(1)
    if (query === asked) {
      found.delete(query)
      setAgain((count) => count + 1)
      return
    }
    const next = new URLSearchParams(params)
    next.set('q', query)
    setParams(next)
  }

  return (
    <>
      <section className="subtitles-card anime-page__card" ref={cardRef} aria-label={t('anime.searchLabel')}>
        <form className="anime-search" role="search" onSubmit={submit}>
          <SearchField
            className="anime-search__input"
            value={name}
            onChange={setName}
            placeholder={t('anime.namePlaceholder')}
            aria-label={t('anime.searchLabel')}
            autoComplete="off"
            autoFocus
          />
          <Button type="submit" variant="primary" disabled={searching || !name.trim()} loading={searching}>
            {t('anime.search')}
          </Button>
        </form>

        {searching && <StatusMessage role="status">{t('anime.searching')}</StatusMessage>}
        {!searching && searchError && (
          <StatusMessage error role="alert">
            {searchError}
          </StatusMessage>
        )}
        {!searching && !results && !searchError && (
          <div className="subtitles-placeholder">
            <Clapperboard size={36} strokeWidth={1.5} aria-hidden="true" />
            <p>{t('anime.searchPrompt')}</p>
          </div>
        )}
        {!searching && results && results.length === 0 && <NoResults compact query={searched} hint={t('anime.noResultsHint')} />}

        {results && results.length > 0 && (
          <>
            <p className="anime-page__count">{t('anime.resultsFor', { query: searched, count: results.length })}</p>
            <ul className={searching ? 'subtitles-list anime-page__stale' : 'subtitles-list'} ref={listRef}>
              {pageItems.map((hit) => {
                const meta = joinDot([hit.year, hit.format, hit.episodes ? t('anime.episodeCount', { count: hit.episodes }) : null])
                return (
                  <li key={hit.anime_id}>
                    <button
                      type="button"
                      className="subtitles-list__item anime-row"
                      onClick={() => navigate(reanimeTitleUrl(hit.anime_id))}
                      aria-label={t('anime.openTitle', { title: hit.title })}
                    >
                      <span className="anime-row__cover">
                        {hit.cover ? <img src={hit.cover} alt="" /> : <Clapperboard size={18} strokeWidth={1.5} aria-hidden="true" />}
                      </span>
                      <span className="anime-row__text">
                        <span className="subtitles-list__title">{hit.title}</span>
                        {meta && <span className="subtitles-list__meta">{meta}</span>}
                        {(hit.subbed || hit.dubbed) && (
                          <span className="anime-row__offers">
                            {hit.subbed ? <span className="anime-row__offer">{t('anime.subCount', { count: hit.subbed })}</span> : null}
                            {hit.dubbed ? (
                              <span className="anime-row__offer anime-row__offer--dub">{t('anime.dubCount', { count: hit.dubbed })}</span>
                            ) : (
                              <span className="anime-row__offer">{t('anime.noDubTitle')}</span>
                            )}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <Pager page={shownPage} pages={pages} onChange={setPage} />
          </>
        )}
      </section>

    </>
  )
}

export default AnimeSearchCard
