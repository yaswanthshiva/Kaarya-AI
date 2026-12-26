from fastapi import APIRouter, HTTPException

from app.schemas.task import Notice, Plan
from app.services.sarvam_service import (
    SarvamError,
    extract_plan
)


router = APIRouter(
    prefix="/api/tasks",
    tags=["Tasks"]
)


@router.post(
    "/extract",
    response_model=Plan,
    response_model_exclude_unset=True
)
async def extract(notice: Notice) -> Plan:

    try:
        return await extract_plan(notice.text)

    except SarvamError as exc:
        raise HTTPException(
            status_code=exc.status,
            detail=str(exc)
        ) from None