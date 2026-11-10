"""bill paid_through

Revision ID: a7b8c9d0e1f2
Revises: f6a1b2c3d4e5
Create Date: 2026-06-28 00:00:01
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "a7b8c9d0e1f2"
down_revision: Union[str, Sequence[str], None] = "f6a1b2c3d4e5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("bills", sa.Column("paid_through", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("bills", "paid_through")
