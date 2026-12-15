"""events_campaigns_and_external_referrers

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-12-15 12:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = 'c3d4e5f6a7b8'
down_revision: Union[str, Sequence[str], None] = 'b2c3d4e5f6a7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create external_referrers, events_campaigns, event_registrations tables and client referral attribution columns."""
    op.create_table(
        'external_referrers',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('full_name', sa.String(), nullable=False),
        sa.Column('email', sa.String(), nullable=False),
        sa.Column('phone', sa.String(), nullable=True),
        sa.Column('referral_code', sa.String(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('created_by_id', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['created_by_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_external_referrers_id', 'external_referrers', ['id'])
    op.create_index('ix_external_referrers_email', 'external_referrers', ['email'], unique=True)
    op.create_index('ix_external_referrers_referral_code', 'external_referrers', ['referral_code'], unique=True)

    op.add_column('clients', sa.Column('external_referrer_id', sa.UUID(), nullable=True))
    op.add_column('clients', sa.Column('referred_by_text', sa.String(), nullable=True))
    op.create_foreign_key(
        'fk_clients_external_referrer_id',
        'clients',
        'external_referrers',
        ['external_referrer_id'],
        ['id'],
    )

    op.create_table(
        'events_campaigns',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('title', sa.String(), nullable=False),
        sa.Column('slug', sa.String(), nullable=False),
        sa.Column('entry_type', sa.String(), server_default='event', nullable=False),
        sa.Column('layout_preset', sa.String(), server_default='webinar', nullable=False),
        sa.Column('theme_preset', sa.String(), server_default='drs_purple', nullable=False),
        sa.Column('accent_color', sa.String(), server_default='#6B21A8', nullable=False),
        sa.Column('surface_mode', sa.String(), server_default='dark', nullable=False),
        sa.Column('badge_text', sa.String(), server_default='EXCLUSIVE EVENT', nullable=False),
        sa.Column('event_date_label', sa.String(), nullable=True),
        sa.Column('countdown_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('show_countdown', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('headline', sa.String(), nullable=False),
        sa.Column('subtitle', sa.Text(), server_default='', nullable=False),
        sa.Column('cover_image_url', sa.String(), nullable=True),
        sa.Column('highlights_json', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=False),
        sa.Column('is_paid', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('ticket_price', sa.Float(), server_default='0', nullable=False),
        sa.Column('max_slots', sa.Integer(), nullable=True),
        sa.Column('whatsapp_group_url', sa.String(), nullable=True),
        sa.Column('meeting_url', sa.String(), nullable=True),
        sa.Column('brochure_url', sa.String(), nullable=True),
        sa.Column('auto_email_enabled', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('email_subject', sa.String(), nullable=True),
        sa.Column('email_body_html', sa.Text(), nullable=True),
        sa.Column('require_occupation', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('require_heard_from', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('enable_referral_step', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('estate_id', sa.UUID(), nullable=True),
        sa.Column('show_on_website', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('is_published', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('created_by_id', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['created_by_id'], ['users.id']),
        sa.ForeignKeyConstraint(['estate_id'], ['estates.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_events_campaigns_id', 'events_campaigns', ['id'])
    op.create_index('ix_events_campaigns_slug', 'events_campaigns', ['slug'], unique=True)

    op.create_table(
        'event_registrations',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('event_id', sa.UUID(), nullable=False),
        sa.Column('full_name', sa.String(), nullable=False),
        sa.Column('email', sa.String(), nullable=False),
        sa.Column('phone', sa.String(), nullable=True),
        sa.Column('occupation', sa.String(), nullable=True),
        sa.Column('heard_from', sa.String(), nullable=True),
        sa.Column('referral_code_used', sa.String(), nullable=True),
        sa.Column('referrer_user_id', sa.UUID(), nullable=True),
        sa.Column('external_referrer_id', sa.UUID(), nullable=True),
        sa.Column('referred_by_text', sa.String(), nullable=True),
        sa.Column('payment_status', sa.String(), server_default='free', nullable=False),
        sa.Column('amount_paid', sa.Float(), server_default='0', nullable=False),
        sa.Column('proof_receipts_json', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=False),
        sa.Column('verified_by_id', sa.UUID(), nullable=True),
        sa.Column('verified_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['event_id'], ['events_campaigns.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['external_referrer_id'], ['external_referrers.id']),
        sa.ForeignKeyConstraint(['referrer_user_id'], ['users.id']),
        sa.ForeignKeyConstraint(['verified_by_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_event_registrations_id', 'event_registrations', ['id'])
    op.create_index('ix_event_registrations_event_id', 'event_registrations', ['event_id'])
    op.create_index('ix_event_registrations_email', 'event_registrations', ['email'])


def downgrade() -> None:
    """Drop events and external_referrers tables and client attribution columns."""
    op.drop_index('ix_event_registrations_email', table_name='event_registrations')
    op.drop_index('ix_event_registrations_event_id', table_name='event_registrations')
    op.drop_index('ix_event_registrations_id', table_name='event_registrations')
    op.drop_table('event_registrations')

    op.drop_index('ix_events_campaigns_slug', table_name='events_campaigns')
    op.drop_index('ix_events_campaigns_id', table_name='events_campaigns')
    op.drop_table('events_campaigns')

    op.drop_constraint('fk_clients_external_referrer_id', 'clients', type_='foreignkey')
    op.drop_column('clients', 'referred_by_text')
    op.drop_column('clients', 'external_referrer_id')

    op.drop_index('ix_external_referrers_referral_code', table_name='external_referrers')
    op.drop_index('ix_external_referrers_email', table_name='external_referrers')
    op.drop_index('ix_external_referrers_id', table_name='external_referrers')
    op.drop_table('external_referrers')
