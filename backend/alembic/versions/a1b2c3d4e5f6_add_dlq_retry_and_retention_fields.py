"""add_dlq_retry_and_retention_fields

Revision ID: a1b2c3d4e5f6
Revises: fcf63a16eacc
Create Date: 2026-09-06 12:52:00.000000

Adds:
  - webhook_logs.is_dlq_retry (Boolean) — marks whether this attempt came from DLQ retry
  - projects.retention_mode (String) — 'rolling_days' or 'specific_date'
  - projects.delete_date (Date) — specific purge date (used when retention_mode = 'specific_date')
  - projects.delete_time (String) — HH:MM time-of-day for purge
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, None] = '25712a644e8e'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add is_dlq_retry to webhook_logs
    op.add_column(
        'webhook_logs',
        sa.Column('is_dlq_retry', sa.Boolean(), nullable=False, server_default='false')
    )

    # Add retention management columns to projects
    op.add_column(
        'projects',
        sa.Column('retention_mode', sa.String(length=32), nullable=True, server_default='rolling_days')
    )
    op.add_column(
        'projects',
        sa.Column('delete_date', sa.Date(), nullable=True)
    )
    op.add_column(
        'projects',
        sa.Column('delete_time', sa.String(length=16), nullable=True, server_default='02:00')
    )


def downgrade() -> None:
    op.drop_column('projects', 'delete_time')
    op.drop_column('projects', 'delete_date')
    op.drop_column('projects', 'retention_mode')
    op.drop_column('webhook_logs', 'is_dlq_retry')
