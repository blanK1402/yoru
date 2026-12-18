"""ORM model for an episode of the anime download queue, kept so the queue survives a restart."""

from datetime import datetime
from typing import Literal, get_args

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.checks import one_of

#: ``queued``, ``running``, ``paused``: in the queue. ``done``: the file is on disk. ``failed``:
#: stopped, can be queued again.
AnimeItemStatus = Literal["queued", "running", "paused", "done", "failed"]


class AnimeItem(Base):
    """One episode of the anime queue: the queue is this table (see `anime_queue`). Only the live
    progress and the process of a running episode are kept in memory."""

    __tablename__ = "anime_items"
    __table_args__ = (one_of("status", get_args(AnimeItemStatus)),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    anime_id: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    audio: Mapped[str] = mapped_column(String(8), nullable=False)
    quality: Mapped[str] = mapped_column(String(8), nullable=False)
    folder: Mapped[str] = mapped_column(String(1024), nullable=False)
    output: Mapped[str] = mapped_column(String(1100), nullable=False)
    cover_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[AnimeItemStatus] = mapped_column(String(16), nullable=False)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    #: The runner's process while it runs, so a restart can stop one that was left behind.
    pid: Mapped[int | None] = mapped_column(Integer, nullable=True)

    def __repr__(self) -> str:
        return f"<AnimeItem id={self.id} anime_id={self.anime_id!r} number={self.number} status={self.status}>"
