"""The anime download queue.

The ``anime_items`` table is the queue: one row per episode asked for, with its state. Only what
cannot be a column is kept in memory: the downloads running now (with their progress, which changes
several times a second) and a worker that takes the queued episodes one at a time, the oldest anime
first and its episodes from the lowest number.

States: ``queued`` (waiting), ``running``, ``paused`` (frozen if it was running, still waiting if it
was not), ``done`` (the file is on disk) and ``failed``. A restart puts ``running`` back to
``queued``; the segments already saved are kept, so the episode carries on.
"""

import logging
import threading
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, cast

from reanime_kit import DownloadResult, EpisodeDownload
from reanime_kit.process import is_runner, stop_left_behind
from sqlalchemy import CursorResult, delete, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.anime_item import AnimeItem
from app.services import anime_library
from app.services.anime_service import (
    AUDIO_MODES,
    MAX_EPISODES,
    QUALITIES,
    AnimeError,
    check_ready,
    check_slug,
    control,
    limits_file,
    output_path,
    parts_dir,
    python_path,
    speed_limit,
    threads,
    title_folder,
    write_limits,
)

logger = logging.getLogger(__name__)

#: The states of an episode that is in the queue.
ACTIVE = ("queued", "running", "paused")

_cond = threading.Condition(threading.RLock())
#: The downloads running now, by the id of their row.
_running: dict[str, EpisodeDownload] = {}
#: Running downloads to remove from the queue once their process has stopped.
_cancelled: set[str] = set()
_worker: threading.Thread | None = None


def _now() -> datetime:
    return datetime.now(UTC)


# ---------------------------------------------------------------- what the pages show


def _view(row: AnimeItem, download: EpisodeDownload | None = None) -> dict[str, Any]:
    """An episode as the API shows it: its row, with the progress of its download if it has one."""
    progress = download.progress if download is not None else None
    done = row.status == "done"
    return {
        "id": row.id,
        "anime_id": row.anime_id,
        "title": row.title,
        "number": row.number,
        "audio": row.audio,
        "quality": row.quality,
        "folder": row.folder,
        "output": row.output,
        "cover": row.cover_url,
        "status": row.status,
        "stage": progress.stage if progress else None,
        "percent": 100.0 if done else round(progress.percent, 1) if progress else 0.0,
        "segments_done": progress.segments_done if progress else 0,
        "segments_total": progress.segments_total if progress else 0,
        "bytes_done": progress.bytes_done if progress else 0,
        "bytes_total": progress.bytes_total if progress else None,
        "speed": progress.speed if progress and row.status == "running" else None,
        "eta": progress.eta if progress and row.status == "running" else None,
        "message": row.message,
        "note": (progress.note if progress else None) or row.note,
        "created": row.created_at.timestamp(),
    }


def _arrivals(rows: list[AnimeItem]) -> dict[str, datetime]:
    """When each anime came into the queue: the earliest time of its episodes."""
    arrived: dict[str, datetime] = {}
    for row in rows:
        arrived[row.anime_id] = min(arrived.get(row.anime_id, row.created_at), row.created_at)
    return arrived


def _in_order(rows: list[AnimeItem]) -> list[AnimeItem]:
    """The queue's order: the animes by arrival, then the episodes of each from the lowest number.
    Only one episode runs at a time, so an anime finishes before the next one starts."""
    arrived = _arrivals(rows)
    return sorted(rows, key=lambda row: (arrived[row.anime_id], row.anime_id, row.number))


def _prune_finished(db: Session) -> None:
    """Takes out every anime whose episodes are all finished: its folder leaves the list."""
    pending = select(AnimeItem.anime_id).where(AnimeItem.status != "done")
    db.execute(
        delete(AnimeItem).where(AnimeItem.status == "done", AnimeItem.anime_id.not_in(pending))
    )
    db.commit()


def list_items() -> list[dict[str, Any]]:
    """The episodes of the queue, in the order they are taken."""
    with _cond, SessionLocal() as db:
        _prune_finished(db)
        rows = _in_order(list(db.scalars(select(AnimeItem))))
        return [_view(row, _running.get(row.id)) for row in rows]


# ---------------------------------------------------------------- asking for episodes


def enqueue(
    anime_id: str,
    title: str,
    episode_numbers: list[int],
    audio: str,
    quality: str,
    cover: str | None = None,
    info: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Queues the chosen episodes. The title's folder joins the anime library at once, with ``info``
    (what the search said of the title: Japanese title, synopsis, genres, year, format) and the
    cover. An episode already waiting, running or paused is left as it is, and one whose file is
    already on disk is not downloaded again. Returns the episodes that were queued."""
    check_slug(anime_id)
    numbers = sorted(set(episode_numbers))
    if not numbers or numbers[0] < 1 or len(numbers) > MAX_EPISODES:
        raise AnimeError("anime_choose_episode")
    if audio not in AUDIO_MODES:
        raise AnimeError("anime_audio_invalid")
    if quality not in QUALITIES:
        raise AnimeError("anime_quality_invalid")
    check_ready()
    name = title.strip()[:300] or anime_id
    path = title_folder(anime_id, name)
    cover_url = cover if cover and cover.startswith("https://") else None
    try:
        anime_library.register_download(
            path, anime_id, name, {**(info or {}), "cover_url": cover_url}
        )
    except Exception:
        # The download does not depend on the library: the folder is read again when an episode ends.
        logger.exception("%s could not join the library", path)

    with _cond, SessionLocal() as db:
        rows = db.scalars(
            select(AnimeItem)
            .where(AnimeItem.anime_id == anime_id, AnimeItem.number.in_(numbers))
            .order_by(AnimeItem.created_at)
        )
        by_number = {row.number: row for row in rows}
        if all(by_number.get(n) is not None and by_number[n].status in ACTIVE for n in numbers):
            raise AnimeError("anime_already_queued")
        queued: list[AnimeItem] = []
        now = _now()
        for number in numbers:
            row = by_number.get(number)
            if row is not None and row.status in ACTIVE:
                continue
            output = output_path(path, name, number)
            if output.is_file():
                continue
            if row is None:
                row = AnimeItem(id=uuid.uuid4().hex, anime_id=anime_id, number=number)
                db.add(row)
            row.title, row.audio, row.quality = name, audio, quality
            row.folder, row.output = str(path), str(output)
            row.cover_url = cover_url or row.cover_url
            row.status = "queued"
            row.message = row.note = row.pid = None
            row.created_at = now
            queued.append(row)
        _prune_finished(db)
        db.commit()
        views = [_view(row) for row in _in_order(queued)]
        _cond.notify_all()
    _ensure_worker()
    return views


# ---------------------------------------------------------------- the worker


def _ensure_worker() -> None:
    """Starts the single worker if it is not running."""
    global _worker
    with _cond:
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=_work, name="anime-downloads", daemon=True)
            _worker.start()


def _take_next() -> tuple[str, EpisodeDownload] | None:
    """Starts the next queued episode and returns its id and download; None when none is queued.
    An episode that cannot start is marked as failed and the next one is tried. Lock held."""
    while True:
        with SessionLocal() as db:
            everything = list(db.scalars(select(AnimeItem)))
            queued = [row for row in everything if row.status == "queued"]
            if not queued:
                return None
            arrived = _arrivals(everything)
            row = min(queued, key=lambda r: (arrived[r.anime_id], r.anime_id, r.number))
            # The file the runner reads the limit from must agree with the setting when it starts.
            write_limits()
            download = EpisodeDownload(
                row.anime_id,
                row.number,
                title=row.title,
                audio=row.audio,
                quality=row.quality,
                output=Path(row.output),
                parts=parts_dir(row.anime_id, row.number, row.quality, row.audio),
                threads=threads(),
                # Bytes a second for the whole episode; 0 is no limit. The runner reads the limit
                # again from the file while it downloads, so a change applies at once.
                speed_limit=speed_limit() * 1024,
                limits_file=limits_file(),
                base_url=settings.anime_base_url,
                proxy=settings.proxy,
                python=python_path(),
            )
            try:
                download.start()
            except Exception as exc:
                logger.exception("anime episode %s did not start", row.id)
                row.status = "failed"
                row.message = (str(exc) or type(exc).__name__)[:300]
                db.commit()
                continue
            row.status = "running"
            row.pid = download.pid
            db.commit()
            _running[row.id] = download
            return row.id, download


def _finish(item_id: str, download: EpisodeDownload, result: DownloadResult) -> str | None:
    """Records how an episode ended. Returns its folder when it finished."""
    with _cond:
        _running.pop(item_id, None)
        cancelled = item_id in _cancelled or result.cancelled
        _cancelled.discard(item_id)
        with SessionLocal() as db:
            row = db.get(AnimeItem, item_id)
            if row is None:
                return None
            row.pid = None
            folder = None
            if cancelled:
                # The episode leaves the queue. Its saved parts stay on disk, so choosing it again
                # carries on from them.
                db.delete(row)
            elif result.ok:
                row.status, row.message, row.note = "done", None, download.progress.note
                folder = row.folder
            else:
                row.status = "failed"
                row.message = result.error or "The download failed"
                row.note = download.progress.note
                logger.warning("anime episode %s failed: %s", row.id, row.message)
            db.commit()
            if folder:
                _prune_finished(db)
        _cond.notify_all()
        return folder


def _work() -> None:
    while True:
        with _cond:
            job = _take_next()
            while job is None:
                _cond.wait()
                job = _take_next()
        item_id, download = job
        folder: str | None = None
        try:
            # Waiting for the process holds nothing: the queue can be changed meanwhile.
            folder = _finish(item_id, download, download.wait())
        except Exception:  # the worker must keep taking episodes
            logger.exception("anime episode %s stopped", item_id)
            with _cond, SessionLocal() as db:
                _running.pop(item_id, None)
                row = db.get(AnimeItem, item_id)
                if row is not None:
                    row.status, row.pid, row.message = "failed", None, "The download stopped"
                    db.commit()
        if folder:
            # The episode shows in the library at once, not at the next start of the app.
            try:
                anime_library.episode_finished(folder)
            except Exception:
                logger.exception("The library could not read %s", folder)


# ---------------------------------------------------------------- what the user does


def _row(db: Session, item_id: str) -> AnimeItem:
    row = db.get(AnimeItem, item_id)
    if row is None:
        raise AnimeError("anime_not_in_queue")
    return row


def _pause(row: AnimeItem) -> None:
    if row.status not in ("queued", "running"):
        raise AnimeError("anime_pause_state")
    download = _running.get(row.id)
    if download is not None:
        control(download.pause)
    row.status = "paused"


def _resume(row: AnimeItem) -> None:
    if row.status != "paused":
        raise AnimeError("anime_resume_state")
    download = _running.get(row.id)
    if download is not None:
        control(download.resume)
        row.status = "running"
    else:
        row.status = "queued"


def _requeue(db: Session, row: AnimeItem, now: datetime) -> None:
    """Puts a failed episode back in the queue, at the time given."""
    if row.status != "failed":
        raise AnimeError("anime_retry_state")
    twin = db.scalar(
        select(AnimeItem.id).where(
            AnimeItem.anime_id == row.anime_id,
            AnimeItem.number == row.number,
            AnimeItem.id != row.id,
            AnimeItem.status.in_(ACTIVE),
        )
    )
    if twin is not None:
        raise AnimeError("anime_episode_queued")
    row.status = "queued"
    row.message = row.note = row.pid = None
    row.created_at = now


def _stop(db: Session, row: AnimeItem) -> None:
    """Takes an episode out of the queue. A running one leaves once its process has stopped."""
    download = _running.get(row.id)
    if download is not None:
        _cancelled.add(row.id)
        download.cancel()
    else:
        db.delete(row)


def pause(item_id: str) -> dict[str, Any]:
    """Pauses an episode: a waiting one stays where it is, a running one is frozen."""
    with _cond, SessionLocal() as db:
        row = _row(db, item_id)
        _pause(row)
        db.commit()
        return _view(row, _running.get(row.id))


def resume(item_id: str) -> dict[str, Any]:
    """Resumes a paused episode: a frozen one carries on, a waiting one joins the queue again."""
    with _cond, SessionLocal() as db:
        row = _row(db, item_id)
        _resume(row)
        db.commit()
        view = _view(row, _running.get(row.id))
        _cond.notify_all()
    _ensure_worker()  # after a restart with everything paused, no worker was started
    return view


def cancel(item_id: str) -> dict[str, Any]:
    """Cancels an episode: a waiting one leaves the queue, a running one is stopped. The segments
    already saved stay, so queuing it again carries on."""
    with _cond, SessionLocal() as db:
        row = _row(db, item_id)
        if row.status in ("done", "failed"):
            raise AnimeError("anime_ended")
        view = _view(row, _running.get(row.id))
        _stop(db, row)
        db.commit()
        _cond.notify_all()
        return view


def retry(item_id: str) -> dict[str, Any]:
    """Queues a failed episode again, at the end of the queue."""
    with _cond, SessionLocal() as db:
        row = _row(db, item_id)
        _requeue(db, row, _now())
        db.commit()
        view = _view(row)
        _cond.notify_all()
    _ensure_worker()
    return view


def _each(statuses: tuple[str, ...], action: Any) -> int:
    with _cond, SessionLocal() as db:
        rows = _in_order(list(db.scalars(select(AnimeItem).where(AnimeItem.status.in_(statuses)))))
        for row in rows:
            action(db, row)
        db.commit()
        _cond.notify_all()
        return len(rows)


def retry_all() -> int:
    """Queues every failed episode again. Returns how many."""
    now = _now()
    count = _each(("failed",), lambda db, row: _requeue(db, row, now))
    _ensure_worker()
    return count


def pause_all() -> int:
    """Pauses every waiting and running episode. Returns how many."""
    return _each(("queued", "running"), lambda _db, row: _pause(row))


def resume_all() -> int:
    """Resumes every paused episode. Returns how many."""
    count = _each(("paused",), lambda _db, row: _resume(row))
    _ensure_worker()
    return count


def discard(item_ids: list[str]) -> int:
    """Takes the finished and failed episodes out of the list. Their files are not touched.
    Returns how many."""
    with _cond, SessionLocal() as db:
        result = db.execute(
            delete(AnimeItem).where(
                AnimeItem.id.in_(item_ids), AnimeItem.status.in_(("done", "failed"))
            )
        )
        db.commit()
        return cast("CursorResult[Any]", result).rowcount or 0


def clear_queue() -> int:
    """Stops and removes every waiting, running and paused episode. The finished ones stay.
    Returns how many."""
    return _each(ACTIVE, _stop)


# ---------------------------------------------------------------- start-up


def restore_queue() -> None:
    """At start-up: a runner the last run left behind is stopped, so two runs never write the same
    episode, and an episode that was running goes back to the queue. A paused one stays paused."""
    try:
        with SessionLocal() as db:
            for row in db.scalars(select(AnimeItem)):
                if row.pid is not None and is_runner(row.pid):
                    stop_left_behind(row.pid)
                row.pid = None
                if row.status == "running":
                    row.status = "queued"
            db.commit()
            waiting = db.scalar(select(AnimeItem.id).where(AnimeItem.status == "queued"))
    except Exception:
        logger.exception("The anime queue could not be restored")
        return
    if waiting is not None:
        _ensure_worker()
