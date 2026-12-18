"""Anime from reanime: what the search and the episodes return, and what a download asks for."""

from typing import Literal

from pydantic import BaseModel, Field

from app.services.anime_service import MAX_EPISODES

#: reanime's anime IDs: lowercase slugs.
ANIME_ID_PATTERN = r"^[a-z0-9][a-z0-9-]*$"


class AnimeNextEpisodeRead(BaseModel):
    number: int
    #: When it airs, ISO 8601.
    airing_at: str


class AnimeHitRead(BaseModel):
    anime_id: str
    title: str
    #: The title in Japanese.
    native_title: str | None = None
    year: int | None = None
    format: str | None = None
    status: str | None = None
    episodes: int | None = None
    subbed: int | None = None
    dubbed: int | None = None
    cover: str | None = None
    genres: list[str] = []
    #: The synopsis, as plain text.
    description: str | None = None
    #: The wide picture, when the title has one.
    banner: str | None = None
    #: AniList's average score, 1-100.
    score: int | None = None
    popularity: int | None = None
    next_episode: AnimeNextEpisodeRead | None = None


class AnimeSearchRead(BaseModel):
    results: list[AnimeHitRead]


# ---------------------------------------------------------------- what reanime shows

TopPeriod = Literal["today", "week", "month"]
HomeList = Literal["latest-aired", "new-on-site", "upcoming"]


class AnimeRankedRead(AnimeHitRead):
    #: 1 is the most watched of the period.
    rank: int


class AnimeTopRead(BaseModel):
    period: TopPeriod
    results: list[AnimeRankedRead]


class AnimeListItemRead(AnimeHitRead):
    #: In `latest-aired`: the episode that came out, its title and when (ISO 8601).
    episode: int | None = None
    episode_title: str | None = None
    aired_at: str | None = None


class AnimeListRead(BaseModel):
    #: Which of the home lists it is.
    name: HomeList
    results: list[AnimeListItemRead]
    #: Ask again with `cursor` set to it for the next part; `None` when this is the last one.
    next_cursor: str | None = None


class AnimeScheduledRead(AnimeHitRead):
    episode: int | None = None
    #: When it airs, ISO 8601 in the time zone asked for.
    airs_at: str | None = None
    aired: bool = False


class AnimeScheduleDayRead(BaseModel):
    #: `YYYY-MM-DD`.
    date: str
    episodes: list[AnimeScheduledRead]


class AnimeScheduleRead(BaseModel):
    week_start: str
    week_end: str
    timezone: str
    days: list[AnimeScheduleDayRead]


class AnimeRankingRead(BaseModel):
    rank: int
    #: AniList's words: `highest rated all time`, `most popular`...
    context: str
    year: int | None = None
    season: str | None = None


class AnimeRelationRead(AnimeHitRead):
    #: `SEQUEL`, `PREQUEL`, `SIDE_STORY`...
    relation: str | None = None


class AnimeTitleRead(AnimeHitRead):
    """An anime as its page on reanime describes it."""

    synonyms: list[str] = []
    season: str | None = None
    #: `YYYY-MM-DD` (`YYYY-MM` or `YYYY` when the day is not known).
    start_date: str | None = None
    end_date: str | None = None
    #: Minutes of an episode.
    duration: int | None = None
    source: str | None = None
    country: str | None = None
    rating: str | None = None
    studios: list[str] = []
    #: AniList's tags that are not spoilers, the most relevant first.
    tags: list[str] = []
    favourites: int | None = None
    #: The last episode out on reanime.
    last_episode: int | None = None
    #: The address of its trailer (YouTube or Dailymotion).
    trailer: str | None = None
    relations: list[AnimeRelationRead] = []
    rankings: list[AnimeRankingRead] = []


class AnimeEpisodeRead(BaseModel):
    number: int
    title: str
    aired: str | None = None
    filler: bool = False
    subbed: bool = True
    dubbed: bool = False


class AnimeEpisodesRead(BaseModel):
    anime_id: str
    episodes: list[AnimeEpisodeRead]


class AnimeSettingsRead(BaseModel):
    #: Segments downloaded at the same time.
    threads: int = 8
    #: Speed of the episode in KB/s. 0: no limit.
    speed_limit: int = 0


class AnimeSettingsWrite(BaseModel):
    """Only the fields sent are changed, so each Save button of the page leaves the others alone."""

    # The service checks the ranges and answers with a message.
    threads: int | None = None
    speed_limit: int | None = None


class AnimeDownloadWrite(BaseModel):
    anime_id: str = Field(pattern=ANIME_ID_PATTERN, max_length=120)
    title: str = Field(default="", max_length=300)
    episodes: list[int] = Field(min_length=1, max_length=MAX_EPISODES)
    #: `jpn` the Japanese audio, `eng` the English dub, `dual` both. The subtitles go into the MKV
    #: as tracks of their own.
    audio: Literal["jpn", "eng", "dual"] = "jpn"
    #: `best`, or the highest at or below that height.
    quality: Literal["best", "1080", "720", "480", "360"] = "best"
    #: The cover of the title, shown beside its episodes in the queue and in the library.
    cover: str | None = Field(default=None, max_length=500, pattern=r"^https://")
    #: What the search said of the title, kept by the library.
    native_title: str | None = Field(default=None, max_length=300)
    description: str | None = Field(default=None, max_length=4000)
    genres: list[str] = Field(default_factory=list, max_length=12)
    year: int | None = Field(default=None, ge=1900, le=2200)
    format: str | None = Field(default=None, max_length=32)
    #: Whether it airs: `Releasing`, `Finished`...
    status: str | None = Field(default=None, max_length=32)


class AnimeDiscardWrite(BaseModel):
    """Episodes to take out of the list. Only finished and failed ones are removed."""

    ids: list[str] = Field(max_length=500)


class AnimeCountRead(BaseModel):
    """How many episodes a queue-wide action changed."""

    count: int


class AnimeItemRead(BaseModel):
    """One episode in the download queue."""

    id: str
    anime_id: str
    title: str
    number: int
    audio: str
    quality: str
    folder: str
    cover: str | None = None
    #: The MKV the episode ends up as.
    output: str
    status: Literal["queued", "running", "paused", "done", "failed"]
    #: While it runs: `resolving`, `download` or `compile`.
    stage: str | None = None
    #: Progress of the current stage, from 0 to 100.
    percent: float
    segments_done: int
    segments_total: int
    bytes_done: int
    #: Estimated size of the episode; None until the first segment arrives.
    bytes_total: int | None = None
    #: Bytes per second.
    speed: int | None = None
    #: Seconds left.
    eta: int | None = None
    #: Why it failed, when it did.
    message: str | None = None
    #: Something to know about a download that went on, such as a missing audio track.
    note: str | None = None
    created: float
