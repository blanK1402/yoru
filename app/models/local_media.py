"""ORM models of the local folders: folders of this PC added to the app, and their videos.

Every local folder is a series of the anime library; ``anime_series`` holds what reanime says of it.
"""

from datetime import datetime
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Literal, get_args

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.checks import one_of

if TYPE_CHECKING:
    from app.models.anime_series import AnimeSeries

#: ``pending`` is not read yet. ``ready`` plays from its file, as it is. ``failed`` could not be read.
LocalVideoStatus = Literal["pending", "ready", "failed"]


class LocalFolder(Base):
    """A folder of this PC added to the app. Its subfolders come from the paths of its videos."""

    __tablename__ = "local_folders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    #: The folder's own name on disk. The library shows the series' title when there is one.
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    path: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    #: When it came into the app. Empty for the folders added before migration 0039.
    added_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, server_default=func.now()
    )

    videos: Mapped[list["LocalVideo"]] = relationship(
        back_populates="folder",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    series: Mapped["AnimeSeries | None"] = relationship(
        back_populates="folder",
        cascade="all, delete-orphan",
        passive_deletes=True,
        uselist=False,
    )


class LocalVideo(Base):
    """A video file inside a local folder, at any depth."""

    __tablename__ = "local_videos"
    __table_args__ = (
        UniqueConstraint("folder_id", "relative_path"),
        one_of("status", get_args(LocalVideoStatus)),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    folder_id: Mapped[int] = mapped_column(
        ForeignKey("local_folders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    relative_path: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(String(512), nullable=False)
    duration: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    status: Mapped[LocalVideoStatus] = mapped_column(
        String(16), nullable=False, server_default="pending"
    )
    location: Mapped[str | None] = mapped_column(Text, nullable=True)
    #: The episode number read from the file name (`anime_library`); None when the name has none.
    episode_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    #: When the file was found. Empty for the videos found before migration 0039.
    added_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, server_default=func.now()
    )

    folder: Mapped[LocalFolder] = relationship(back_populates="videos")

    @property
    def source(self) -> Path:
        """The original file."""
        return Path(self.folder.path) / self.relative_path

    @property
    def directory(self) -> str:
        """Path of the subfolder that holds the video, ``""`` for the folder itself."""
        parent = str(PurePosixPath(self.relative_path).parent)
        return "" if parent == "." else parent
