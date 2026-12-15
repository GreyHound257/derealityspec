"""security_hardening

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-15 18:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'e5f6a7b8c9d0'
down_revision: Union[str, Sequence[str], None] = 'd4e5f6a7b8c9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add user_sessions, password_reset_tokens, and hard DB integrity constraints."""
    op.create_table(
        'user_sessions',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('role_rank', sa.Integer(), server_default='20', nullable=False),
        sa.Column('idle_timeout_minutes', sa.Integer(), server_default='30', nullable=False),
        sa.Column('last_active_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('ip_address', sa.String(), nullable=True),
        sa.Column('user_agent', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_user_sessions_id', 'user_sessions', ['id'])
    op.create_index('ix_user_sessions_user_id', 'user_sessions', ['user_id'])

    op.create_table(
        'password_reset_tokens',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('token_hash', sa.String(length=64), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('used_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_password_reset_tokens_id', 'password_reset_tokens', ['id'])
    op.create_index('ix_password_reset_tokens_user_id', 'password_reset_tokens', ['user_id'])
    op.create_index('ix_password_reset_tokens_token_hash', 'password_reset_tokens', ['token_hash'], unique=True)

    op.create_unique_constraint('uq_plots_estate_plot_number', 'plots', ['estate_id', 'plot_number'])
    op.create_check_constraint('ck_plots_size_nonneg', 'plots', 'size_sqm >= 0')
    op.create_check_constraint('ck_plots_rate_nonneg', 'plots', 'rate_per_sqm >= 0')
    op.create_check_constraint('ck_plots_total_nonneg', 'plots', 'total_price >= 0')
    op.create_check_constraint('ck_plots_discount_nonneg', 'plots', 'discount >= 0')
    op.create_check_constraint('ck_plots_interest_nonneg', 'plots', 'interest >= 0')
    op.create_check_constraint('ck_plots_markup_nonneg', 'plots', 'markup >= 0')

    op.create_check_constraint('ck_payments_amount_positive', 'payments', 'amount > 0')

    op.create_unique_constraint('uq_agent_pay_payment_agent', 'agent_pay', ['payment_id', 'agent_id'])
    op.create_check_constraint('ck_agent_pay_pct_bounds', 'agent_pay', 'commission_percentage >= 0 AND commission_percentage <= 100')
    op.create_check_constraint('ck_agent_pay_amount_nonneg', 'agent_pay', 'payout_amount >= 0')


def downgrade() -> None:
    """Revert security hardening tables and constraints."""
    op.drop_constraint('ck_agent_pay_amount_nonneg', 'agent_pay', type_='check')
    op.drop_constraint('ck_agent_pay_pct_bounds', 'agent_pay', type_='check')
    op.drop_constraint('uq_agent_pay_payment_agent', 'agent_pay', type_='unique')

    op.drop_constraint('ck_payments_amount_positive', 'payments', type_='check')

    op.drop_constraint('ck_plots_markup_nonneg', 'plots', type_='check')
    op.drop_constraint('ck_plots_interest_nonneg', 'plots', type_='check')
    op.drop_constraint('ck_plots_discount_nonneg', 'plots', type_='check')
    op.drop_constraint('ck_plots_total_nonneg', 'plots', type_='check')
    op.drop_constraint('ck_plots_rate_nonneg', 'plots', type_='check')
    op.drop_constraint('ck_plots_size_nonneg', 'plots', type_='check')
    op.drop_constraint('uq_plots_estate_plot_number', 'plots', type_='unique')

    op.drop_index('ix_password_reset_tokens_token_hash', table_name='password_reset_tokens')
    op.drop_index('ix_password_reset_tokens_user_id', table_name='password_reset_tokens')
    op.drop_index('ix_password_reset_tokens_id', table_name='password_reset_tokens')
    op.drop_table('password_reset_tokens')

    op.drop_index('ix_user_sessions_user_id', table_name='user_sessions')
    op.drop_index('ix_user_sessions_id', table_name='user_sessions')
    op.drop_table('user_sessions')
