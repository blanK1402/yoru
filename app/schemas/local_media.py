"""Schemas of the videos of the local folders."""

from pydantic import BaseModel, ConfigDict

from app.models.local_media import LocalVideoStatus


class LocalVideoRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    folder_id: int
    title: str
    #: Subfolder that holds the video, ``""`` for the folder itself.
    directory: str
    duration: int
    status: LocalVideoStatus
    last_position: int = 0
