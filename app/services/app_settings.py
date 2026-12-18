"""Settings the app edits from its pages, kept in the ``app_settings`` table.

Each function opens its own session, so the callers do not need to pass one: the download folder
is read by the anime queue, in a thread of its own.

Some values are read on every video of a feed or a queue. Those go through ``get_cached``, which
keeps each value for a short time instead of asking the database each time.
"""

import time

from app.core.database import SessionLocal
from app.models.app_setting import AppSetting

#: Keys of the settings, in one place so a typo cannot split a value in two.
#: The app's own folder: thumbnails of the episodes, the copies with another audio track and the
#: parts of the episode being downloaded.
LOCAL_MEDIA_DIR = "local_media.dir"
#: The folder that holds a folder per anime title.
ANIME_DIR = "anime.dir"
#: Anime: segments downloaded at once, and the speed of the episode in KB/s (0 or none: no limit).
ANIME_THREADS = "anime.threads"
ANIME_SPEED_LIMIT = "anime.speed_limit_kbps"
OPENSUBTITLES_API_KEY = "opensubtitles.api_key"
OPENSUBTITLES_USERNAME = "opensubtitles.username"
OPENSUBTITLES_PASSWORD = "opensubtitles.password"

#: How long a value read by ``get_cached`` is kept, in seconds.
_CACHE_SECONDS = 30.0
_cache: dict[str, tuple[float, str | None]] = {}


def get(key: str) -> str | None:
    """The saved value of a setting, or None when nothing is saved (the caller applies its default).

    An empty string is a value (cleared on purpose), so it is not replaced by the default.
    """
    with SessionLocal() as db:
        row = db.get(AppSetting, key)
        return None if row is None else row.value


def get_cached(key: str) -> str | None:
    """Like ``get``, but the value is kept for ``_CACHE_SECONDS``. A change made here is seen at
    once; a change made by another process is seen when the kept value expires."""
    now = time.monotonic()
    hit = _cache.get(key)
    if hit is not None and now - hit[0] < _CACHE_SECONDS:
        return hit[1]
    value = get(key)
    _cache[key] = (now, value)
    return value


def put(key: str, value: str | None) -> None:
    """Saves the value. None forgets it, so the caller's default applies again."""
    if value is None:
        delete(key)
        return
    with SessionLocal() as db:
        row = db.get(AppSetting, key)
        if row is None:
            db.add(AppSetting(key=key, value=value))
        else:
            row.value = value
        db.commit()
    _cache.pop(key, None)


def delete(key: str) -> None:
    """Forgets the setting: the code goes back to its default."""
    with SessionLocal() as db:
        row = db.get(AppSetting, key)
        if row is not None:
            db.delete(row)
            db.commit()
    _cache.pop(key, None)



def get_int(key: str, default: int) -> int:
    """A saved whole number, or ``default`` when none is saved or it is not a number."""
    value = get_cached(key)
    try:
        return int(value) if value else default
    except ValueError:
        return default
