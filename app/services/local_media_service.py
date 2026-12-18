"""Local folders: folders of this PC with videos. Each one is a series of the anime library
(`anime_library`), added when its download is queued; this module reads their files."""

import logging
import re
import threading
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session
from subs_kit import cache as track_cache

from app.core.database import SessionLocal
from app.models.local_media import LocalFolder, LocalVideo
from app.models.watched_video import LocalWatchedVideo
from app.services import download_location, local_probe

logger = logging.getLogger(__name__)

# fmt: off
VIDEO_EXTENSIONS = {
    ".mp4", ".m4v", ".mkv", ".avi", ".mov", ".wmv", ".flv", ".webm",
    ".mpg", ".mpeg", ".ts", ".m2ts", ".3gp", ".ogv",
}
# fmt: on


_EPISODE_PATTERNS = (
    re.compile(r"\b(?:episode|episodio|ep)\.?\s*(\d{1,4})\b", re.IGNORECASE),
    re.compile(r"\bS\d{1,2}\s?E(\d{1,4})\b", re.IGNORECASE),
    re.compile(r"\s-\s(\d{1,4})(?:v\d)?\b"),
    re.compile(r"^(\d{1,4})(?:\D|$)"),
)


def natural_key(name: str) -> list[int | str]:
    """Sorts as the file explorer does: "Episode 2" before "Episode 10"."""
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", name)]


def episode_number(title: str) -> int | None:
    """The number of an episode, read from its file name; None when the name has none."""
    for pattern in _EPISODE_PATTERNS:
        match = pattern.search(title)
        if match:
            return int(match.group(1))
    return None


def start() -> None:
    """Starts the reader and scans every folder, for the files changed while the app was off."""
    local_probe.start_worker()
    threading.Thread(target=_scan_all, name="local-media-scan", daemon=True).start()


def _scan_all() -> None:
    with SessionLocal() as db:
        for folder in db.scalars(select(LocalFolder)).all():
            try:
                scan(db, folder)
            except OSError:
                logger.exception("Could not scan %s", folder.path)


def remove_folder(db: Session, folder: LocalFolder) -> None:
    """Removes a folder from the app, with its thumbnails. Its files stay."""
    for video in folder.videos:
        local_probe.remove_derived_files(video)
        # Its files stay on disk, so their copies are found by name and removed here.
        playable = Path(video.location) if video.location else None
        track_cache.forget(download_location.track_cache_dir(), [playable, video.source])
    db.delete(folder)
    db.commit()


def scan(db: Session, folder: LocalFolder) -> None:
    """Adds the new video files of a folder and drops the ones that are gone.

    A folder that is not there (a disk that is not plugged in) is left as it is: reading it as
    empty would drop its episodes, and with them where each user left them."""
    root = Path(folder.path)
    if not root.is_dir():
        logger.warning("%s is not available: its videos are kept as they are", folder.path)
        return
    on_disk = {
        file.relative_to(root).as_posix(): file
        for file in root.rglob("*")
        if file.suffix.lower() in VIDEO_EXTENSIONS and file.is_file()
    }
    stored = {video.relative_path: video for video in folder.videos}

    for relative_path, video in stored.items():
        if relative_path not in on_disk:
            local_probe.remove_derived_files(video)
            db.delete(video)
    for relative_path, file in on_disk.items():
        if relative_path not in stored:
            db.add(
                LocalVideo(
                    folder=folder,
                    relative_path=relative_path,
                    title=file.stem,
                    episode_number=episode_number(file.stem),
                )
            )
        elif stored[relative_path].episode_number != episode_number(file.stem):
            # Also fills the videos from before the column existed.
            stored[relative_path].episode_number = episode_number(file.stem)
    db.commit()
    local_probe.wake()


def watch_positions(db: Session, user_id: int | None, videos: list[LocalVideo]) -> dict[int, int]:
    """Where the user left each video, by video id."""
    if user_id is None or not videos:
        return {}
    rows = db.execute(
        select(LocalWatchedVideo.video_id, LocalWatchedVideo.last_position).where(
            LocalWatchedVideo.user_id == user_id,
            LocalWatchedVideo.video_id.in_([video.id for video in videos]),
        )
    ).tuples()
    return dict(rows.all())
