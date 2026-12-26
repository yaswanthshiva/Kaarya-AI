from pydantic import (
    AliasChoices,
    BaseModel,
    ConfigDict,
    Field
)


# ============================================================
# BASE VALIDATION MODEL
# ============================================================

class StrictModel(BaseModel):

    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
        strict=True
    )


# ============================================================
# USER INPUT
# ============================================================

class Notice(StrictModel):

    text: str = Field(
        min_length=1,
        max_length=6000
    )


# ============================================================
# COMMON TASK ATTRIBUTES
# ============================================================

class TaskFields(StrictModel):

    id: int = Field(
        gt=0
    )

    title: str = Field(
        min_length=1,
        max_length=250,
        validation_alias=AliasChoices(
            "title",
            "action"
        )
    )

    deadline_text: str | None = Field(
        min_length=1,
        max_length=300
    )

    scheduled_text: str | None = Field(
        default=None,
        min_length=1,
        max_length=300
    )

    dependencies: list[int] = Field(
        max_length=14
    )


# ============================================================
# ORIGINAL AI-GENERATED TASK
# ============================================================

class Task(TaskFields):

    evidence: str = Field(
        min_length=1,
        max_length=1200
    )


# ============================================================
# PROCESSED TASK AFTER EVIDENCE VERIFICATION
# ============================================================

class PlanTask(TaskFields):

    evidence: str | None = Field(
        min_length=1,
        max_length=1200
    )


# ============================================================
# ORIGINAL AI RESPONSE
# ============================================================

class Draft(StrictModel):

    tasks: list[Task] = Field(
        max_length=15
    )


# ============================================================
# FINAL VALIDATED RESPONSE
# ============================================================

class Plan(StrictModel):

    tasks: list[PlanTask] = Field(
        max_length=15
    )

    next_action: str | None

    needs_review: bool = True