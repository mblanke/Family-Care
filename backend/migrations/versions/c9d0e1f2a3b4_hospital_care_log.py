"""care log fields on notes, hospital stays, person profile

Revision ID: c9d0e1f2a3b4
Revises: b1c4e2f9a7d3
Create Date: 2026-11-09 00:00:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "c9d0e1f2a3b4"
down_revision: Union[str, Sequence[str], None] = "b1c4e2f9a7d3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("notes", sa.Column("kind", sa.String(), nullable=False, server_default="note"))
    op.add_column("notes", sa.Column("staff_name", sa.String(), nullable=True))
    op.add_column("notes", sa.Column("occurred_at", sa.DateTime(), nullable=True))
    op.add_column("notes", sa.Column("resolved_at", sa.DateTime(), nullable=True))
    op.create_index("ix_notes_kind", "notes", ["kind"])

    op.add_column("people", sa.Column("date_of_birth", sa.Date(), nullable=True))
    op.add_column("people", sa.Column("allergies", sa.Text(), nullable=True))
    op.add_column("people", sa.Column("conditions", sa.Text(), nullable=True))
    op.add_column("people", sa.Column("mobility_notes", sa.Text(), nullable=True))

    op.create_table(
        "hospital_stays",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("person_id", sa.Integer(), sa.ForeignKey("people.id"), nullable=False),
        sa.Column("hospital", sa.String(), nullable=False),
        sa.Column("ward", sa.String(), nullable=True),
        sa.Column("room", sa.String(), nullable=True),
        sa.Column("ward_phone", sa.String(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("admitted_on", sa.Date(), nullable=False),
        sa.Column("discharged_on", sa.Date(), nullable=True),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_hospital_stays_person_id", "hospital_stays", ["person_id"])


def downgrade() -> None:
    op.drop_index("ix_hospital_stays_person_id", table_name="hospital_stays")
    op.drop_table("hospital_stays")
    op.drop_column("people", "mobility_notes")
    op.drop_column("people", "conditions")
    op.drop_column("people", "allergies")
    op.drop_column("people", "date_of_birth")
    op.drop_index("ix_notes_kind", table_name="notes")
    op.drop_column("notes", "resolved_at")
    op.drop_column("notes", "occurred_at")
    op.drop_column("notes", "staff_name")
    op.drop_column("notes", "kind")
