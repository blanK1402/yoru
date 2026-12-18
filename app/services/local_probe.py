"""What the app learns from the local videos: their length and a thumbnail, from ffprobe and ffmpeg.

One background thread does it, one video at a time, for the new videos (``pending``). A video
plays from its own file, as it is: nothing is converted.
"""

import json
import logging
import subprocess
import threading
import time
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.local_media import LocalVideo
from app.services import download_location

logger = logging.getLogger(__name__)

#: The thumbnail is the frame at this share of the video, past the intro of most episodes.
THUMBNAIL_AT = 0.2
THUMBNAIL_WIDTH = 480

_wake = threading.Event()
#: Set while the local media folder must not change under the worker: it takes no new video.
_hold = threading.Event()
#: Set while the worker probes a video, so a hold can wait for it to finish.
_busy = threading.Event()


def thumbnail_path(video_id: int) -> Path:
    return download_location.local_media_dir() / "thumbnails" / f"{video_id}.jpg"


def remove_derived_files(video: LocalVideo) -> None:
    """Deletes the thumbnail of a video, and the subtitles written by older versions (they are
    now read from the file). The original stays."""
    thumbnail_path(video.id).unlink(missing_ok=True)
    subtitles = download_location.local_media_dir() / "subtitles"
    for old in subtitles.glob(f"{video.id}.*.vtt"):
        old.unlink(missing_ok=True)


def _run(command: list[str | Path]) -> str:
    # UTF-8: the metadata of a file can hold any character, and the Windows code page would fail on
    # some of them (the video then ends up failed).
    result = subprocess.run(
        [str(part) for part in command],
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or f"{command[0]} failed")
    return result.stdout


def probe_duration(path: Path) -> float:
    """The length of the file in seconds. Raises RuntimeError when ffprobe cannot read it."""
    output = _run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", path])
    return float(json.loads(output).get("format", {}).get("duration") or 0)


def make_thumbnail(source: Path, target: Path, duration: float) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    # fmt: off
    _run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{duration * THUMBNAIL_AT:.2f}", "-i", source,
            "-frames:v", "1", "-vf", f"scale={THUMBNAIL_WIDTH}:-2", "-q:v", "4",
            target,
        ]
    )
    # fmt: on


def wake() -> None:
    """Tells the worker there is new work."""
    _wake.set()


def hold(timeout: float) -> bool:
    """Stops the worker from taking new videos, and waits up to ``timeout`` seconds for the one it
    is doing to end. ``False`` when it does not end in time: the worker keeps going.

    The caller holds it while it moves the local media folder, so no file is written to the old one
    meanwhile, and releases it with ``resume``.
    """
    _hold.set()
    deadline = time.monotonic() + timeout
    while _busy.is_set():
        if time.monotonic() > deadline:
            _hold.clear()
            _wake.set()
            return False
        time.sleep(0.1)
    return True


def resume() -> None:
    """Lets the worker take videos again, after a ``hold``."""
    _hold.clear()
    _wake.set()


def start_worker() -> None:
    threading.Thread(target=_work, name="local-media", daemon=True).start()


def _work() -> None:
    if not settings.local_media_worker:
        logger.info("Local media worker disabled (LOCAL_MEDIA_WORKER=false)")
        return
    while True:
        _wake.clear()
        while _process_next():
            pass
        _wake.wait()


def _process_next() -> bool:
    """Probes the next new video. ``False`` when there is none, or while the worker is held."""
    # Busy is marked before the hold is read: a hold that comes in between waits for this call
    # instead of letting it start a video after the folder has moved.
    _busy.set()
    try:
        if _hold.is_set():
            return False
        with SessionLocal() as db:
            video = db.scalars(
                select(LocalVideo)
                .where(LocalVideo.status == "pending")
                .order_by(LocalVideo.folder_id, LocalVideo.relative_path)
                .limit(1)
            ).first()
            if video is None:
                return False
            _probe_video(db, video)
            return True
    finally:
        _busy.clear()


def _probe_video(db: Session, video: LocalVideo) -> None:
    """Reads the length and makes the thumbnail. The video is ready when it can be read."""
    source = video.source
    try:
        duration = probe_duration(source)
        video.duration = round(duration)
        try:
            make_thumbnail(source, thumbnail_path(video.id), duration)
        except RuntimeError:
            logger.warning("No thumbnail for %s", source)
        video.location = str(source)
        video.status = "ready"
    except Exception:
        logger.exception("Could not read %s", source)
        video.status = "failed"
    db.commit()
