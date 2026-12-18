"""ORM model of the anime library: what is known of the series kept in a local folder."""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import ARRAY, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.local_media import LocalFolder


class AnimeSeries(Base):
    """The series of one local folder, as reanime describes it. A folder downloaded from reanime
    gets its row when its episodes are queued; a folder without one (from before the library) is
    shown by the folder's name."""

    __tablename__ = "anime_series"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    folder_id: Mapped[int] = mapped_column(
        ForeignKey("local_folders.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    #: reanime's ID of the series (a slug), which links it to `anime_listings` for the titles of its
    #: episodes. Two PCs know the same series by it.
    anime_id: Mapped[str | None] = mapped_column(String(120), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    #: The title in Japanese, when reanime has it.
    native_title: Mapped[str | None] = mapped_column(String(300), nullable=True)
    #: Address of the cover on the internet; the library keeps a copy (`asset_service.poster_path`).
    cover_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    genres: Mapped[list[str]] = mapped_column(
        ARRAY(String(64)), nullable=False, server_default="{}"
    )
    year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    #: `TV`, `MOVIE`, `OVA`... as reanime gives it.
    format: Mapped[str | None] = mapped_column(String(32), nullable=True)
    #: reanime's status: `Releasing` while it airs, `Finished`, `Not yet released`...
    status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    #: When reanime was last asked for its status and episodes (`anime_service.refresh_airing`).
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    folder: Mapped["LocalFolder"] = relationship(back_populates="series")

    def __repr__(self) -> str:
        return f"<AnimeSeries folder_id={self.folder_id} anime_id={self.anime_id!r}>"
