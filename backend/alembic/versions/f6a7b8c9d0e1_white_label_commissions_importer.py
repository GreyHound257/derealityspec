"""white_label_commissions_importer

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-12-16 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = 'f6a7b8c9d0e1'
down_revision: Union[str, Sequence[str], None] = 'e5f6a7b8c9d0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add white-label branding/letterhead columns, per-estate commission tiers, plot allocation_ref, and multi-tier AgentPay."""
    op.add_column('estates', sa.Column('commission_tiers_json', postgresql.JSONB(astext_type=sa.Text()), nullable=True))

    op.add_column('plots', sa.Column('allocation_ref', sa.String(), nullable=True))
    op.create_index('ix_plots_allocation_ref', 'plots', ['allocation_ref'])

    op.alter_column('agent_pay', 'agent_id', existing_type=sa.UUID(), nullable=True)
    op.add_column('agent_pay', sa.Column('external_referrer_id', sa.UUID(), nullable=True))
    op.add_column('agent_pay', sa.Column('tier', sa.Integer(), server_default='1', nullable=False))
    op.add_column('agent_pay', sa.Column('tier_label', sa.String(), nullable=True))
    op.add_column('agent_pay', sa.Column('recipient_name', sa.String(), nullable=True))
    op.create_foreign_key(
        'fk_agent_pay_external_referrer',
        'agent_pay',
        'external_referrers',
        ['external_referrer_id'],
        ['id'],
    )
    op.drop_constraint('uq_agent_pay_payment_agent', 'agent_pay', type_='unique')
    op.create_unique_constraint('uq_agent_pay_payment_tier', 'agent_pay', ['payment_id', 'tier'])

    op.add_column('cms_settings', sa.Column('logo_url', sa.String(), nullable=True))
    op.add_column('cms_settings', sa.Column('favicon_url', sa.String(), nullable=True))
    op.add_column('cms_settings', sa.Column('primary_color', sa.String(), server_default='#003366', nullable=True))
    op.add_column('cms_settings', sa.Column('accent_color', sa.String(), server_default='#DC2626', nullable=True))
    op.add_column('cms_settings', sa.Column('sidebar_color', sa.String(), server_default='#002244', nullable=True))
    op.add_column('cms_settings', sa.Column('referral_prefix', sa.String(), server_default='DRS', nullable=False))
    op.add_column('cms_settings', sa.Column('currency_symbol', sa.String(), server_default='₦', nullable=False))
    op.add_column('cms_settings', sa.Column('currency_code', sa.String(), server_default='NGN', nullable=False))
    op.add_column('cms_settings', sa.Column('bank_name', sa.String(), server_default='Zenith Bank Plc', nullable=True))
    op.add_column('cms_settings', sa.Column('bank_account_name', sa.String(), server_default='De Reality Spec Ltd.', nullable=True))
    op.add_column('cms_settings', sa.Column('bank_account_number', sa.String(), server_default='1017506001', nullable=True))
    op.add_column('cms_settings', sa.Column('secondary_bank_name', sa.String(), nullable=True))
    op.add_column('cms_settings', sa.Column('secondary_bank_account_name', sa.String(), nullable=True))
    op.add_column('cms_settings', sa.Column('secondary_bank_account_number', sa.String(), nullable=True))
    op.add_column('cms_settings', sa.Column('letterhead_url', sa.String(), nullable=True))
    op.add_column('cms_settings', sa.Column('letterhead_mode', sa.String(), server_default='none', nullable=False))
    op.add_column('cms_settings', sa.Column('letterhead_padding_top_mm', sa.Integer(), server_default='28', nullable=False))
    op.add_column('cms_settings', sa.Column('letterhead_padding_bottom_mm', sa.Integer(), server_default='18', nullable=False))
    op.add_column('cms_settings', sa.Column('letterhead_footer_text', sa.String(), nullable=True))
    op.add_column('cms_settings', sa.Column('default_commission_tiers_json', postgresql.JSONB(astext_type=sa.Text()), nullable=True))


def downgrade() -> None:
    """Revert white-label, commission tiers, plot allocation_ref, and AgentPay upgrades."""
    op.drop_column('cms_settings', 'default_commission_tiers_json')
    op.drop_column('cms_settings', 'letterhead_footer_text')
    op.drop_column('cms_settings', 'letterhead_padding_bottom_mm')
    op.drop_column('cms_settings', 'letterhead_padding_top_mm')
    op.drop_column('cms_settings', 'letterhead_mode')
    op.drop_column('cms_settings', 'letterhead_url')
    op.drop_column('cms_settings', 'secondary_bank_account_number')
    op.drop_column('cms_settings', 'secondary_bank_account_name')
    op.drop_column('cms_settings', 'secondary_bank_name')
    op.drop_column('cms_settings', 'bank_account_number')
    op.drop_column('cms_settings', 'bank_account_name')
    op.drop_column('cms_settings', 'bank_name')
    op.drop_column('cms_settings', 'currency_code')
    op.drop_column('cms_settings', 'currency_symbol')
    op.drop_column('cms_settings', 'referral_prefix')
    op.drop_column('cms_settings', 'sidebar_color')
    op.drop_column('cms_settings', 'accent_color')
    op.drop_column('cms_settings', 'primary_color')
    op.drop_column('cms_settings', 'favicon_url')
    op.drop_column('cms_settings', 'logo_url')

    op.drop_constraint('uq_agent_pay_payment_tier', 'agent_pay', type_='unique')
    op.create_unique_constraint('uq_agent_pay_payment_agent', 'agent_pay', ['payment_id', 'agent_id'])
    op.drop_constraint('fk_agent_pay_external_referrer', 'agent_pay', type_='foreignkey')
    op.drop_column('agent_pay', 'recipient_name')
    op.drop_column('agent_pay', 'tier_label')
    op.drop_column('agent_pay', 'tier')
    op.drop_column('agent_pay', 'external_referrer_id')
    op.alter_column('agent_pay', 'agent_id', existing_type=sa.UUID(), nullable=False)

    op.drop_index('ix_plots_allocation_ref', table_name='plots')
    op.drop_column('plots', 'allocation_ref')

    op.drop_column('estates', 'commission_tiers_json')
