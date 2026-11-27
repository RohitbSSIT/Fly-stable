"""merge library and rental migration heads

Joins the two migration branches that both start at d37cbca84f22:
- Library / MCQ Practice: b5c8e2f41a7d -> e49a1c7d2f60
- Rental and student details: a429ad783fb1 -> b73e94ba2901 -> c2ad9017fa42
No schema change of its own.

Revision ID: c48b69cd5dad
Revises: c2ad9017fa42, e49a1c7d2f60
Create Date: 2026-11-23 19:12:56.686402

"""
from typing import Sequence, Union


# revision identifiers, used by Alembic.
revision: str = 'c48b69cd5dad'
down_revision: Union[str, Sequence[str], None] = ('c2ad9017fa42', 'e49a1c7d2f60')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Nothing to do: both parents' changes are already applied."""


def downgrade() -> None:
    """Nothing to do."""
