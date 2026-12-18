"""Anime from reanime: search by name, a title's page, the top, the home lists, the weekly
schedule, the episodes of a title, and the downloads."""

from typing import Annotated, Any

from fastapi import APIRouter, Path, Query
from fastapi.concurrency import run_in_threadpool

from app.core.errors import ApiError
from app.schemas.anime import (
    ANIME_ID_PATTERN,
    AnimeCountRead,
    AnimeDiscardWrite,
    AnimeDownloadWrite,
    AnimeEpisodesRead,
    AnimeItemRead,
    AnimeListRead,
    AnimeScheduleRead,
    AnimeSearchRead,
    AnimeSettingsRead,
    AnimeSettingsWrite,
    AnimeTitleRead,
    AnimeTopRead,
    HomeList,
    TopPeriod,
)
from app.services import anime_queue, anime_service
from app.services.anime_service import AnimeError, AnimeUnavailable

router = APIRouter(prefix="/anime", tags=["anime"])

AnimeIdPath = Annotated[str, Path(pattern=ANIME_ID_PATTERN, max_length=120)]


def _refused(exc: AnimeError) -> ApiError:
    if isinstance(exc, AnimeUnavailable):
        return ApiError.from_error(503, exc)
    if exc.code == "anime_not_found":
        return ApiError.from_error(404, exc)
    return ApiError.from_error(422, exc)


def _settings() -> AnimeSettingsRead:
    return AnimeSettingsRead(
        threads=anime_service.threads(),
        speed_limit=anime_service.speed_limit(),
    )


@router.get("/settings", response_model=AnimeSettingsRead, summary="Anime settings")
def read_settings() -> AnimeSettingsRead:
    return _settings()


@router.put(
    "/settings",
    response_model=AnimeSettingsRead,
    summary="Choose the segments at once and the speed limit of the anime downloads",
)
def write_settings(payload: AnimeSettingsWrite) -> AnimeSettingsRead:
    try:
        if payload.threads is not None:
            anime_service.save_threads(payload.threads)
        if payload.speed_limit is not None:
            anime_service.save_speed_limit(payload.speed_limit)
    except AnimeError as exc:
        raise _refused(exc) from exc
    return _settings()


@router.get("/search", response_model=AnimeSearchRead, summary="Search anime by name")
async def search(
    q: Annotated[str, Query(min_length=1, max_length=200, description="Name of the anime")],
) -> AnimeSearchRead:
    try:
        hits = await run_in_threadpool(anime_service.search, q)
    except AnimeError as exc:
        raise _refused(exc) from exc
    return AnimeSearchRead(results=hits)


@router.get("/top", response_model=AnimeTopRead, summary="reanime's 10 most watched anime")
async def top(period: TopPeriod = "today") -> AnimeTopRead:
    try:
        results = await run_in_threadpool(anime_service.top, period)
    except AnimeError as exc:
        raise _refused(exc) from exc
    return AnimeTopRead(period=period, results=results)


@router.get(
    "/lists/{name}",
    response_model=AnimeListRead,
    summary="A list of reanime's home page: latest aired, new on the site or upcoming",
)
async def home_list(
    name: HomeList,
    cursor: Annotated[
        str | None,
        Query(max_length=200, description="The `next_cursor` of the previous part"),
    ] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 24,
) -> AnimeListRead:
    try:
        page = await run_in_threadpool(anime_service.home_list, name, cursor, limit)
    except AnimeError as exc:
        raise _refused(exc) from exc
    return AnimeListRead(name=name, **page)


@router.get("/schedule", response_model=AnimeScheduleRead, summary="The episodes that air in a week")
async def schedule(
    week: Annotated[int, Query(ge=-8, le=8, description="0 this week, -1 the last one, 1 the next")] = 0,
    tz: Annotated[
        str,
        Query(min_length=1, max_length=64, description="IANA time zone of the dates, such as America/Havana"),
    ] = "UTC",
) -> AnimeScheduleRead:
    try:
        return AnimeScheduleRead(**await run_in_threadpool(anime_service.schedule, week, tz))
    except AnimeError as exc:
        raise _refused(exc) from exc


@router.get(
    "/titles/{anime_id}",
    response_model=AnimeTitleRead,
    summary="An anime as its page describes it: synopsis, studios, tags, relations",
)
async def title(anime_id: AnimeIdPath) -> AnimeTitleRead:
    try:
        return AnimeTitleRead(**await run_in_threadpool(anime_service.title, anime_id))
    except AnimeError as exc:
        raise _refused(exc) from exc


@router.get(
    "/{anime_id}/episodes",
    response_model=AnimeEpisodesRead,
    summary="The episodes of an anime",
)
async def episodes(anime_id: AnimeIdPath) -> AnimeEpisodesRead:
    try:
        items = await run_in_threadpool(anime_service.episodes, anime_id)
    except AnimeError as exc:
        raise _refused(exc) from exc
    return AnimeEpisodesRead(anime_id=anime_id, episodes=items)


@router.get("/downloads", response_model=list[AnimeItemRead], summary="The download queue")
def list_downloads() -> list[dict[str, Any]]:
    return anime_queue.list_items()


@router.post(
    "/downloads",
    response_model=list[AnimeItemRead],
    status_code=201,
    summary="Queue the episodes of an anime",
)
async def queue_download(payload: AnimeDownloadWrite) -> list[dict[str, Any]]:
    try:
        return await run_in_threadpool(
            anime_queue.enqueue,
            payload.anime_id,
            payload.title,
            payload.episodes,
            payload.audio,
            payload.quality,
            payload.cover,
            payload.model_dump(include={"native_title", "description", "genres", "year", "format", "status"}),
        )
    except AnimeError as exc:
        raise _refused(exc) from exc


ItemIdPath = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")]


@router.post("/downloads/pause-all", response_model=AnimeCountRead, summary="Pause every episode")
def pause_all_downloads() -> dict[str, int]:
    return {"count": anime_queue.pause_all()}


@router.post("/downloads/resume-all", response_model=AnimeCountRead, summary="Resume every episode")
def resume_all_downloads() -> dict[str, int]:
    return {"count": anime_queue.resume_all()}


@router.post("/downloads/retry-all", response_model=AnimeCountRead, summary="Queue every failed episode again")
def retry_all_downloads() -> dict[str, int]:
    return {"count": anime_queue.retry_all()}


@router.post("/downloads/clear", response_model=AnimeCountRead, summary="Stop and remove the waiting and running episodes")
def clear_downloads() -> dict[str, int]:
    return {"count": anime_queue.clear_queue()}


@router.post("/downloads/discard", response_model=AnimeCountRead, summary="Take finished and failed episodes out of the list")
def discard_downloads(payload: AnimeDiscardWrite) -> dict[str, int]:
    return {"count": anime_queue.discard(payload.ids)}


@router.post("/downloads/{item_id}/retry", response_model=AnimeItemRead, summary="Queue a failed episode again")
def retry_download(item_id: ItemIdPath) -> dict[str, Any]:
    try:
        return anime_queue.retry(item_id)
    except AnimeError as exc:
        raise _refused(exc) from exc


@router.post("/downloads/{item_id}/pause", response_model=AnimeItemRead, summary="Pause an episode")
def pause_download(item_id: ItemIdPath) -> dict[str, Any]:
    try:
        return anime_queue.pause(item_id)
    except AnimeError as exc:
        raise _refused(exc) from exc


@router.post(
    "/downloads/{item_id}/resume", response_model=AnimeItemRead, summary="Resume an episode"
)
def resume_download(item_id: ItemIdPath) -> dict[str, Any]:
    try:
        return anime_queue.resume(item_id)
    except AnimeError as exc:
        raise _refused(exc) from exc


@router.post(
    "/downloads/{item_id}/cancel", response_model=AnimeItemRead, summary="Cancel an episode"
)
def cancel_download(item_id: ItemIdPath) -> dict[str, Any]:
    try:
        return anime_queue.cancel(item_id)
    except AnimeError as exc:
        raise _refused(exc) from exc
