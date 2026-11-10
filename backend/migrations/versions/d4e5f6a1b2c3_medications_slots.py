"""medications.slots (multi-time pillbox)

Revision ID: d4e5f6a1b2c3
Revises: c3d4e5f6a1b2
Create Date: 2026-06-25 00:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "d4e5f6a1b2c3"
down_revision: Union[str, Sequence[str], None] = "c3d4e5f6a1b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Nullable at the DB level so backfill works without a NOT NULL ALTER (sqlite-safe);
    # the ORM default keeps it populated for every new/updated row.
    op.add_column("medications", sa.Column("slots", sa.String(), nullable=True))
    op.execute("UPDATE medications SET slots = slot")


def downgrade() -> None:
    op.drop_column("medications", "slots")
