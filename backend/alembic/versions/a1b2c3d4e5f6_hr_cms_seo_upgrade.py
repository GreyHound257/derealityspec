"""hr_cms_seo_upgrade

Revision ID: a1b2c3d4e5f6
Revises: 8f3b9b93703b
Create Date: 2026-12-09 12:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = '8f3b9b93703b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add HR routines/leave/salary columns and CMS blog/sliders/management tables."""
    op.add_column('users', sa.Column('salary_monthly', sa.Float(), nullable=True))
    op.add_column('users', sa.Column('employment_type', sa.String(), nullable=True))

    op.add_column(
        'cms_settings',
        sa.Column(
            'sliders_json',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )
    op.add_column(
        'cms_settings',
        sa.Column(
            'management_json',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )

    op.create_table(
        'daily_routines',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('routine_date', sa.String(), nullable=False),
        sa.Column('summary', sa.Text(), nullable=False),
        sa.Column('hours_worked', sa.Float(), server_default='8.0', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_daily_routines_id'), 'daily_routines', ['id'], unique=False)

    op.create_table(
        'leave_requests',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('leave_type', sa.String(), nullable=False),
        sa.Column('start_date', sa.String(), nullable=False),
        sa.Column('end_date', sa.String(), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('status', sa.String(), server_default='pending', nullable=False),
        sa.Column('reviewed_by_id', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['reviewed_by_id'], ['users.id']),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_leave_requests_id'), 'leave_requests', ['id'], unique=False)

    op.create_table(
        'cms_posts',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('title', sa.String(), nullable=False),
        sa.Column('slug', sa.String(), nullable=False),
        sa.Column('summary', sa.Text(), nullable=False),
        sa.Column('content_html', sa.Text(), nullable=False),
        sa.Column('cover_image_url', sa.String(), nullable=True),
        sa.Column('is_published', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_cms_posts_id'), 'cms_posts', ['id'], unique=False)
    op.create_index(op.f('ix_cms_posts_slug'), 'cms_posts', ['slug'], unique=True)


def downgrade() -> None:
    """Revert HR and CMS schema additions."""
    op.drop_index(op.f('ix_cms_posts_slug'), table_name='cms_posts')
    op.drop_index(op.f('ix_cms_posts_id'), table_name='cms_posts')
    op.drop_table('cms_posts')

    op.drop_index(op.f('ix_leave_requests_id'), table_name='leave_requests')
    op.drop_table('leave_requests')

    op.drop_index(op.f('ix_daily_routines_id'), table_name='daily_routines')
    op.drop_table('daily_routines')

    op.drop_column('cms_settings', 'management_json')
    op.drop_column('cms_settings', 'sliders_json')

    op.drop_column('users', 'employment_type')
    op.drop_column('users', 'salary_monthly')
