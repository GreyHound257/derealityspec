"""branding_email_banner_alignment

Revision ID: g7b8c9d0e1f2
Revises: f6a7b8c9d0e1
Create Date: 2026-12-16 16:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'g7b8c9d0e1f2'
down_revision: Union[str, Sequence[str], None] = 'f6a7b8c9d0e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add letterhead_banner_align, email_banner_url, and email_banner_mode to cms_settings."""
    op.add_column('cms_settings', sa.Column('letterhead_banner_align', sa.String(), server_default='full', nullable=False))
    op.add_column('cms_settings', sa.Column('email_banner_url', sa.String(), nullable=True))
    op.add_column('cms_settings', sa.Column('email_banner_mode', sa.String(), server_default='brand_header', nullable=False))


def downgrade() -> None:
    """Remove letterhead alignment and email banner columns from cms_settings."""
    op.drop_column('cms_settings', 'email_banner_mode')
    op.drop_column('cms_settings', 'email_banner_url')
    op.drop_column('cms_settings', 'letterhead_banner_align')
