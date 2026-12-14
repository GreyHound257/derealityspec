"""slider_timer_and_allocation_payments

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-12-14 11:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'b2c3d4e5f6a7'
down_revision: Union[str, Sequence[str], None] = 'a1b2c3d4e5f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Allow payments without pre-assigned plot_id and store slider_interval_seconds in cms_settings."""
    op.alter_column('payments', 'plot_id', existing_type=sa.UUID(), nullable=True)
    op.add_column(
        'cms_settings',
        sa.Column('slider_interval_seconds', sa.Integer(), server_default='6', nullable=False),
    )


def downgrade() -> None:
    """Revert slider_interval_seconds and nullable payments.plot_id."""
    op.drop_column('cms_settings', 'slider_interval_seconds')
    op.alter_column('payments', 'plot_id', existing_type=sa.UUID(), nullable=False)
