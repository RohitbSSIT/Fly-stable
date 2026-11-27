from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID

from app.models.psychometric_answer import PsychometricAnswer
from app.models.psychometric_question import PsychometricQuestion
from app.schemas.psychometric import PersonalityScoringRules


def _selected_options(answers: list[PsychometricAnswer]) -> dict[UUID, str]:
    return {answer.question_id: answer.selected_option_key for answer in answers if answer.selected_option_key is not None}


def score_multiple_choice(
    questions: list[PsychometricQuestion], answers: list[PsychometricAnswer]
) -> tuple[Decimal, Decimal, dict[str, int | str]]:
    selected = _selected_options(answers)
    correct = [question for question in questions if question.id in selected
               and selected[question.id] == question.correct_option_key]
    score = sum((question.marks for question in correct), Decimal("0"))
    max_score = sum((question.marks for question in questions), Decimal("0"))
    total = len(questions)
    answered = sum(question.id in selected for question in questions)
    percentage = (score * 100 / max_score).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) if max_score else Decimal("0")
    return (
        score,
        max_score,
        {
            "correct_answers": len(correct),
            "incorrect_answers": answered - len(correct),
            "unanswered_questions": total - answered,
            "total_questions": total,
            "percentage": str(percentage),
            "score_type": "raw",
        },
    )


def score_personality(
    rules: PersonalityScoringRules, questions: list[PsychometricQuestion], answers: list[PsychometricAnswer],
) -> dict:
    selected = _selected_options(answers)
    totals = dict.fromkeys(rules.overall_weights, Decimal("0"))
    for question in questions:
        if question.id in selected:
            for dimension, points in rules.option_scores[question.id][selected[question.id]].items():
                totals[dimension] += points
    overall_score = sum(totals[dimension] * weight for dimension, weight in rules.overall_weights.items())
    return {
        "score_type": "configured_personality",
        "personality_results": {"dimension_scores": {dimension: str(score) for dimension, score in totals.items()}},
        "overall_result": {"weighted_score": str(overall_score)},
    }
