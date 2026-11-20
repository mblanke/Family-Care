"""compact font scale for caregivers

Revision ID: d0e1f2a3b4c5
Revises: c9d0e1f2a3b4
Create Date: 2026-11-20

Data-only: font_scale gains the value "compact" (standard text and smaller targets).
Existing admin/family accounts still on "normal" move to it; parents and anyone
who chose "large" are left alone.
"""
from typing import Sequence, Union

from alembic import op


revision: str = "d0e1f2a3b4c5"
down_revision: Union[str, Sequence[str], None] = "c9d0e1f2a3b4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "UPDATE users SET font_scale = 'compact' "
        "WHERE role IN ('admin', 'family') AND font_scale = 'normal'"
    )


def downgrade() -> None:
    op.execute("UPDATE users SET font_scale = 'normal' WHERE font_scale = 'compact'")
