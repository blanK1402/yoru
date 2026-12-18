"""The episodes subtitles can be searched for.

A video is listed only when its file is on disk.
"""

from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.local_media import LocalFolder, LocalVideo
from app.schemas.opensubtitles import SubtitleSource


@dataclass(frozen=True, slots=True)
class LibraryItem:
    source: SubtitleSource
    item_id: int
    title: str
    #: The folder (series) the episode is in.
    subtitle: str | None
    #: The video's file. The subtitle is saved beside it.
    path: Path


def list_library(db: Session) -> list[LibraryItem]:
    """Every episode whose file is on disk."""
    items = _local(db)
    return [item for item in items if item.path.is_file()]


def find(db: Session, source: SubtitleSource, item_id: int) -> LibraryItem | None:
    """One downloaded video, or None when it is not there or its file is missing."""
    for item in list_library(db):
        if item.source == source and item.item_id == item_id:
            return item
    return None


def _local(db: Session) -> list[LibraryItem]:
    rows = db.execute(
        select(LocalVideo, LocalFolder.name, LocalFolder.path)
        .join(LocalFolder, LocalFolder.id == LocalVideo.folder_id)
        .where(LocalVideo.status == "ready")
    ).all()
    items: list[LibraryItem] = []
    for video, folder_name, folder_path in rows:
        # The file the app plays: its own copy when there is one, else the original.
        path = Path(video.location) if video.location and Path(video.location).is_file() else None
        path = path or Path(folder_path) / video.relative_path
        items.append(LibraryItem("local", video.id, video.title, folder_name, path))
    return items
