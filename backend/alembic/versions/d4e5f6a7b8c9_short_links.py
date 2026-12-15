"""short_links

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-12-15 17:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd4e5f6a7b8c9'
down_revision: Union[str, Sequence[str], None] = 'c3d4e5f6a7b8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create short_links table for optional /s/<code> URL shortener."""
    op.create_table(
        'short_links',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('code', sa.String(), nullable=False),
        sa.Column('target_path', sa.Text(), nullable=False),
        sa.Column('label', sa.String(), nullable=True),
        sa.Column('event_id', sa.UUID(), nullable=True),
        sa.Column('clicks', sa.Integer(), server_default='0', nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('created_by_id', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['created_by_id'], ['users.id']),
        sa.ForeignKeyConstraint(['event_id'], ['events_campaigns.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_short_links_id', 'short_links', ['id'])
    op.create_index('ix_short_links_code', 'short_links', ['code'], unique=True)


def downgrade() -> None:
    """Drop short_links table."""
    op.drop_index('ix_short_links_code', table_name='short_links')
    op.drop_index('ix_short_links_id', table_name='short_links')
    op.drop_table('short_links')
