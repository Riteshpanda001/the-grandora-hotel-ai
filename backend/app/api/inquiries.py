"""
Guest inquiry handling and persistence module.
Stores submitted inquiries into persistent storage (inquiries.json) with input validation.
"""

import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Dict, Any
from fastapi import APIRouter, HTTPException, status
from app.models.chat_models import InquirySubmission, InquiryConfirmation
from app.core.config import get_settings
from app.core.logging_config import logger

router = APIRouter(tags=["Guest Inquiries"])


def _get_inquiries_file() -> Path:
    settings = get_settings()
    file_path = settings.RESOLVED_VECTOR_STORE_DIR / "inquiries.json"
    if not file_path.exists():
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump([], f)
    return file_path


def _load_inquiries() -> List[Dict[str, Any]]:
    file_path = _get_inquiries_file()
    try:
        with open(file_path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        logger.error(f"Error loading inquiries file: {e}")
        return []


def _save_inquiries(inquiries: List[Dict[str, Any]]) -> None:
    file_path = _get_inquiries_file()
    try:
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump(inquiries, f, indent=2, ensure_ascii=False)
    except Exception as e:
        logger.error(f"Error persisting inquiries file: {e}")


@router.post("/inquiries", response_model=InquiryConfirmation, status_code=status.HTTP_201_CREATED)
async def submit_inquiry(inquiry: InquirySubmission) -> InquiryConfirmation:
    """
    Submits a guest inquiry for reservations, rate confirmation, or event spaces.
    Stores inquiry persistently and provides a unique reference number.
    Note: Submitting an inquiry does not constitute a guaranteed reservation.
    """
    # Validation checks
    if inquiry.checkInDate and inquiry.checkOutDate:
        if inquiry.checkOutDate <= inquiry.checkInDate:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Check-out date must be chronologically after the check-in date."
            )

    reference_id = f"GRD-{str(int(time.time() * 1000))[-6:]}"
    now_iso = datetime.now(timezone.utc).isoformat()

    record = {
        "referenceId": reference_id,
        "receivedAt": now_iso,
        "fullName": inquiry.fullName.strip(),
        "email": inquiry.email.strip(),
        "phone": inquiry.phone.strip() if inquiry.phone else "",
        "checkInDate": inquiry.checkInDate,
        "checkOutDate": inquiry.checkOutDate,
        "guests": inquiry.guests,
        "roomId": inquiry.roomId,
        "inquiryType": inquiry.inquiryType,
        "message": inquiry.message.strip() if inquiry.message else "",
        "status": "Pending Confirmation",
    }

    inquiries = _load_inquiries()
    inquiries.append(record)
    _save_inquiries(inquiries)

    logger.info(f"Inquiry logged: {reference_id} for '{inquiry.fullName}' ({inquiry.inquiryType})")

    return InquiryConfirmation(
        referenceId=reference_id,
        statusLabel="Pending Confirmation",
        receivedAt=now_iso,
        message=(
            f"Thank you, {inquiry.fullName}. Your {inquiry.inquiryType.lower()} has been logged "
            f"under reference {reference_id} for written follow-up by the Front Desk (Phone: 9692229676). "
            f"Please note that an inquiry is not a confirmed reservation until confirmed in writing."
        )
    )


@router.get("/inquiries", response_model=List[Dict[str, Any]])
async def list_inquiries() -> List[Dict[str, Any]]:
    """Lists logged guest inquiries for management review."""
    return _load_inquiries()[-50:]
