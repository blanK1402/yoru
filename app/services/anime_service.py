"""Anime from reanime: the search, the episodes of a title, and the downloads.

The search, the episode lists and each download come from the ``reanime-kit`` package
(``ReanimeClient``, ``EpisodeDownload``): a download is a process of its own per episode, which the
package freezes (pause), thaws (resume) or kills (cancel) and whose progress it reports. This module
keeps what is the app's: the queue (order, one worker, retries, what is saved in ``anime_items``),
the folders, the library and the texts of the errors.

Jobs run one at a time, oldest first, in a background thread, and are kept in memory. The segments
of an episode are saved as files in ``<download folder>/anime-parts``, so a run that stops is
carried on by the next one; a finished episode is not downloaded again.

reanimdl needs Python 3.14. PyAV brings its own FFmpeg, so no other program is needed.
"""

import importlib.util
import logging
import re
import sys
import threading
from collections.abc import Callable
from dataclasses import asdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from reanime_kit import (
    ReanimeClient,
    ReanimeError,
    ReanimeUnavailable,
    check_id,
    write_speed_limit,
)
from sqlalchemy import delete, select

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.errors import CodedError
from app.models.anime_episode import AnimeEpisode
from app.models.anime_series import AnimeSeries
from app.models.local_media import LocalFolder
from app.services import anime_library, app_settings, download_location

logger = logging.getLogger(__name__)

#: reanime's anime IDs are lowercase slugs. Anything else is refused.
MAX_EPISODES = 2000
#: The results one search asks for (the API gives at most 100).
SEARCH_LIMIT = 40
QUALITIES = ("best", "1080", "720", "480", "360")
#: `jpn` the Japanese audio, `eng` the English dub, `dual` both tracks. The subtitles the stream
#: has (English) go into the MKV as tracks of their own.
AUDIO_MODES = ("jpn", "eng", "dual")


class AnimeError(CodedError):
    """Refused or failed. Its code is shown to the user in their language."""


class AnimeUnavailable(AnimeError):
    """reanimdl is missing."""


# ---------------------------------------------------------------- requirements


def python_path() -> Path:
    if settings.anime_python:
        return Path(settings.anime_python)
    return Path(sys.executable)


THREADS_MIN = 1
THREADS_MAX = 32
#: Highest speed limit that can be saved, in KB/s (about 1 GB/s). 0 is no limit.
SPEED_LIMIT_MAX = 1_000_000


def threads() -> int:
    """Segments downloaded at the same time: the one of Settings, else ANIME_THREADS. The runner
    lowers it by itself while the connection is in trouble."""
    saved = app_settings.get_int(app_settings.ANIME_THREADS, int(settings.anime_threads or 8))
    return max(THREADS_MIN, min(THREADS_MAX, saved))


def speed_limit() -> int:
    """Speed of the episode in KB/s; 0 is no limit."""
    return max(0, app_settings.get_int(app_settings.ANIME_SPEED_LIMIT, 0))


def save_threads(count: int) -> None:
    """Saves how many segments are downloaded at once; it applies from the next episode. Raises ``AnimeError``."""
    if not THREADS_MIN <= count <= THREADS_MAX:
        raise AnimeError("threads_range", lowest=THREADS_MIN, highest=THREADS_MAX)
    app_settings.put(app_settings.ANIME_THREADS, str(count))


def limits_file() -> Path:
    """The file the running episode reads its speed limit from, again every second."""
    return download_location.ensure_work_dir() / "anime-parts" / "limits.json"


def write_limits() -> None:
    """Writes the speed limit where the runner of the episode in progress reads it. A failure is
    only logged: the limit is saved, and the next episode starts with it."""
    try:
        write_speed_limit(limits_file(), speed_limit() * 1024)
    except OSError:
        logger.warning("The speed limit could not be written for the running episode", exc_info=True)


def save_speed_limit(kbps: int) -> None:
    """Saves the speed of the episode in KB/s (0: no limit). The episode in progress takes it within
    a second. Raises ``AnimeError``."""
    if not 0 <= kbps <= SPEED_LIMIT_MAX:
        raise AnimeError("speed_limit_range", highest=SPEED_LIMIT_MAX)
    app_settings.put(app_settings.ANIME_SPEED_LIMIT, str(kbps))
    write_limits()


def check_ready() -> None:
    """Refuses now, not halfway through a download, when something the download needs is missing."""
    python = python_path()
    if settings.anime_python and not python.is_file():
        raise AnimeUnavailable("anime_python_missing", python=str(python))
    if python == Path(sys.executable):
        if importlib.util.find_spec("reanimdl") is None:
            raise AnimeUnavailable("reanimdl_missing")


def _client() -> ReanimeClient:
    return ReanimeClient(settings.anime_base_url, settings.proxy)


def refused(exc: ReanimeError) -> AnimeError:
    """The error of the package as the error of this app, whose code has a text in each language."""
    if isinstance(exc, ReanimeUnavailable) and exc.code == "reanimdl_missing":
        return AnimeUnavailable(exc.code)
    code = "anime_name_empty" if exc.code == "query_empty" else f"anime_{exc.code}"
    return AnimeError(code, **exc.params)


def control(action: Callable[[], None]) -> None:
    """Pauses or resumes a download; its error becomes this app's."""
    try:
        action()
    except ReanimeError as exc:
        raise refused(exc) from exc


# ---------------------------------------------------------------- search


def search(query: str) -> list[dict[str, Any]]:
    """The anime that reanime finds for `query`."""
    try:
        return [asdict(anime) for anime in _client().search(query, limit=SEARCH_LIMIT)]
    except ReanimeError as exc:
        raise refused(exc) from exc


def _cache_episodes(anime_id: str, result: list[dict[str, Any]]) -> None:
    """Keeps the episodes of an anime in the `anime_episodes` table, replacing an older list."""
    with SessionLocal() as db:
        db.execute(delete(AnimeEpisode).where(AnimeEpisode.anime_id == anime_id))
        db.add_all(AnimeEpisode(anime_id=anime_id, **episode) for episode in result)
        db.commit()


def episodes(anime_id: str) -> list[dict[str, Any]]:
    """The episodes of an anime, in order: number, title, air date and whether it has subtitles
    and a dub. Always asked from reanime, and the `anime_episodes` table is updated with the answer. An
    empty answer does not replace what the table has."""
    slug = check_slug(anime_id)
    try:
        result = [asdict(episode) for episode in _client().episodes(slug)]
    except ReanimeError as exc:
        raise refused(exc) from exc
    if result:
        _cache_episodes(slug, result)
    return result


def check_slug(anime_id: str) -> str:
    try:
        return check_id(anime_id)
    except ReanimeError as exc:
        raise refused(exc) from exc


# ---------------------------------------------------------------- what reanime shows


def _ask[T](call: Callable[[ReanimeClient], T]) -> T:
    """One call to reanime; its error becomes this app's."""
    try:
        return call(_client())
    except ReanimeError as exc:
        raise refused(exc) from exc


def title(anime_id: str) -> dict[str, Any]:
    """An anime as its page on reanime describes it: synopsis, studios, tags, relations..."""
    return asdict(_ask(lambda client: client.anime(anime_id)))


def top(period: str) -> list[dict[str, Any]]:
    """reanime's 10 most watched anime of the period (`today`, `week`, `month`)."""
    return [asdict(anime) for anime in _ask(lambda client: client.top(period))]


#: The lists of reanime's home page, by the name of their path.
HOME_LISTS = {
    "latest-aired": ReanimeClient.latest_aired,
    "new-on-site": ReanimeClient.new_on_site,
    "upcoming": ReanimeClient.upcoming,
}


def home_list(name: str, cursor: str | None, limit: int) -> dict[str, Any]:
    """A part of one of reanime's home lists, and the cursor of the next part."""
    page = _ask(lambda client: HOME_LISTS[name](client, cursor=cursor, limit=limit))
    return {"results": [asdict(anime) for anime in page.items], "next_cursor": page.next_cursor}


def schedule(week: int, timezone: str) -> dict[str, Any]:
    """The episodes that air in a week (0 this one), day by day, with dates in `timezone`."""
    return asdict(_ask(lambda client: client.schedule(week=week, timezone=timezone)))


# ---------------------------------------------------------------- airing series

#: The state of the refresh the library button starts; read with `refresh_state`.
_refresh_lock = threading.Lock()
_refresh: dict[str, Any] = {"running": False, "done": 0, "total": 0, "failed": 0, "finished_at": None}


def refresh_state() -> dict[str, Any]:
    """Whether a refresh is running, how far it is, and when the last one ended (None before any)."""
    with _refresh_lock:
        return dict(_refresh)


def _series_to_refresh() -> list[tuple[int, str]]:
    """The series of the library that air, or whose status is not known yet: (id, reanime's ID)."""
    with SessionLocal() as db:
        return [
            (series.id, series.anime_id)
            for series in db.scalars(select(AnimeSeries).where(AnimeSeries.anime_id.is_not(None)))
            if series.anime_id and (series.status is None or anime_library.is_airing(series))
        ]


def _refresh_one(series_id: int, anime_id: str) -> None:
    """Asks reanime for the status and the episodes of one series and keeps them."""
    slug = check_slug(anime_id)
    try:
        status = _client().anime(slug).status
    except ReanimeError as exc:
        raise refused(exc) from exc
    episodes(slug)
    with SessionLocal() as db:
        series = db.get(AnimeSeries, series_id)
        if series is None:
            return
        if isinstance(status, str) and status.strip():
            series.status = status.strip()[:32]
        series.checked_at = datetime.now(UTC)
        db.commit()


def _run_refresh(due: list[tuple[int, str]]) -> None:
    for series_id, anime_id in due:
        failed = False
        try:
            _refresh_one(series_id, anime_id)
        except Exception as exc:
            failed = True
            logger.warning("Could not check %s on reanime: %s", anime_id, exc)
        with _refresh_lock:
            _refresh["done"] += 1
            _refresh["failed"] += failed
    with _refresh_lock:
        _refresh.update(running=False, finished_at=datetime.now(UTC))


def start_refresh() -> bool:
    """Asks reanime again, in the background, for the series that air (status and episodes out so
    far), so the library counts the new ones. False when a refresh is already running."""
    due = _series_to_refresh()
    with _refresh_lock:
        if _refresh["running"]:
            return False
        _refresh.update(running=True, done=0, total=len(due), failed=0)
    threading.Thread(target=_run_refresh, args=(due,), name="anime-refresh", daemon=True).start()
    return True


# ---------------------------------------------------------------- folders


def title_folder(anime_id: str, title: str) -> Path:
    """The folder of a title, created if missing: the one its series already has in the library,
    else a folder named after the title inside the anime folder."""
    with SessionLocal() as db:
        known = db.scalar(
            select(LocalFolder.path)
            .join(AnimeSeries, AnimeSeries.folder_id == LocalFolder.id)
            .where(AnimeSeries.anime_id == anime_id)
        )
    path = Path(known) if known else download_location.anime_dir() / _safe_name(title)
    try:
        path.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise AnimeError("anime_folder_not_created", error=exc.strerror or str(exc)) from exc
    return path.resolve()


def _safe_name(value: str) -> str:
    """A title as a Windows file name: no reserved characters, no trailing dots or spaces."""
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", value).strip().rstrip(". ")
    return name[:150] or "Anime"


def output_path(folder: Path, title: str, number: int) -> Path:
    return folder / f"{_safe_name(title)} - Episode {number:02d}.mkv"


def parts_dir(anime_id: str, number: int, quality: str, audio: str) -> Path:
    """Where the segments of an episode wait until they are joined. It is in the app's own folder,
    outside the series folders, so their scan never takes a segment for a video."""
    return download_location.ensure_work_dir() / "anime-parts" / f"{anime_id}-{number}-{quality}-{audio}"
