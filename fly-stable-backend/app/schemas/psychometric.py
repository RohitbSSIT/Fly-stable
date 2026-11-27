from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import (
    AliasChoices,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)


def _normalize_type(value: Any) -> Any:
    return value.strip().lower() if isinstance(value, str) else value


AssessmentType = Annotated[Literal["physics", "mathematics", "personality"], BeforeValidator(_normalize_type)]
StoredAssessmentType = Literal["physics", "mathematics", "personality", "physics_math"]
ASSESSMENT_TYPES = ("physics", "mathematics", "personality")
Dimension = Annotated[str, Field(min_length=1, max_length=100, pattern=r"\S")]
Points = Annotated[Decimal, Field(ge=-10000, le=10000, max_digits=7, decimal_places=2)]


class PersonalityScoringRules(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # A missing dimension in an option contributes zero. An empty option map is valid.
    option_scores: dict[UUID, dict[str, dict[Dimension, Points]]] = Field(min_length=1, max_length=10000)
    overall_weights: dict[Dimension, Points] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def validate_dimensions(self) -> "PersonalityScoringRules":
        dimensions = {name for options in self.option_scores.values() for scores in options.values() for name in scores}
        if dimensions != self.overall_weights.keys():
            raise ValueError("Provide an overall weight for each scoring dimension.")
        if not any(self.overall_weights.values()):
            raise ValueError("Provide at least one nonzero overall weight.")
        return self


class StudentOption(BaseModel):
    key: str | None = Field(
        default=None,
        min_length=1,
        max_length=20,
        validation_alias=AliasChoices("key", "option_key"),
    )
    text: str = Field(
        min_length=1,
        max_length=2000,
        validation_alias=AliasChoices("text", "option_text"),
    )
    @field_validator("key", "text")
    @classmethod
    def strip_nonblank(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Option key and text cannot be blank.")
        return value


class PsychometricOption(StudentOption):
    is_correct: bool = False


class AssessmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    assessment_type: AssessmentType
    duration_minutes: int = Field(ge=1, le=600)
    total_questions: int | None = Field(default=None, ge=1, le=10000)
    provider_key: str | None = Field(default=None, max_length=100)
    is_published: bool = False

    @field_validator("title")
    @classmethod
    def title_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Assessment title cannot be blank.")
        return value


class AssessmentUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    duration_minutes: int | None = Field(default=None, ge=1, le=600)
    total_questions: int | None = Field(default=None, ge=1, le=10000)
    provider_key: str | None = Field(default=None, max_length=100)
    scoring_rules: PersonalityScoringRules | None = None
    is_published: bool | None = None

    @field_validator("title")
    @classmethod
    def title_not_blank(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Assessment title cannot be blank.")
        return value

    @model_validator(mode="after")
    def reject_null_required_fields(self) -> "AssessmentUpdate":
        for field in ("title", "duration_minutes", "is_published"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null.")
        return self


class AssessmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    description: str | None
    assessment_type: StoredAssessmentType
    duration_minutes: int
    total_questions: int | None
    provider_key: str | None
    is_published: bool
    created_at: datetime
    updated_at: datetime


class AdminAssessmentResponse(AssessmentResponse):
    scoring_rules: PersonalityScoringRules | None


class QuestionCreate(BaseModel):
    prompt: str = Field(
        min_length=1,
        max_length=10000,
        validation_alias=AliasChoices("prompt", "question_text"),
    )
    options: list[PsychometricOption] = Field(min_length=2, max_length=20)
    category: str | None = Field(default=None, max_length=100)
    correct_option_key: str | None = Field(default=None, max_length=20)
    marks: Decimal = Field(default=Decimal("1"), gt=0, le=100, max_digits=5, decimal_places=2)
    question_order: int | None = Field(default=None, ge=0, le=10000)

    @field_validator("prompt")
    @classmethod
    def prompt_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Question prompt cannot be blank.")
        return value

    @field_validator("correct_option_key")
    @classmethod
    def correct_option_or_none(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Correct option key cannot be blank.")
        return value

    @model_validator(mode="after")
    def validate_option_keys(self) -> "QuestionCreate":
        if len({option.text.lower() for option in self.options}) != len(self.options):
            raise ValueError("Options must be different from each other.")
        keys = [option.key for option in self.options if option.key is not None]
        if len(set(keys)) != len(keys):
            raise ValueError("Option keys must be unique.")
        if self.correct_option_key is not None and self.correct_option_key not in keys:
            if all(option.key is not None for option in self.options):
                raise ValueError("The correct option key must match an option.")
        correct_options = [option for option in self.options if option.is_correct]
        if len(correct_options) > 1:
            raise ValueError("Mark at most one option as correct.")
        if correct_options and self.correct_option_key is not None:
            correct_key = correct_options[0].key
            if correct_key is not None and correct_key != self.correct_option_key:
                raise ValueError("Correct option fields must identify the same option.")
        return self


class QuestionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    assessment_id: UUID
    prompt: str
    options: list[PsychometricOption]
    category: str | None
    correct_option_key: str | None = None
    marks: Decimal
    question_order: int

    @model_validator(mode="after")
    def mark_correct_option(self) -> "QuestionResponse":
        for option in self.options:
            option.is_correct = self.correct_option_key is not None and option.key == self.correct_option_key
        return self


class StudentQuestionResponse(BaseModel):
    id: UUID
    prompt: str
    options: list[StudentOption]
    category: str | None
    question_order: int
    marks: Decimal | None = None
    selected_option_key: str | None


class AssessmentStart(BaseModel):
    assessment_id: UUID


class AttemptResponse(BaseModel):
    id: UUID
    assessment_id: UUID
    assessment_title: str
    assessment_type: StoredAssessmentType
    duration_minutes: int
    status: Literal["in_progress", "submitted"]
    started_at: datetime
    submitted_at: datetime | None
    total_questions: int
    questions: list[StudentQuestionResponse] = Field(default_factory=list)


class AnswerInput(BaseModel):
    question_id: UUID
    selected_option_key: str | None = Field(
        max_length=20,
        validation_alias=AliasChoices("selected_option_key", "selected_option_id"),
    )


class AnswerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    question_id: UUID
    selected_option_key: str | None
    answered_at: datetime


class ResultResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    attempt_id: UUID
    status: Literal["pending", "completed"]
    score: Decimal | None
    max_score: Decimal | None
    report: dict[str, Any] | None
    provider_result_id: str | None
    created_at: datetime
    updated_at: datetime


class AssessmentResultMetrics(BaseModel):
    total_questions: int | None = None
    correct_answers: int | None = None
    incorrect_answers: int | None = None
    unanswered_questions: int | None = None
    total_marks: Decimal | None = None
    marks_obtained: Decimal | None = None
    percentage: Decimal | None = None
    personality_results: dict[str, Any] | None = None
    overall_result: dict[str, Any] | None = None


class StudentResultResponse(ResultResponse, AssessmentResultMetrics):
    student_id: UUID
    assessment_id: UUID
    assessment_type: StoredAssessmentType
    attempt_date: datetime
    completion_status: Literal["pending", "completed"]


class AttemptSummary(BaseModel):
    id: UUID
    assessment_id: UUID
    assessment_type: StoredAssessmentType
    assessment_title: str
    status: Literal["in_progress", "submitted"]
    started_at: datetime
    submitted_at: datetime | None


class AssessmentHistoryItem(BaseModel):
    attempt: AttemptSummary
    result: StudentResultResponse | None


class AssessmentStatus(BaseModel):
    attempt: AttemptSummary
    result_id: UUID | None
    result_status: Literal["pending", "completed"] | None


class ProviderResultWebhook(BaseModel):
    attempt_id: UUID
    provider_key: str = Field(min_length=1, max_length=100)
    provider_result_id: str = Field(min_length=1, max_length=200)
    score: Decimal | None = None
    max_score: Decimal | None = None
    report: dict[str, Any]
