"""Shapes of the anime library: the series, their episodes, and where each user left them."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class AnimeResumeRead(BaseModel):
    """The episode to carry on with: the one last played, or the next one when it was finished."""

    video_id: int
    number: int | None
    title: str
    #: Seconds already seen; 0 for an episode not started.
    position: int
    duration: int
    #: Season (subfolder) of the episode, ``""`` for the top of the series.
    directory: str


class AnimeRefreshRead(BaseModel):
    """The refresh of the airing series: asked again from reanime when an administrator presses the
    button of the library."""

    running: bool
    #: Series already asked, of ``total``; ``failed`` of them could not be.
    done: int
    total: int
    failed: int
    #: When the last refresh ended; None if none has run since the API started.
    finished_at: datetime | None = None


class AnimeSeriesCard(BaseModel):
    """A series as the library shows it, for the signed-in user."""

    id: int
    title: str
    native_title: str | None = None
    #: reanime's ID; None for a folder from before the library.
    anime_id: str | None = None
    year: int | None = None
    format: str | None = None
    #: reanime's status: `Releasing`, `Finished`...; None when not known yet.
    status: str | None = None
    #: Still airing: its new episodes are counted.
    airing: bool = False
    genres: list[str] = []
    #: Whether `/anime-library/{id}/poster` has a picture.
    has_poster: bool
    #: Episodes ready to play.
    episode_count: int
    #: Episodes reanime lists for the series; None when unknown.
    total_episodes: int | None = None
    #: Episodes still being read (length and thumbnail).
    reading_count: int
    watched_count: int
    #: Of an airing series: episodes that came out and are not on this PC.
    new_count: int
    added_at: datetime | None = None
    #: When its last episode arrived.
    updated_at: datetime | None = None
    last_watched_at: datetime | None = None
    resume: AnimeResumeRead | None = None


class AnimeEpisodeRead(BaseModel):
    """An episode of a series. ``missing`` is listed by reanime but not on disk (``id`` is None)."""

    id: int | None
    number: int | None
    #: The title reanime gives it, else the file's name.
    title: str
    file_title: str | None
    directory: str
    duration: int
    status: Literal["pending", "ready", "failed", "missing"]
    position: int
    watched: bool
    is_new: bool
    filler: bool
    aired: str | None = None


class AnimeSeriesRead(AnimeSeriesCard):
    description: str | None = None
    #: The cover on the internet, to download more episodes from the series page.
    cover_url: str | None = None
    #: The folder on this PC.
    path: str
    #: The seasons: subfolders with episodes, ``""`` for the top of the series.
    seasons: list[str]
    episodes: list[AnimeEpisodeRead]
