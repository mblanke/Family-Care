"""appointment_skips: cancel or move one date of a monthly series

Revision ID: d9b12fc03e58
Revises: f2a3b4c5d6e7
Create Date: 2026-12-15 09:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd9b12fc03e58'
down_revision: Union[str, Sequence[str], None] = 'f2a3b4c5d6e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'appointment_skips',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('appointment_id', sa.Integer(), nullable=False),
        sa.Column('on_date', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['appointment_id'], ['appointments.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('appointment_id', 'on_date'),
    )
    op.create_index('ix_appointment_skips_appointment_id', 'appointment_skips', ['appointment_id'])


def downgrade() -> None:
    op.drop_index('ix_appointment_skips_appointment_id', table_name='appointment_skips')
    op.drop_table('appointment_skips')
