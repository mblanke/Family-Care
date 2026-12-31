"""appointment_drivers: who drives on one date of a monthly series

Revision ID: 0ed915d66d65
Revises: d9b12fc03e58
Create Date: 2026-12-31 10:45:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0ed915d66d65'
down_revision: Union[str, Sequence[str], None] = 'd9b12fc03e58'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'appointment_drivers',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('appointment_id', sa.Integer(), nullable=False),
        sa.Column('on_date', sa.Date(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['appointment_id'], ['appointments.id']),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('appointment_id', 'on_date'),
    )
    op.create_index('ix_appointment_drivers_appointment_id', 'appointment_drivers', ['appointment_id'])
    # A series-wide claim covered every month; nobody agreed to that, so those rides reopen.
    op.execute("UPDATE appointments SET driver_user_id = NULL WHERE recurrence = 'monthly'")


def downgrade() -> None:
    op.drop_index('ix_appointment_drivers_appointment_id', table_name='appointment_drivers')
    op.drop_table('appointment_drivers')
