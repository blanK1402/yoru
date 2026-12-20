import type { ReactNode } from 'react'

import Thumbnail from '../../components/Thumbnail'
import { posterUrl } from '../../services/animeLibrary'

/** The first sign of a title, for a poster with no picture. */
function initialOf(title: string): string {
  return [...title.trim()][0]?.toLocaleUpperCase() ?? '?'
}

interface SeriesPosterProps {
  seriesId: number
  title: string
  hasPoster: boolean
  className?: string
}

/** The poster of a series, 2:3; without a picture, the first sign of its title. */
export function SeriesPoster({ seriesId, title, hasPoster, className }: SeriesPosterProps) {
  const blank = (
    <span className="anime-poster__blank" aria-hidden="true">
      {initialOf(title)}
    </span>
  )
  return (
    <span className={['anime-poster', className].filter(Boolean).join(' ')}>
      {hasPoster ? (
        <Thumbnail src={posterUrl(seriesId)} alt="" className="anime-poster__image" placeholder={blank} />
      ) : (
        blank
      )}
    </span>
  )
}

/** The poster of a title of reanime, 2:3, from its address; without one, the first sign of its title. */
export function CoverPoster({ src, title, className }: { src: string | null | undefined; title: string; className?: string }) {
  const blank = (
    <span className="anime-poster__blank" aria-hidden="true">
      {initialOf(title)}
    </span>
  )
  return (
    <span className={['anime-poster', className].filter(Boolean).join(' ')}>
      {src ? <Thumbnail src={src} alt="" className="anime-poster__image" placeholder={blank} /> : blank}
    </span>
  )
}

/** A thin bar of how much is seen, from 0 to 1, along the bottom of a picture. */
export function SeenBar({ fraction, className }: { fraction: number; className?: string }) {
  if (fraction <= 0) return null
  return (
    <span className={['anime-seen', className].filter(Boolean).join(' ')} aria-hidden="true">
      <span style={{ width: `${Math.min(100, fraction * 100)}%` }} />
    </span>
  )
}

interface AnimeBannerProps {
  /** The series of the library whose poster is the art. Left out, `artUrl` is the art. */
  seriesId?: number
  /** The art of a title that is not in the library (reanime's cover). */
  artUrl?: string | null
  title: ReactNode
  /** The plain title, for the poster's blank. */
  plainTitle: string
  hasPoster: boolean
  /** A short line above the title that says why this series is here. */
  kicker?: string
  /** `h1` on the series page, `h2` on the library, whose page title is elsewhere. */
  level?: 'h1' | 'h2'
  /** The series page's layout: the art only blurred behind, the poster standing left of the text. */
  withPoster?: boolean
  className?: string
  children?: ReactNode
}

/**
 * The banner at the top of the library and of a series, edge to edge and under the top bar: the
 * series' art on the right, fading into a dark stage, with the title and its buttons on the left
 * (`withPoster`: the art blurred behind and the poster beside the text). On a phone the art is on
 * top and the text below it. The stage is dark in both themes.
 */
export function AnimeBanner({
  seriesId,
  artUrl,
  title,
  plainTitle,
  hasPoster,
  kicker,
  level = 'h2',
  withPoster = false,
  className,
  children,
}: AnimeBannerProps) {
  const Heading = level
  const art = artUrl ?? (hasPoster && seriesId !== undefined ? posterUrl(seriesId) : null)
  return (
    <section className={['anime-banner', withPoster ? 'anime-banner--poster' : '', className].filter(Boolean).join(' ')}>
      <div className="anime-banner__art" aria-hidden="true">
        {art ? (
          <>
            <span className="anime-banner__blur" style={{ backgroundImage: `url(${art})` }} />
            {!withPoster && <img className="anime-banner__image" src={art} alt="" />}
          </>
        ) : (
          !withPoster && (
            <SeriesPoster seriesId={seriesId ?? 0} title={plainTitle} hasPoster={false} className="anime-banner__image" />
          )
        )}
      </div>
      {withPoster && (
        <SeriesPoster
          seriesId={seriesId ?? 0}
          title={plainTitle}
          hasPoster={hasPoster && seriesId !== undefined}
          className="anime-banner__poster"
        />
      )}
      <div className="anime-banner__body">
        {kicker && <p className="anime-banner__kicker">{kicker}</p>}
        <Heading className="anime-banner__title">{title}</Heading>
        {children}
      </div>
    </section>
  )
}
