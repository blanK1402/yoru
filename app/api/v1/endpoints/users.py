"""User endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.api.auth import CurrentUser, require_admin, require_self_or_admin
from app.api.lookup import account_error, found
from app.core.database import get_db
from app.core.errors import ApiError, CodedError
from app.schemas.common import Message
from app.schemas.user import (
    PictureFileRead,
    UserCreate,
    UserRead,
    UserUpdate,
)
from app.services import asset_service, auth_service, user_service
from app.services.user_service import LastAdminError

# Users reach only their own account (see require_self_or_admin); the routes that touch every
# account are marked admin-only below.
router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(require_self_or_admin)])

DbSession = Annotated[Session, Depends(get_db)]


def _cached_avatar(avatar: str | None) -> str | None:
    """A picture given as an online address is downloaded into the cache first, so the account
    keeps it even if the site goes away. Other values (empty, or under /cache) stay as they are."""
    if avatar is None or not asset_service.is_remote_address(avatar):
        return avatar
    try:
        return asset_service.cache_remote_picture(avatar)
    except ValueError as exc:
        raise ApiError.from_error(422, exc) from None


@router.post(
    "",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a user",
    dependencies=[Depends(require_admin)],
)
def create_user(payload: UserCreate, db: DbSession) -> UserRead:
    """Creates a new account with its password and role. Administrators only."""
    try:
        user = user_service.create_user(
            db,
            name=payload.name,
            avatar=_cached_avatar(payload.avatar),
            role=payload.role,
            password_hash=auth_service.hash_password(payload.password),
        )
    except CodedError as exc:
        raise account_error(exc) from None
    return UserRead.model_validate(user)


@router.post(
    "/picture-upload",
    response_model=PictureFileRead,
    summary="Upload a picture from the browser as an account picture",
)
def upload_picture(
    file: Annotated[UploadFile, File(description="A JPEG, PNG or WebP picture, 5 MB at most.")],
) -> PictureFileRead:
    """Keeps a picture sent from the browser (a phone's gallery or camera too) in the cache, and
    returns its path for the account. Its type is read from its content, not from its name."""
    # One byte more than allowed is enough to know it is too large, without reading all of it.
    data = file.file.read(asset_service.MAX_PICTURE_BYTES + 1)
    try:
        avatar = asset_service.save_uploaded_picture(data)
    except ValueError as exc:
        raise ApiError.from_error(422, exc) from None
    return PictureFileRead(avatar=avatar)


@router.patch("/{user_id}", response_model=UserRead, summary="Update an account")
def update_user(user_id: int, payload: UserUpdate, db: DbSession, current: CurrentUser) -> UserRead:
    """Changes an account. Any account can change its own picture; the name, the role and the
    password are for administrators. A name cannot be cleared, the last administrator stays one,
    and nobody changes their own role (an administrator who demoted themselves would lose access)."""
    changes = payload.model_dump(exclude_unset=True)
    admin_fields = changes.keys() & {"name", "role", "password"}
    if admin_fields and not current.is_admin:
        raise ApiError(status.HTTP_403_FORBIDDEN, "admin_only")
    if ("name" in changes and changes["name"] is None) or ("role" in changes and changes["role"] is None):
        raise ApiError(422, "name_role_null")
    if "role" in changes and user_id == current.id and changes["role"] != current.role:
        raise ApiError(status.HTTP_409_CONFLICT, "cannot_change_own_role")
    if "avatar" in changes:
        changes["avatar"] = _cached_avatar(changes["avatar"])
    if "password" in changes:
        password = changes.pop("password")
        if password is None:
            raise ApiError(422, "password_null")
        changes["password_hash"] = auth_service.hash_password(password)
    try:
        user = found(user_service.update_user(db, user_id, changes), "user_not_found")
    except LastAdminError:
        raise ApiError(status.HTTP_409_CONFLICT, "last_admin") from None
    except CodedError as exc:
        raise account_error(exc) from None
    return UserRead.model_validate(user)


@router.get("", response_model=list[UserRead], summary="List users", dependencies=[Depends(require_admin)])
def list_users(
    db: DbSession,
    skip: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[UserRead]:
    """Lists the registered users with pagination. Administrators only."""
    users = user_service.list_users(db, skip=skip, limit=limit)
    return [UserRead.model_validate(user) for user in users]


@router.get("/{user_id}", response_model=UserRead, summary="Get a user")
def read_user(user_id: int, db: DbSession) -> UserRead:
    """Returns a user."""
    return UserRead.model_validate(found(user_service.get_user(db, user_id), "user_not_found"))


@router.delete(
    "/{user_id}",
    response_model=Message,
    summary="Delete a user",
    dependencies=[Depends(require_admin)],
)
def delete_user(user_id: int, db: DbSession) -> Message:
    """Deletes a user. Administrators only; the last administrator cannot be deleted."""
    try:
        deleted = user_service.delete_user(db, user_id)
    except LastAdminError:
        raise ApiError(status.HTTP_409_CONFLICT, "last_admin") from None
    if not deleted:
        raise ApiError(404, "user_not_found")
    return Message(message="User deleted")



def _require_user(db: Session, user_id: int) -> None:
    """Answers 404 when the user does not exist."""
    found(user_service.get_user(db, user_id), "user_not_found")

