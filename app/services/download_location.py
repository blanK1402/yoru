"""Folders of the app, kept in the ``app_settings`` table and not chosen from the app.

``anime.dir`` holds a folder per anime title. ``local_media.dir`` is the app's own folder: the
thumbnails of the episodes, the copies with another audio track (``track-cache``) and the parts of
the episode being downloaded (``anime-parts``). The first migration adds both rows, so the code has
no default. To use another folder, change the row by hand and move the files there: nothing in the
app does it.
"""

from pathlib import Path

from app.services import app_settings


def _folder(key: str) -> Path:
    """The folder saved under ``key``. A missing or empty row is a broken install, not a default."""
    value = app_settings.get_cached(key)
    if not value:
        raise RuntimeError(f"The setting {key!r} has no folder: run `alembic upgrade head`")
    return Path(value)


def anime_dir() -> Path:
    """The folder that holds a folder per anime title."""
    return _folder(app_settings.ANIME_DIR)


def local_media_dir() -> Path:
    """The app's own folder (thumbnails, track copies, episode parts)."""
    return _folder(app_settings.LOCAL_MEDIA_DIR)


def ensure_work_dir() -> Path:
    """The app's own folder, created if missing. Raises ``OSError`` if it cannot be created."""
    folder = local_media_dir()
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def track_cache_dir() -> Path:
    """Where the copies with another audio track and the extracted subtitles are kept (subs-kit)."""
    return local_media_dir() / "track-cache"
