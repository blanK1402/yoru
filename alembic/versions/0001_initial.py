"""The whole schema of Yoru, and the folders it starts with.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-18

The folders have no default in the code: change the ``anime.dir`` and ``local_media.dir`` rows by
hand to use others (and move the files there).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0001_initial'
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


#: The settings a new database starts with.
_SETTINGS = {
    "anime.dir": "C:\\yoru\\anime",
    "local_media.dir": "C:\\yoru\\local",
}


def upgrade() -> None:
    op.create_table('anime_episodes',
    sa.Column('anime_id', sa.String(length=120), nullable=False),
    sa.Column('number', sa.Integer(), autoincrement=False, nullable=False),
    sa.Column('title', sa.Text(), server_default='', nullable=False),
    sa.Column('aired', sa.String(length=10), nullable=True),
    sa.Column('filler', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('subbed', sa.Boolean(), server_default='true', nullable=False),
    sa.Column('dubbed', sa.Boolean(), server_default='false', nullable=False),
    sa.PrimaryKeyConstraint('anime_id', 'number', name=op.f('pk_anime_episodes'))
    )
    op.create_table('anime_items',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('anime_id', sa.String(length=120), nullable=False),
    sa.Column('title', sa.String(length=300), nullable=False),
    sa.Column('number', sa.Integer(), nullable=False),
    sa.Column('audio', sa.String(length=8), nullable=False),
    sa.Column('quality', sa.String(length=8), nullable=False),
    sa.Column('folder', sa.String(length=1024), nullable=False),
    sa.Column('output', sa.String(length=1100), nullable=False),
    sa.Column('cover_url', sa.Text(), nullable=True),
    sa.Column('status', sa.String(length=16), nullable=False),
    sa.Column('message', sa.Text(), nullable=True),
    sa.Column('note', sa.Text(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('pid', sa.Integer(), nullable=True),
    sa.CheckConstraint("status IN ('queued', 'running', 'paused', 'done', 'failed')", name=op.f('ck_anime_items_status')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_anime_items'))
    )
    op.create_index(op.f('ix_anime_items_anime_id'), 'anime_items', ['anime_id'], unique=False)
    op.create_table('app_settings',
    sa.Column('key', sa.String(length=64), nullable=False),
    sa.Column('value', sa.Text(), nullable=True),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('key', name=op.f('pk_app_settings'))
    )
    op.create_table('local_folders',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('name', sa.String(length=255), nullable=False),
    sa.Column('path', sa.Text(), nullable=False),
    sa.Column('added_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_local_folders')),
    sa.UniqueConstraint('path', name=op.f('uq_local_folders_path'))
    )
    op.create_table('users',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('name', sa.String(length=128), nullable=False),
    sa.Column('avatar_url', sa.Text(), nullable=True),
    sa.Column('role', sa.String(length=16), nullable=False),
    sa.Column('password_hash', sa.String(length=255), nullable=True),
    sa.CheckConstraint("role IN ('admin', 'user')", name=op.f('ck_users_role')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_users'))
    )
    op.create_index('uq_users_name_lower', 'users', [sa.literal_column('lower(name)')], unique=True)
    op.create_table('anime_series',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('folder_id', sa.Integer(), nullable=False),
    sa.Column('anime_id', sa.String(length=120), nullable=True),
    sa.Column('title', sa.String(length=300), nullable=False),
    sa.Column('native_title', sa.String(length=300), nullable=True),
    sa.Column('cover_url', sa.Text(), nullable=True),
    sa.Column('description', sa.Text(), nullable=True),
    sa.Column('genres', sa.ARRAY(sa.String(length=64)), server_default='{}', nullable=False),
    sa.Column('year', sa.Integer(), nullable=True),
    sa.Column('format', sa.String(length=32), nullable=True),
    sa.Column('status', sa.String(length=32), nullable=True),
    sa.Column('checked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('added_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['folder_id'], ['local_folders.id'], name=op.f('fk_anime_series_folder_id_local_folders'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_anime_series')),
    sa.UniqueConstraint('folder_id', name=op.f('uq_anime_series_folder_id'))
    )
    op.create_index(op.f('ix_anime_series_anime_id'), 'anime_series', ['anime_id'], unique=False)
    op.create_table('local_videos',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('folder_id', sa.Integer(), nullable=False),
    sa.Column('relative_path', sa.Text(), nullable=False),
    sa.Column('title', sa.String(length=512), nullable=False),
    sa.Column('duration', sa.Integer(), server_default='0', nullable=False),
    sa.Column('status', sa.String(length=16), server_default='pending', nullable=False),
    sa.Column('location', sa.Text(), nullable=True),
    sa.Column('episode_number', sa.Integer(), nullable=True),
    sa.Column('added_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
    sa.CheckConstraint("status IN ('pending', 'ready', 'failed')", name=op.f('ck_local_videos_status')),
    sa.ForeignKeyConstraint(['folder_id'], ['local_folders.id'], name=op.f('fk_local_videos_folder_id_local_folders'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_local_videos')),
    sa.UniqueConstraint('folder_id', 'relative_path', name=op.f('uq_local_videos_folder_id_relative_path'))
    )
    op.create_index(op.f('ix_local_videos_folder_id'), 'local_videos', ['folder_id'], unique=False)
    op.create_table('local_watched_videos',
    sa.Column('video_id', sa.Integer(), nullable=False),
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('watched_seconds', sa.Integer(), server_default='0', nullable=False),
    sa.Column('last_position', sa.Integer(), server_default='0', nullable=False),
    sa.Column('last_reported_at', sa.DateTime(timezone=True), nullable=True),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_local_watched_videos_user_id_users'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['video_id'], ['local_videos.id'], name=op.f('fk_local_watched_videos_video_id_local_videos'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_local_watched_videos')),
    sa.UniqueConstraint('user_id', 'video_id', name=op.f('uq_local_watched_videos_user_id_video_id'))
    )
    op.create_index(op.f('ix_local_watched_videos_user_id'), 'local_watched_videos', ['user_id'], unique=False)
    op.create_index(op.f('ix_local_watched_videos_video_id'), 'local_watched_videos', ['video_id'], unique=False)
    op.bulk_insert(
        sa.table("app_settings", sa.column("key", sa.String), sa.column("value", sa.Text)),
        [{"key": key, "value": value} for key, value in _SETTINGS.items()],
    )


def downgrade() -> None:
    op.drop_index(op.f('ix_local_watched_videos_video_id'), table_name='local_watched_videos')
    op.drop_index(op.f('ix_local_watched_videos_user_id'), table_name='local_watched_videos')
    op.drop_table('local_watched_videos')
    op.drop_index(op.f('ix_local_videos_folder_id'), table_name='local_videos')
    op.drop_table('local_videos')
    op.drop_index(op.f('ix_anime_series_anime_id'), table_name='anime_series')
    op.drop_table('anime_series')
    op.drop_index('uq_users_name_lower', table_name='users')
    op.drop_table('users')
    op.drop_table('local_folders')
    op.drop_table('app_settings')
    op.drop_index(op.f('ix_anime_items_anime_id'), table_name='anime_items')
    op.drop_table('anime_items')
    op.drop_table('anime_episodes')
