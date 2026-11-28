"""
Guest inquiry handling and persistence module for The Grandora Hotel.
Uses SQLite repository with ACID transactions and automatic JSON migration/backup.
Enforces Role-Based Access Control (RBAC) and Guest Ownership Rules:
- Public visitors can submit inquiries (POST /inquiries) without an account.
- Authenticated guests have their Supabase Auth UUID (from verified token) associated automatically.
- User ID is derived strictly from verified access token claims, never from user-submitted form data.
- Authenticated guests can retrieve only their own inquiries (GET /inquiries/my, GET /inquiries/{ref}).
- Guests are strictly forbidden from viewing, updating, or deleting other guests' inquiries.
- Only administrators can list all inquiries, update operational status, or delete records.
- Preserves the distinct inquiry workflow (inquiries are NOT confirmed room bookings).
"""

import time
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, HTTPException, Depends, Query, status

from app.models.chat_models import (
    InquirySubmission,
    InquiryConfirmation,
    InquiryUpdate,
    InquiryStats,
)
from app.core.logging_config import logger
from app.core.auth import (
    AuthenticatedUser,
    get_current_user,
    require_admin,
    get_optional_user,
)
from app.db.inquiry_repo import get_inquiry_repository

router = APIRouter(tags=["Guest Inquiries & Management"])


def _sanitize_guest_view(inquiry: Dict[str, Any]) -> Dict[str, Any]:
    """Sanitizes an inquiry record to return only permitted guest fields (hiding internal admin notes)."""
    return {
        "referenceId": inquiry.get("referenceId"),
        "receivedAt": inquiry.get("receivedAt"),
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


# -----------------------------------------------------------------------------
# Public & Guest Endpoints
# -----------------------------------------------------------------------------

@router.post("/inquiries", response_model=InquiryConfirmation, status_code=status.HTTP_201_CREATED)
async def submit_inquiry(
    inquiry: InquirySubmission,
    user: Optional[AuthenticatedUser] = Depends(get_optional_user),
) -> InquiryConfirmation:
    """
    Submits a guest inquiry for reservations, rate confirmation, or event spaces.
    Stores inquiry in SQLite and provides a unique reference number.
    Security: The authenticated user UUID is read strictly from the verified access token,
    never from client-provided user_id parameters.
    Public submissions without login are supported and handled gracefully.
    Note: Submitting an inquiry does not constitute a confirmed room reservation.
    """
    if inquiry.checkInDate and inquiry.checkOutDate:
        if inquiry.checkOutDate <= inquiry.checkInDate:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Check-out date must be chronologically after the check-in date."
            )

    reference_id = f"GRD-{str(int(time.time() * 1000))[-6:]}"
    now_iso = datetime.now(timezone.utc).isoformat()

    # Derived strictly from verified token, or None if unauthenticated public submission
    verified_user_id = user.id if user else None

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
        "adminNotes": "",
        "assignedStaff": "",
        "updatedAt": None,
        "updatedBy": None,
    }

    try:
        repo = get_inquiry_repository()
        repo.create(record)
    except Exception as e:
        logger.error(f"Database error saving inquiry '{reference_id}': {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to record your inquiry due to an internal storage issue. Please contact the front desk at 9692229676."
        )

    logger.info(
        f"Inquiry logged: {reference_id} for '{inquiry.fullName}' "
        f"(User: {verified_user_id or 'anonymous public'}) [{inquiry.inquiryType}]"
    )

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


@router.get("/inquiries/my", response_model=List[Dict[str, Any]])
async def list_my_inquiries(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    """
    Returns only the inquiries owned by or associated with the currently authenticated guest.
    Enforces strict tenant isolation: Guests cannot see other guests' inquiries.
    Hides internal administrative notes from the guest response.
    """
    try:
        repo = get_inquiry_repository()
        inquiries = repo.get_by_user(user_id=current_user.id, email=current_user.email)
        return [_sanitize_guest_view(i) for i in inquiries]
    except Exception as e:
        logger.error(f"Error fetching inquiries for user '{current_user.id}': {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to retrieve your inquiries at this time."
        )


@router.get("/inquiries/stats", response_model=InquiryStats)
async def get_inquiry_stats(
    admin: AuthenticatedUser = Depends(require_admin),
) -> InquiryStats:
    """
    Returns summary statistics for management dashboard.
    PROTECTED: Requires authoritative 'admin' role.
    """
    repo = get_inquiry_repository()
    try:
        stats = repo.get_stats()
        return InquiryStats(**stats)
    except Exception as e:
        logger.error(f"Error retrieving inquiry stats: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to compute inquiry statistics."
        )


@router.get("/inquiries/{reference_id}", response_model=Dict[str, Any])
async def get_inquiry_detail(
    reference_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Dict[str, Any]:
    """
    Retrieves details for a specific inquiry.
    - Administrators can view any inquiry along with internal notes.
    - Guests can view ONLY inquiries they own (matching their UUID or verified email).
    - If a guest attempts to view another guest's inquiry, returns HTTP 403 Forbidden.
    """
    repo = get_inquiry_repository()
    inquiry = repo.get_by_reference(reference_id)

    if not inquiry:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Inquiry '{reference_id}' was not found.",
        )

    # Admin access: Return full inquiry with administrative notes
    if current_user.is_admin:
        return inquiry

    # Guest access: Check ownership
    is_owner = (
        (inquiry.get("userId") and inquiry.get("userId") == current_user.id)
        or (current_user.email and str(inquiry.get("email", "")).strip().lower() == current_user.email.strip().lower())
    )

    if not is_owner:
        logger.warning(
            f"Unauthorized inquiry access attempt: User '{current_user.id}' ({current_user.email}) "
            f"attempted to view inquiry '{reference_id}' owned by '{inquiry.get('email')}'"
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
    admin: AuthenticatedUser = Depends(require_admin),
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by status"),
    search: Optional[str] = Query(None, description="Search by name, email, or referenceId"),
    limit: int = Query(100, ge=1, le=500, description="Max records to return"),
) -> List[Dict[str, Any]]:
    """
    Lists logged guest inquiries for administrative management and front desk review.
    PROTECTED: Requires authoritative 'admin' role in verified token.
    Unauthenticated -> HTTP 401. Guest user -> HTTP 403.
    """
    repo = get_inquiry_repository()
    try:
        return repo.list_all(status_filter=status_filter, search=search, limit=limit)
    except Exception as e:
        logger.error(f"Error querying inquiries in admin list: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to retrieve inquiries database."
        )


@router.patch("/inquiries/{reference_id}", response_model=Dict[str, Any])
async def update_inquiry(
    reference_id: str,
    update_data: InquiryUpdate,
    admin: AuthenticatedUser = Depends(require_admin),
) -> Dict[str, Any]:
    """
    Updates the operational status or internal notes of a guest inquiry.
    PROTECTED: Requires authoritative 'admin' role in verified token.
    Unauthenticated -> HTTP 401. Guest user -> HTTP 403.
    """
    repo = get_inquiry_repository()
    admin_identity = admin.email or admin.id

    updated = repo.update(
        reference_id=reference_id,
        update_data=update_data.model_dump(exclude_unset=True),
        admin_identity=admin_identity,
    )

    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Inquiry with reference '{reference_id}' was not found.",
        )

    logger.info(f"Admin '{admin_identity}' updated inquiry '{reference_id}'")
    return updated


@router.delete("/inquiries/{reference_id}", status_code=status.HTTP_200_OK)
async def delete_inquiry(
    reference_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
) -> Dict[str, Any]:
    """
    Deletes or purges an inquiry record from SQLite database.
    PROTECTED: Requires authoritative 'admin' role in verified token.
    Unauthenticated -> HTTP 401. Guest user -> HTTP 403.
    """
    repo = get_inquiry_repository()
    deleted = repo.delete(reference_id)

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Inquiry with reference '{reference_id}' was not found.",
        )

    logger.info(f"Admin '{admin.email or admin.id}' deleted inquiry '{reference_id}'")
    return {
        "ok": True,
        "message": f"Inquiry '{reference_id}' was successfully deleted.",
        "referenceId": reference_id,
    }
