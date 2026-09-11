"""add_advanced_retention_fields

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-09-08 17:30:00.000000

Adds:
  - projects.retention_unit (String) — 'minutes' | 'hours' | 'days'
  - projects.retention_value (Integer) — numerical value for window
  - projects.retention_filter (String) — 'all' | 'success_only'
  - projects.retention_max_count (Integer) — optional cap on stored logs
  - projects.last_pruned_at (DateTime) — timestamp of last successful purge
  - projects.last_pruned_count (Integer) — count of logs deleted during last purge
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b2c3d4e5f6a7'
down_revision: Union[str, None] = 'a1b2c3d4e5f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'projects',
        sa.Column('retention_unit', sa.String(length=16), nullable=True, server_default='days')
    )
    op.add_column(
        'projects',
        sa.Column('retention_value', sa.Integer(), nullable=True, server_default='30')
    )
    op.add_column(
        'projects',
        sa.Column('retention_filter', sa.String(length=32), nullable=True, server_default='all')
    )
    op.add_column(
        'projects',
        sa.Column('retention_max_count', sa.Integer(), nullable=True)
    )
    op.add_column(
        'projects',
        sa.Column('last_pruned_at', sa.DateTime(), nullable=True)
    )
    op.add_column(
        'projects',
        sa.Column('last_pruned_count', sa.Integer(), nullable=True, server_default='0')
    )


def downgrade() -> None:
    op.drop_column('projects', 'last_pruned_count')
    op.drop_column('projects', 'last_pruned_at')
    op.drop_column('projects', 'retention_max_count')
    op.drop_column('projects', 'retention_filter')
    op.drop_column('projects', 'retention_value')
    op.drop_column('projects', 'retention_unit')
