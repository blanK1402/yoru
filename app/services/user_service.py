"""Users: likes, dislikes and followed channels."""

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import CodedError, InvalidValue
from app.models.user import ROLE_ADMIN, User


class LastAdminError(Exception):
    """The change would leave no administrator: at least one account must stay an admin."""


class AccountNameTaken(CodedError):
    """Another account already has this name (capital letters and the spaces around it do not count)."""

    def __init__(self, name: str) -> None:
        super().__init__("account_name_taken", name=name)


def _clean_name(name: str) -> str:
    """The name without the spaces around it. An account cannot be nameless."""
    name = name.strip()
    if not name:
        raise InvalidValue("name_empty")
    return name


def name_taken(db: Session, name: str, except_id: int | None = None) -> bool:
    """Whether an account other than ``except_id`` has this name, whatever its capital letters."""
    query = select(User.id).where(func.lower(User.name) == name.strip().lower())
    if except_id is not None:
        query = query.where(User.id != except_id)
    return db.execute(query).first() is not None


def find_by_name(db: Session, name: str) -> User | None:
    """The account with this name, whatever its capital letters."""
    return db.scalar(select(User).where(func.lower(User.name) == name.strip().lower()))


def create_user(
    db: Session,
    *,
    name: str,
    role: str,
    password_hash: str | None,
    avatar: str | None = None,
) -> User:
    """Creates a new user. Raises ``AccountNameTaken`` if the name is in use."""
    name = _clean_name(name)
    if name_taken(db, name):
        raise AccountNameTaken(name)
    user = User(name=name, avatar=avatar, role=role, password_hash=password_hash)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # Another request took the name between the check and the save: the index in the database says so.
        db.rollback()
        raise AccountNameTaken(name) from None
    db.refresh(user)
    return user


def count_users(db: Session) -> int:
    """How many accounts exist."""
    return db.scalar(select(func.count(User.id))) or 0


def update_user(db: Session, user_id: int, changes: dict[str, str | None]) -> User | None:
    """Sets the given fields of a user. Returns ``None`` if it did not exist.

    Raises ``LastAdminError`` when the change would demote or leave no administrator, and
    ``AccountNameTaken`` when the new name is in use.
    """
    user = db.get(User, user_id)
    if user is None:
        return None
    if changes.get("name") is not None:
        changes = {**changes, "name": _clean_name(str(changes["name"]))}
        if name_taken(db, str(changes["name"]), except_id=user_id):
            raise AccountNameTaken(str(changes["name"]))
    if user.role == ROLE_ADMIN and changes.get("role") not in (None, ROLE_ADMIN):
        _require_another_admin(db, user)
    for field, value in changes.items():
        setattr(user, field, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AccountNameTaken(str(changes.get("name"))) from None
    db.refresh(user)
    return user


def get_user(db: Session, user_id: int) -> User | None:
    """Returns a user by its id."""
    return db.get(User, user_id)


def list_users(db: Session, *, skip: int = 0, limit: int = 100) -> list[User]:
    """Lists the users with pagination."""
    stmt = select(User).order_by(User.id.desc()).offset(skip).limit(limit)
    return list(db.execute(stmt).scalars().all())

def delete_user(db: Session, user_id: int) -> bool:
    """Deletes a user. Returns ``False`` if it did not exist. Raises ``LastAdminError`` for the last admin."""
    user = db.get(User, user_id)
    if user is None:
        return False
    if user.role == ROLE_ADMIN:
        _require_another_admin(db, user)
    db.delete(user)
    db.commit()
    return True


def _require_another_admin(db: Session, user: User) -> None:
    """Raises ``LastAdminError`` unless another account is an administrator besides ``user``."""
    stmt = select(func.count(User.id)).where(User.role == ROLE_ADMIN, User.id != user.id)
    if (db.scalar(stmt) or 0) == 0:
        raise LastAdminError
