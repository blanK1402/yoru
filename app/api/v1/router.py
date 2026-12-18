"""Router aggregator for the API v1."""

from fastapi import APIRouter, Depends

from app.api.auth import require_admin
from app.api.v1.endpoints import (
    anime,
    anime_library,
    auth,
    health,
    local_media,
    maintenance,
    opensubtitles,
    users,
)

api_router = APIRouter()

# Who may call what. Routes that are not listed here need no account (health, sign-in). The
# routes of the endpoint modules that mix roles (users, the anime library, the episodes) mark the
# restricted ones themselves. Users watch; the downloads, removing series and the settings are for
# administrators.
ADMIN_ONLY = [Depends(require_admin)]

api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(anime.router, dependencies=ADMIN_ONLY)
# Signed in to read; the refresh and removing series, administrators. The poster needs no account.
api_router.include_router(anime_library.router)
api_router.include_router(opensubtitles.router, dependencies=ADMIN_ONLY)
api_router.include_router(users.router)
api_router.include_router(maintenance.router, dependencies=ADMIN_ONLY)
# Episode files, thumbnails and subtitles carry no header: see the endpoints.
api_router.include_router(local_media.router)
