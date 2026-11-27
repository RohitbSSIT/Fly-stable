"""Separate Physics and Mathematics and configure local Personality scoring."""

import sqlalchemy as sa
from alembic import op

revision = "b73e94ba2901"
down_revision = "a429ad783fb1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("psychometric_assessments", sa.Column("total_questions", sa.Integer()))
    op.add_column("psychometric_assessments", sa.Column("scoring_rules", sa.JSON()))
    op.add_column("psychometric_questions", sa.Column("marks", sa.Numeric(5, 2), nullable=False, server_default="1"))
    op.create_check_constraint("ck_psychometric_questions_marks", "psychometric_questions", "marks > 0 AND marks <= 100")
    op.create_check_constraint(
        "ck_psychometric_assessments_question_count", "psychometric_assessments", "total_questions BETWEEN 1 AND 10000",
    )
    op.execute("""
        UPDATE psychometric_assessments SET is_published = false
        WHERE assessment_type = 'physics_math'
           OR (assessment_type = 'personality' AND provider_key IS NULL)
    """)
    op.drop_constraint("ck_psychometric_assessments_type", "psychometric_assessments", type_="check")
    op.create_check_constraint(
        "ck_psychometric_assessments_type", "psychometric_assessments",
        "assessment_type IN ('physics', 'mathematics', 'personality') OR "
        "(assessment_type = 'physics_math' AND NOT is_published)",
    )


def downgrade() -> None:
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (
                SELECT 1 FROM psychometric_assessments
                WHERE assessment_type IN ('physics', 'mathematics') OR scoring_rules IS NOT NULL
                   OR total_questions IS NOT NULL
            ) OR EXISTS (SELECT 1 FROM psychometric_questions WHERE marks <> 1) THEN
                RAISE EXCEPTION 'Separate assessment data requires this migration';
            END IF;
        END $$
    """)
    op.drop_constraint("ck_psychometric_assessments_type", "psychometric_assessments", type_="check")
    op.create_check_constraint(
        "ck_psychometric_assessments_type", "psychometric_assessments", "assessment_type IN ('physics_math', 'personality')",
    )
    op.drop_constraint("ck_psychometric_assessments_question_count", "psychometric_assessments", type_="check")
    op.drop_constraint("ck_psychometric_questions_marks", "psychometric_questions", type_="check")
    op.drop_column("psychometric_questions", "marks")
    op.drop_column("psychometric_assessments", "scoring_rules")
    op.drop_column("psychometric_assessments", "total_questions")
