"""
Guest inquiry handling and persistence module for The Grandora Hotel.
Uses SQLite repository with ACID transactions, strict server-side validation,
duplicate submission protection, cryptographic claim tokens, optional non-blocking
SMTP notifications, internal API key verification, and Role-Based Access Control (RBAC).
"""

import secrets
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, BackgroundTasks, HTTPException, Depends, Query, Response, status

from app.models.chat_models import (
    InquirySubmission,
    InquiryConfirmation,
    InquiryUpdate,
    InquiryStats,
)
from app.core.logging_config import logger
from app.core.rate_limit import rate_limit_inquiry
from app.core.security import verify_api_key, validate_date_range_filters
from app.core.auth import (
    AuthenticatedUser,
    get_current_user,
    require_admin,
    resolve_verified_email_status,
)
from app.db.inquiry_repo import get_inquiry_repository
from app.services.email_service import get_email_service

router = APIRouter(tags=["Guest Inquiries & Management"])


class ClaimInquiryRequest(BaseModel):
    """Explicit proof-of-ownership request to claim an unowned walk-in inquiry."""
    referenceId: str = Field(..., min_length=3, max_length=64)
    claimToken: str = Field(..., min_length=10, max_length=256)


def _sanitize_guest_view(inquiry: Dict[str, Any]) -> Dict[str, Any]:
    """Sanitizes an inquiry record to return only permitted guest fields (hiding internal admin notes)."""
    return {
        "referenceId": inquiry.get("referenceId"),
        "receivedAt": inquiry.get("receivedAt"),
        "updatedAt": inquiry.get("updatedAt"),
        "fullName": inquiry.get("fullName"),
        "email": inquiry.get("email"),
        "phone": inquiry.get("phone") or "",
        "checkInDate": inquiry.get("checkInDate"),
        "checkOutDate": inquiry.get("checkOutDate"),
        "guests": inquiry.get("guests", 2),
        "roomId": inquiry.get("roomId"),
        "inquiryType": inquiry.get("inquiryType"),
        "message": inquiry.get("message") or "",
        "status": inquiry.get("status", "Pending Confirmation"),
    }


def _generate_unique_reference_id(repo) -> str:
    """Generates a unique 6-digit reference ID guaranteed not to collide in SQLite."""
    for _ in range(10):
        candidate = f"GRD-{secrets.randbelow(900000) + 100000}"
        if not repo.get_by_reference(candidate):
            return candidate
    return f"GRD-{secrets.token_hex(4).upper()}"


# -----------------------------------------------------------------------------
# Public & Guest Endpoints
# -----------------------------------------------------------------------------

@router.post("/inquiries", response_model=InquiryConfirmation, status_code=status.HTTP_201_CREATED)
async def submit_inquiry(
    inquiry: InquirySubmission,
    background_tasks: BackgroundTasks,
    current_user: AuthenticatedUser = Depends(get_current_user),
    _rate: None = Depends(rate_limit_inquiry),
    _api_key: str = Depends(verify_api_key),
) -> InquiryConfirmation:
    """
    Submits a guest inquiry for reservations, rate confirmation, or event spaces.
    Requires an authenticated Supabase user (HTTP 401 otherwise) with a server-verified
    email address (HTTP 403 otherwise) and binds the inquiry strictly to the account UUID.
    """
    is_verified = await resolve_verified_email_status(current_user)
    if not is_verified or not current_user.email:
        logger.warning(
            f"Rejected unverified inquiry submission attempt by user '{current_user.id}'"
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your email address before submitting an inquiry.",
        )

    repo = get_inquiry_repository()
    verified_user_id = current_user.id

    # Idempotent accidental double-submission guard scoped to the verified guest account
    try:
        recent_dup = repo.find_recent_duplicate(
            email=inquiry.email,
            room_id=inquiry.roomId,
            check_in_date=inquiry.checkInDate,
            check_out_date=inquiry.checkOutDate,
            within_minutes=5,
        )
        if (
            recent_dup
            and recent_dup.get("userId") == verified_user_id
            and (recent_dup.get("message") or "").strip() == (inquiry.message or "").strip()
        ):
            existing_ref = recent_dup["referenceId"]
            logger.info(f"Prevented duplicate inquiry submission; returning existing reference '{existing_ref}'.")
            return InquiryConfirmation(
                referenceId=existing_ref,
                statusLabel=recent_dup.get("status", "Pending Confirmation"),
                receivedAt=recent_dup.get("receivedAt", datetime.now(timezone.utc).isoformat()),
                message=(
                    f"Thank you, {inquiry.fullName}. Your {inquiry.inquiryType.lower()} is already logged "
                    f"under reference {existing_ref} for written follow-up by the Front Desk (Phone: 9692229676). "
                    f"Please note that an inquiry is not a confirmed reservation until confirmed in writing."
                ),
                claimToken=None,
            )
    except Exception as e:
        logger.warning(f"Duplicate check skipped due to read error: {type(e).__name__}")

    reference_id = _generate_unique_reference_id(repo)
    now_iso = datetime.now(timezone.utc).isoformat()

    record: Dict[str, Any] = {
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
        "userId": verified_user_id,
        "claimTokenHash": None,
        "adminNotes": "",
        "assignedStaff": "",
        "updatedAt": None,
        "updatedBy": None,
    }

    try:
        repo.create(record)
    except Exception as e:
        logger.error(f"Database error saving inquiry '{reference_id}': {type(e).__name__}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to record your inquiry due to an internal storage issue. Please contact the front desk at 9692229676.",
        )

    email_svc = get_email_service()
    if email_svc.is_configured:
        background_tasks.add_task(email_svc.notify_inquiry_logged, record, repo.db)

    logger.info(
        f"Inquiry logged: {reference_id} (User: {verified_user_id}) [{inquiry.inquiryType}]"
    )

    return InquiryConfirmation(
        referenceId=reference_id,
        statusLabel="Pending Confirmation",
        receivedAt=now_iso,
        message=(
            f"Thank you, {inquiry.fullName}. Your {inquiry.inquiryType.lower()} has been logged "
            f"under reference {reference_id} for written follow-up by the Front Desk (Phone: 9692229676). "
            f"Please note that an inquiry is not a confirmed reservation until confirmed in writing."
        ),
        claimToken=None,
    )


@router.get("/inquiries/my", response_model=List[Dict[str, Any]])
async def list_my_inquiries(
    current_user: AuthenticatedUser = Depends(get_current_user),
    _api_key: str = Depends(verify_api_key),
) -> List[Dict[str, Any]]:
    """Returns strictly the inquiries owned by the authenticated guest's user UUID."""
    try:
        repo = get_inquiry_repository()
        inquiries = repo.get_by_user(user_id=current_user.id)
        return [_sanitize_guest_view(i) for i in inquiries]
    except Exception as e:
        logger.error(f"Error fetching inquiries for user '{current_user.id}': {type(e).__name__}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to retrieve your inquiries at this time.",
        )


@router.post("/inquiries/claim", status_code=status.HTTP_200_OK)
async def claim_unowned_inquiry(
    payload: ClaimInquiryRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    _api_key: str = Depends(verify_api_key),
) -> Dict[str, Any]:
    """
    Atomically binds an unowned walk-in inquiry to the authenticated guest's user UUID
    when ALL conditions hold:
    - Verified email confirmed by trusted JWT hook or server-side Supabase Admin check.
    - Valid one-time cryptographic `claimToken` matching the inquiry's stored hash.
    - Uniform HTTP 403 returned for missing, already-claimed, mismatched, or invalid attempts
      to prevent inquiry/account enumeration.
    """
    generic_denied = HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Unable to claim inquiry. Ensure your email is verified and your reference ID and claim token are valid.",
    )

    is_verified = await resolve_verified_email_status(current_user)
    if not is_verified or not current_user.email:
        raise generic_denied

    repo = get_inquiry_repository()
    claimed = repo.link_owner_if_unowned(
        user_id=current_user.id,
        verified_email=current_user.email,
        reference_id=payload.referenceId,
        claim_token=payload.claimToken,
    )
    if not claimed:
        raise generic_denied

    return {
        "ok": True,
        "linkedCount": 1,
        "linkedReferences": [payload.referenceId.strip()],
    }


@router.get("/inquiries/stats", response_model=InquiryStats)
async def get_inquiry_stats(
    admin: AuthenticatedUser = Depends(require_admin),
    _api_key: str = Depends(verify_api_key),
) -> InquiryStats:
    """Returns summary statistics for management dashboard (Admin only)."""
    repo = get_inquiry_repository()
    try:
        stats = repo.get_stats()
        return InquiryStats(**stats)
    except Exception as e:
        logger.error(f"Error retrieving inquiry stats: {type(e).__name__}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to compute inquiry statistics.",
        )


@router.get("/inquiries/analytics", response_model=Dict[str, Any])
async def get_inquiry_analytics(
    admin: AuthenticatedUser = Depends(require_admin),
    _api_key: str = Depends(verify_api_key),
    date_from: Optional[str] = Query(None, alias="dateFrom", description="Received date lower bound YYYY-MM-DD"),
    date_to: Optional[str] = Query(None, alias="dateTo", description="Received date upper bound YYYY-MM-DD"),
) -> Dict[str, Any]:
    """Returns global inquiry distribution and trend analytics from SQLite (Admin only)."""
    clean_from, clean_to = validate_date_range_filters(date_from, date_to)
    repo = get_inquiry_repository()
    try:
        return repo.get_analytics(date_from=clean_from, date_to=clean_to)
    except Exception as e:
        logger.error(f"Error retrieving inquiry analytics: {type(e).__name__}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to compute inquiry analytics.",
        )


@router.get("/inquiries/{reference_id}", response_model=Dict[str, Any])
async def get_inquiry_detail(
    reference_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    _api_key: str = Depends(verify_api_key),
) -> Dict[str, Any]:
    """Retrieves details for a specific inquiry with strict ownership & admin checks."""
    repo = get_inquiry_repository()
    inquiry = repo.get_by_reference(reference_id)

    if current_user.is_admin:
        if not inquiry:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Inquiry '{reference_id}' was not found.",
            )
        return inquiry

    # Uniform HTTP 403 for missing or non-owned inquiries prevents reference enumeration by guests
    is_owner = bool(inquiry and inquiry.get("userId") and inquiry.get("userId") == current_user.id)
    if not is_owner:
        logger.warning(
            f"Unauthorized inquiry access attempt by user '{current_user.id}' for reference '{reference_id}'."
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. You do not have permission to view this inquiry.",
        )

    return _sanitize_guest_view(inquiry)


# -----------------------------------------------------------------------------
# Admin-Only Protected Endpoints
# -----------------------------------------------------------------------------

@router.get("/inquiries", response_model=List[Dict[str, Any]])
async def list_inquiries(
    response: Response,
    admin: AuthenticatedUser = Depends(require_admin),
    _api_key: str = Depends(verify_api_key),
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by status"),
    room_filter: Optional[str] = Query(None, alias="room", description="Filter by room category ID"),
    inquiry_type_filter: Optional[str] = Query(None, alias="inquiryType", description="Filter by inquiry type"),
    date_from: Optional[str] = Query(None, alias="dateFrom", description="Received date lower bound YYYY-MM-DD"),
    date_to: Optional[str] = Query(None, alias="dateTo", description="Received date upper bound YYYY-MM-DD"),
    search: Optional[str] = Query(None, description="Search by name, email, phone, or referenceId"),
    sort_by: str = Query("receivedAt", description="Sort column (receivedAt, checkInDate, status, fullName, roomId)"),
    sort_order: str = Query("desc", description="Sort order (asc or desc)"),
    limit: int = Query(100, ge=1, le=500, description="Max records to return"),
    offset: int = Query(0, ge=0, description="Pagination offset"),
) -> List[Dict[str, Any]]:
    """
    Lists logged guest inquiries for administrative review with filtering, sorting, and pagination.
    Returns total matching count in `X-Total-Count` header.
    """
    clean_from, clean_to = validate_date_range_filters(date_from, date_to)

    repo = get_inquiry_repository()
    try:
        total_matching = repo.count_filtered(
            status_filter=status_filter,
            search=search,
            room_filter=room_filter,
            inquiry_type_filter=inquiry_type_filter,
            date_from=clean_from,
            date_to=clean_to,
        )
        response.headers["X-Total-Count"] = str(total_matching)
        return repo.list_all(
            status_filter=status_filter,
            search=search,
            room_filter=room_filter,
            inquiry_type_filter=inquiry_type_filter,
            date_from=clean_from,
            date_to=clean_to,
            sort_by=sort_by,
            sort_order=sort_order,
            limit=limit,
            offset=offset,
        )
    except Exception as e:
        logger.error(f"Error querying inquiries in admin list: {type(e).__name__}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to retrieve inquiries database.",
        )


@router.patch("/inquiries/{reference_id}", response_model=Dict[str, Any])
async def update_inquiry(
    reference_id: str,
    update_data: InquiryUpdate,
    background_tasks: BackgroundTasks,
    admin: AuthenticatedUser = Depends(require_admin),
    _api_key: str = Depends(verify_api_key),
) -> Dict[str, Any]:
    """Updates the operational status, staff assignment, or internal notes of a guest inquiry."""
    repo = get_inquiry_repository()
    admin_identity = admin.email or admin.id

    updated, previous_status = repo.update_with_previous(
        reference_id=reference_id,
        update_data=update_data.model_dump(exclude_unset=True),
        admin_identity=admin_identity,
    )

    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Inquiry with reference '{reference_id}' was not found.",
        )

    new_status = str(updated.get("status") or "")
    if (
        update_data.status is not None
        and previous_status is not None
        and new_status.lower() != previous_status.lower()
    ):
        email_svc = get_email_service()
        if email_svc.is_configured:
            background_tasks.add_task(
                email_svc.notify_inquiry_status_updated,
                previous_status,
                updated,
                repo.db,
            )

    logger.info(f"Admin '{admin_identity}' updated inquiry '{reference_id}'")
    return updated


@router.delete("/inquiries/{reference_id}", status_code=status.HTTP_200_OK)
async def delete_inquiry(
    reference_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
    _api_key: str = Depends(verify_api_key),
) -> Dict[str, Any]:
    """Deletes or purges an inquiry record from SQLite database."""
    repo = get_inquiry_repository()
    admin_identity = admin.email or admin.id
    deleted = repo.delete(reference_id, actor_identity=admin_identity)

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Inquiry with reference '{reference_id}' was not found.",
        )

    logger.info(f"Admin '{admin_identity}' deleted inquiry '{reference_id}'")
    return {
        "ok": True,
        "message": f"Inquiry '{reference_id}' was successfully deleted.",
        "referenceId": reference_id,
    }
