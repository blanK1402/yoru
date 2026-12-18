"""The anime library: the series of the local folders and their episodes.

Everyone signed in sees the library; only administrators remove series. A series joins the library
by itself, when its download is queued. The poster needs no account, since an ``<img>`` cannot
send the header.
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.auth import CurrentUser, require_admin
from app.api.lookup import found
from app.core.database import get_db
from app.models.local_media import LocalFolder
from app.schemas.anime_library import AnimeRefreshRead, AnimeSeriesCard, AnimeSeriesRead
from app.schemas.common import Message
from app.services import anime_library, anime_service, local_media_service

router = APIRouter(prefix="/anime-library", tags=["anime-library"])

DbSession = Annotated[Session, Depends(get_db)]


@router.get("", response_model=list[AnimeSeriesCard], summary="The series of the library")
def list_series(db: DbSession, user: CurrentUser) -> list[dict[str, Any]]:
    """Every series, with how much of it the signed-in user has watched and where they left it."""
    return anime_library.list_series(db, user.id)


@router.get(
    "/refresh",
    response_model=AnimeRefreshRead,
    summary="How the refresh of the airing series goes",
    dependencies=[Depends(require_admin)],
)
def refresh_state() -> dict[str, Any]:
    return anime_service.refresh_state()


@router.post(
    "/refresh",
    response_model=AnimeRefreshRead,
    status_code=202,
    summary="Ask reanime again for the series that air",
    dependencies=[Depends(require_admin)],
)
def start_refresh() -> dict[str, Any]:
    """Starts it in the background (reanime takes about a minute per series); nothing else asks
    reanime by itself. One already running is left as it is."""
    anime_service.start_refresh()
    return anime_service.refresh_state()


@router.get("/{series_id}", response_model=AnimeSeriesRead, summary="A series and its episodes")
def read_series(series_id: int, db: DbSession, user: CurrentUser) -> dict[str, Any]:
    folder = found(db.get(LocalFolder, series_id), "series_not_found")
    return anime_library.series_detail(db, folder, user.id)


@router.delete(
    "/{series_id}",
    response_model=Message,
    summary="Take a series out of the library",
    dependencies=[Depends(require_admin)],
)
def remove_series(series_id: int, db: DbSession) -> Message:
    """The files on disk stay; only the thumbnails the app made are deleted."""
    local_media_service.remove_folder(db, found(db.get(LocalFolder, series_id), "series_not_found"))
    return Message(message="Series removed")


@router.get(
    "/{series_id}/poster",
    response_class=FileResponse,
    summary="The picture of a series",
)
def read_poster(series_id: int, db: DbSession) -> FileResponse:
    """Its cover from reanime, downloaded the first time it is asked for if it is not cached."""
    folder = found(db.get(LocalFolder, series_id), "series_not_found")
    return FileResponse(found(anime_library.poster_file(folder, download=True), "no_image"))
