"""Endpoints of the episodes of the anime library: their files, tracks, thumbnails and where each
user left them. The series themselves are in `anime_library`."""

from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session
from subs_kit import tracks as media_tracks

from app.api.auth import get_current_user, require_self_or_admin
from app.api.lookup import found
from app.core.database import get_db
from app.core.errors import ApiError
from app.models.local_media import LocalVideo
from app.schemas.local_media import LocalVideoRead
from app.schemas.media_tracks import AudioTrackRead, MediaTracksRead, SubtitleTrackRead
from app.schemas.watched_video import WatchedVideoCreate, WatchedVideoRead
from app.services import (
    download_location,
    local_media_service as service,
    local_probe,
    watch_service,
)

router = APIRouter(tags=["local-media"])

DbSession = Annotated[Session, Depends(get_db)]
AudioQuery = Annotated[int, Query(ge=0, description="Audio track, from the tracks of the video.")]
UserQuery = Annotated[int | None, Query(ge=1, description="Adds where this user left each video.")]


def _video_read(video: LocalVideo, position: int = 0) -> LocalVideoRead:
    read = LocalVideoRead.model_validate(video)
    read.last_position = position
    return read


_MEDIA_TYPES = {".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska"}


def _playable_path(video: LocalVideo) -> Path:
    """The file a player gets: the video's own file. A copy from before the conversion module was
    removed is still used where the video has one."""
    if video.location and Path(video.location).is_file():
        return Path(video.location)
    if video.source.is_file():
        return video.source
    raise ApiError(404, "file_not_found")


def _media_type(path: Path) -> str:
    return _MEDIA_TYPES.get(path.suffix.lower(), "video/mp4")


def tracks_read(path: Path, beside: Path | None = None) -> MediaTracksRead:
    """The tracks of a file, as the API gives them (`beside`: the file whose folder has the
    subtitle files, when it is not the one played)."""
    tracks = media_tracks.tracks_of(path, beside)
    return MediaTracksRead(
        audio=[
            AudioTrackRead(
                index=track.index,
                language=track.language,
                title=track.title,
                channels=track.channels,
            )
            for track in tracks.audio
        ],
        subtitles=[
            SubtitleTrackRead(
                id=track.id,
                language=track.language,
                title=track.title,
                source=track.source,
                format=track.format,
            )
            for track in tracks.subtitles
        ],
    )


def subtitles_response(path: Path, track_id: str, beside: Path | None = None) -> Response:
    text = media_tracks.subtitle_vtt(path, track_id, download_location.track_cache_dir(), beside)
    return Response(content=text, media_type="text/vtt", headers={"Cache-Control": "no-cache"})


@router.get("/local-videos/{video_id}", response_model=LocalVideoRead, summary="Get a local video", dependencies=[Depends(require_self_or_admin)])
def read_video(video_id: int, db: DbSession, user_id: UserQuery = None) -> LocalVideoRead:
    video = found(db.get(LocalVideo, video_id), "video_not_found")
    positions = service.watch_positions(db, user_id, [video])
    return _video_read(video, positions.get(video.id, 0))


@router.get(
    "/local-videos/{video_id}/file",
    response_class=FileResponse,
    summary="Stream a local video",
)
def read_video_file(
    video_id: int,
    db: DbSession,
    audio: AudioQuery = 0,
) -> FileResponse:
    """Streams the file of the video: its MP4 when ready, else its original. Range requests let
    the player seek."""
    path = media_tracks.select_audio(
        _playable_path(found(db.get(LocalVideo, video_id), "video_not_found")),
        audio,
        download_location.track_cache_dir(),
    )
    return FileResponse(path, media_type=_media_type(path))


@router.get(
    "/local-videos/{video_id}/tracks",
    response_model=MediaTracksRead,
    summary="Audio and subtitle tracks of a local video",
    dependencies=[Depends(get_current_user)],
)
def read_video_tracks(video_id: int, db: DbSession) -> MediaTracksRead:
    """Audio tracks of the file, and its subtitles: the ones inside it and the files beside."""
    video = found(db.get(LocalVideo, video_id), "video_not_found")
    return tracks_read(_playable_path(video), beside=video.source)


@router.get(
    "/local-videos/{video_id}/subtitles/{track_id}",
    response_class=Response,
    summary="WebVTT subtitles of a local video",
)
def read_video_subtitles(video_id: int, track_id: str, db: DbSession) -> Response:
    video = found(db.get(LocalVideo, video_id), "video_not_found")
    return subtitles_response(_playable_path(video), track_id, beside=video.source)


@router.get(
    "/local-videos/{video_id}/thumbnail",
    response_class=FileResponse,
    summary="Thumbnail of a local video",
)
def read_video_thumbnail(video_id: int) -> FileResponse:
    path = local_probe.thumbnail_path(video_id)
    if not path.is_file():
        raise ApiError(404, "no_thumbnail")
    return FileResponse(path, media_type="image/jpeg")


@router.post(
    "/users/{user_id}/local-watched-videos",
    response_model=WatchedVideoRead,
    status_code=status.HTTP_201_CREATED,
    summary="Report the position of a local video that is playing",
    dependencies=[Depends(require_self_or_admin)],
)
def register_watch(user_id: int, payload: WatchedVideoCreate, db: DbSession) -> WatchedVideoRead:
    """Same as the YouTube videos: the server counts the seconds watched between reports."""
    watch = found(
        watch_service.register_watch(
            db,
            user_id=user_id,
            video_id=payload.video_id,
            position=payload.position,
        ),
        "user_or_video_not_found",
    )
    return WatchedVideoRead.model_validate(watch)


@router.get(
    "/users/{user_id}/local-watched-videos/{video_id}",
    response_model=WatchedVideoRead,
    summary="Get where a user left a local video",
    dependencies=[Depends(require_self_or_admin)],
)
def read_watch(user_id: int, video_id: int, db: DbSession) -> WatchedVideoRead:
    watch = found(
        watch_service.get_watch(db, user_id=user_id, video_id=video_id),
        "watched_video_not_found",
    )
    return WatchedVideoRead.model_validate(watch)
