"""add_event_filters_and_status

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-09-12 00:00:00.000000

Adds:
  - event_configs.filters (JSONB) — Dynamic rule criteria (paths, operators, values)
  - webhookstatus enum value 'FILTERED'
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c3d4e5f6a7b8'
down_revision: Union[str, None] = 'b2c3d4e5f6a7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == 'postgresql':
        bind.execute(sa.text("ALTER TABLE event_configs ADD COLUMN IF NOT EXISTS filters jsonb;"))
        bind.execute(sa.text("ALTER TYPE webhookstatus ADD VALUE IF NOT EXISTS 'FILTERED';"))
    else:
        op.add_column(
            'event_configs',
            sa.Column('filters', postgresql.JSONB(astext_type=sa.Text()), nullable=True)
        )


def downgrade() -> None:
    op.drop_column('event_configs', 'filters')
