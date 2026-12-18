"""The anime library: every local folder is a series, and its videos are its episodes.

A series downloaded from reanime comes in by itself: when its episodes are queued, its folder joins
the library with what reanime says of it (`anime_series`), and each finished episode is read into it
at once. A folder from before the library is a series too, known by its folder's name.

The number of an episode is kept on its video (`local_videos.episode_number`, read from the file
name when the folder is scanned). A series from reanime takes the titles of its episodes from
`anime_episodes`, and also lists the episodes it does not have yet.

While reanime says a series is airing (`status`), the episodes it lists that are not on this PC are
its new ones. `anime_service.refresh_airing` asks reanime again when an administrator presses the
button of the library: nothing asks by itself.
"""

import logging
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.database import SessionLocal
from app.models.anime_episode import AnimeEpisode
from app.models.anime_series import AnimeSeries
from app.models.local_media import LocalFolder, LocalVideo
from app.models.watched_video import LocalWatchedVideo
from app.services import asset_service, local_media_service

logger = logging.getLogger(__name__)

#: An episode counts as watched once this share of it has been seen: the end credits may be skipped.
WATCHED_SHARE = 0.9
#: reanime's status of a series that is still airing.
AIRING = "releasing"
#: What reanime says of a series and is kept: the keys a download brings.
INFO_KEYS = ("native_title", "cover_url", "description", "genres", "year", "format", "status")
_MAX_GENRES = 12
#: Where an episode without a number goes: after the numbered ones.
_NO_NUMBER = 1_000_000

Listing = dict[int, AnimeEpisode]


# ---------------------------------------------------------------- episodes


def _sort_key(directory: str, number: int | None, name: str) -> tuple[Any, ...]:
    """Season (subfolder) first, then the episode number, then the name."""
    return (
        local_media_service.natural_key(directory),
        _NO_NUMBER if number is None else number,
        local_media_service.natural_key(name),
    )


def _video_key(video: LocalVideo) -> tuple[Any, ...]:
    return _sort_key(video.directory, video.episode_number, video.title)


def is_watched(duration: int, position: int) -> bool:
    return duration > 0 and position >= duration * WATCHED_SHARE


def _listing(db: Session, anime_id: str | None) -> Listing:
    """The episodes reanime lists for a series, by number. Empty when it was never listed."""
    if not anime_id:
        return {}
    rows = db.scalars(select(AnimeEpisode).where(AnimeEpisode.anime_id == anime_id))
    return {row.number: row for row in rows}


def _listed(video: LocalVideo, listing: Listing) -> AnimeEpisode | None:
    """What reanime lists for a video. Its episodes are the ones at the top of the folder: a
    subfolder is a season of its own, which reanime lists apart."""
    if video.episode_number is None or video.directory != "":
        return None
    return listing.get(video.episode_number)


def is_airing(series: AnimeSeries | None) -> bool:
    return series is not None and (series.status or "").strip().casefold() == AIRING


def _watch_rows(db: Session, user_id: int, video_ids: list[int]) -> dict[int, LocalWatchedVideo]:
    if not video_ids:
        return {}
    rows = db.scalars(
        select(LocalWatchedVideo).where(
            LocalWatchedVideo.user_id == user_id, LocalWatchedVideo.video_id.in_(video_ids)
        )
    ).all()
    return {row.video_id: row for row in rows}


# ---------------------------------------------------------------- covers


def poster_file(folder: LocalFolder, download: bool = False) -> Path | None:
    """The cover of a series from reanime, kept in the cache; None when it has none. With
    ``download``, a cover not cached yet is downloaded now. No picture of the folder is used."""
    series = folder.series
    if series is None or not series.anime_id:
        return None
    path = asset_service.poster_path(series.anime_id)
    if download and not path.is_file():
        asset_service.ensure_poster(series.anime_id, series.cover_url)
    return path if path.is_file() else None


def has_poster(folder: LocalFolder) -> bool:
    """Whether the cover is cached or can be downloaded when it is first asked for."""
    series = folder.series
    if series is None or not series.anime_id:
        return False
    return asset_service.poster_path(series.anime_id).is_file() or bool(series.cover_url)


# ---------------------------------------------------------------- what the pages show


def _resume(
    ordered: list[LocalVideo], rows: dict[int, LocalWatchedVideo], listing: Listing
) -> dict[str, Any] | None:
    """Where to carry on: the episode last played, or the one after it when it was finished. None
    when nothing has been played, or the last episode played was the last one and is finished."""
    played = [
        (rows[video.id].last_reported_at, index)
        for index, video in enumerate(ordered)
        if video.id in rows and rows[video.id].last_reported_at is not None
    ]
    if not played:
        return None
    _, index = max(played)
    video = ordered[index]
    position = rows[video.id].last_position
    if is_watched(video.duration, position):
        if index + 1 >= len(ordered):
            return None
        video = ordered[index + 1]
        row = rows.get(video.id)
        position = row.last_position if row and not is_watched(video.duration, row.last_position) else 0
    info = _listed(video, listing)
    return {
        "video_id": video.id,
        "number": video.episode_number,
        "title": (info.title.strip() if info else "") or video.title,
        "position": position,
        "duration": video.duration,
        "directory": video.directory,
    }


def _card(folder: LocalFolder, rows: dict[int, LocalWatchedVideo], listing: Listing) -> dict[str, Any]:
    """What a series card shows, for one user. Its new episodes are those of an airing series
    that came out and are not on this PC."""
    series = folder.series
    ready = sorted((video for video in folder.videos if video.status == "ready"), key=_video_key)
    watched = sum(
        video.id in rows and is_watched(video.duration, rows[video.id].last_position)
        for video in ready
    )
    on_disk = {video.episode_number for video in folder.videos if _listed(video, listing)}
    new = len(listing.keys() - on_disk) if is_airing(series) and ready else 0
    arrivals = [video.added_at for video in folder.videos if video.added_at is not None]
    plays = [row.last_reported_at for row in rows.values() if row.last_reported_at is not None]
    return {
        "id": folder.id,
        "title": series.title if series else folder.name,
        "native_title": series.native_title if series else None,
        "anime_id": series.anime_id if series else None,
        "year": series.year if series else None,
        "format": series.format if series else None,
        "status": series.status if series else None,
        "airing": is_airing(series),
        "genres": list(series.genres or []) if series else [],
        "has_poster": has_poster(folder),
        "episode_count": len(ready),
        "total_episodes": len(listing) or None,
        "reading_count": sum(video.status == "pending" for video in folder.videos),
        "watched_count": watched,
        "new_count": new,
        "added_at": (series.added_at if series else None) or folder.added_at,
        "updated_at": max(arrivals, default=None),
        "last_watched_at": max(plays, default=None),
        "resume": _resume(ready, rows, listing),
    }


def list_series(db: Session, user_id: int) -> list[dict[str, Any]]:
    """Every series of the library, for one user: how much they watched and where they left it."""
    folders = db.scalars(
        select(LocalFolder).options(
            selectinload(LocalFolder.videos), selectinload(LocalFolder.series)
        )
    ).all()
    rows = _watch_rows(db, user_id, [video.id for folder in folders for video in folder.videos])
    cards = [
        _card(
            folder,
            {video.id: rows[video.id] for video in folder.videos if video.id in rows},
            _listing(db, folder.series.anime_id if folder.series else None),
        )
        for folder in folders
    ]
    cards.sort(key=lambda card: local_media_service.natural_key(card["title"]))
    return cards


def series_detail(db: Session, folder: LocalFolder, user_id: int) -> dict[str, Any]:
    """A series and all its episodes, for one user. The episodes reanime lists that the folder does
    not have come as ``missing``; while the series airs, those are its new ones."""
    series = folder.series
    rows = _watch_rows(db, user_id, [video.id for video in folder.videos])
    listing = _listing(db, series.anime_id if series else None)
    card = _card(folder, rows, listing)

    episodes: list[dict[str, Any]] = []
    for video in folder.videos:
        info = _listed(video, listing)
        row = rows.get(video.id)
        position = row.last_position if row else 0
        episodes.append(
            {
                "id": video.id,
                "number": video.episode_number,
                "title": (info.title.strip() if info else "") or video.title,
                "file_title": video.title,
                "directory": video.directory,
                "duration": video.duration,
                "status": video.status,
                "position": position,
                "watched": is_watched(video.duration, position),
                "is_new": False,
                "filler": bool(info and info.filler),
                "aired": info.aired if info else None,
            }
        )
    have = {video.episode_number for video in folder.videos if _listed(video, listing)}
    is_new = card["airing"] and card["episode_count"] > 0
    episodes += [
        {
            "id": None,
            "number": number,
            "title": info.title.strip(),
            "file_title": None,
            "directory": "",
            "duration": 0,
            "status": "missing",
            "position": 0,
            "watched": False,
            "is_new": is_new,
            "filler": info.filler,
            "aired": info.aired,
        }
        for number, info in listing.items()
        if number not in have
    ]
    episodes.sort(
        key=lambda episode: _sort_key(
            episode["directory"], episode["number"], episode["file_title"] or episode["title"]
        )
    )
    seasons = sorted(
        {episode["directory"] for episode in episodes}, key=local_media_service.natural_key
    )
    return {
        **card,
        "description": series.description if series else None,
        "cover_url": series.cover_url if series else None,
        "path": folder.path,
        "seasons": seasons,
        "episodes": episodes,
    }


# ---------------------------------------------------------------- series coming in


def clean_info(info: dict[str, Any] | None) -> dict[str, Any]:
    """The facts of a series that are kept, with their types checked: anything else is dropped."""
    info = info or {}
    clean: dict[str, Any] = {}
    limits = {"native_title": 300, "description": 4000, "format": 32, "status": 32}
    for key, limit in limits.items():
        value = info.get(key)
        if isinstance(value, str) and value.strip():
            clean[key] = value.strip()[:limit]
    cover = info.get("cover_url")
    if isinstance(cover, str) and cover.startswith("https://") and len(cover) <= 500:
        clean["cover_url"] = cover
    year = info.get("year")
    if isinstance(year, int) and 1900 <= year <= 2200:
        clean["year"] = year
    genres = info.get("genres")
    if isinstance(genres, list):
        kept = [str(genre)[:64] for genre in genres if str(genre).strip()][:_MAX_GENRES]
        # An empty list says nothing (a retry from the queue sends none): the old genres stay.
        if kept:
            clean["genres"] = kept
    return clean


def attach(
    folder: LocalFolder, anime_id: str | None, title: str, info: dict[str, Any] | None
) -> AnimeSeries | None:
    """Gives a folder what reanime says of its series; the facts not given keep their old value.
    A folder that already holds another series keeps it (two series in one folder are not mixed),
    and None is returned. The caller commits."""
    series = folder.series
    if series is not None and series.anime_id and anime_id and series.anime_id != anime_id:
        logger.warning(
            "%s already holds %s: %s is not added to it", folder.path, series.anime_id, anime_id
        )
        return None
    if series is None:
        series = AnimeSeries(title=title[:300] or folder.name)
        folder.series = series
    series.anime_id = anime_id or series.anime_id
    series.title = title[:300] or series.title
    for key, value in clean_info(info).items():
        setattr(series, key, value)
    return series


def register_download(path: Path, anime_id: str, title: str, info: dict[str, Any] | None) -> None:
    """Puts the folder of a series whose episodes were just queued into the library, with what
    reanime says of it, and reads the episodes it already has."""
    with SessionLocal() as db:
        folder = db.scalar(select(LocalFolder).where(LocalFolder.path == str(path)))
        if folder is None:
            folder = LocalFolder(name=path.name or str(path), path=str(path))
            db.add(folder)
            db.flush()
        series = attach(folder, anime_id, title, info)
        db.commit()
        # The cover first, so the series shows its picture from the start.
        if series is not None:
            asset_service.ensure_poster(anime_id, series.cover_url)
        local_media_service.scan(db, folder)


def episode_finished(folder_path: str) -> None:
    """Reads a folder again once one of its episodes is on disk, so the episode shows at once."""
    with SessionLocal() as db:
        folder = db.scalar(select(LocalFolder).where(LocalFolder.path == folder_path))
        if folder is not None:
            local_media_service.scan(db, folder)
