"""ORM model of the episodes reanime lists for an anime."""

from sqlalchemy import Boolean, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AnimeEpisode(Base):
    """One episode of an anime, as reanime lists it (see `anime_service.episodes`). The rows of an
    anime are replaced together each time reanime is asked again."""

    __tablename__ = "anime_episodes"

    anime_id: Mapped[str] = mapped_column(String(120), primary_key=True)
    number: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    title: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    #: Air date, ``YYYY-MM-DD``.
    aired: Mapped[str | None] = mapped_column(String(10), nullable=True)
    filler: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    subbed: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    dubbed: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")

    def __repr__(self) -> str:
        return f"<AnimeEpisode {self.anime_id!r} #{self.number}>"
