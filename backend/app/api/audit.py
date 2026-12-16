"""
Read-only Administrator Audit Log inspection and secure CSV export endpoints.
Strictly enforces Supabase Admin RBAC and internal API key verification.
"""

from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, Query, Response

from app.core.auth import AuthenticatedUser, require_admin
from app.core.security import validate_date_range_filters, verify_api_key
from app.db.audit_repo import get_audit_repository

router = APIRouter(tags=["Administrator Audit Logs"])


@router.get("/audit/logs")
async def list_audit_logs(
    response: Response,
    action_type: Optional[str] = Query(None, alias="actionType", max_length=80),
    date_from: Optional[str] = Query(None, alias="dateFrom", max_length=20),
    date_to: Optional[str] = Query(None, alias="dateTo", max_length=20),
    search: Optional[str] = Query(None, max_length=120),
    limit: int = Query(20, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _api_key: str = Depends(verify_api_key),
    _admin: AuthenticatedUser = Depends(require_admin),
) -> Dict[str, Any]:
    """
    Lists sanitized, read-only audit logs with server-side pagination and filters (Admin only).
    Exposes matching count via `X-Total-Count` and payload `total`.
    """
    clean_from, clean_to = validate_date_range_filters(date_from, date_to)
    repo = get_audit_repository()
    total = repo.count_filtered(
        action_type=action_type,
        date_from=clean_from,
        date_to=clean_to,
        search=search,
    )
    items = repo.list_filtered(
        action_type=action_type,
        date_from=clean_from,
        date_to=clean_to,
        search=search,
        limit=limit,
        offset=offset,
    )
    action_types = repo.list_action_types()
    response.headers["X-Total-Count"] = str(total)
    return {
        "items": items,
        "total": total,
        "limit": limit,
        "offset": offset,
        "actionTypes": action_types,
    }


@router.get("/audit/logs/export")
async def export_audit_logs_csv(
    action_type: Optional[str] = Query(None, alias="actionType", max_length=80),
    date_from: Optional[str] = Query(None, alias="dateFrom", max_length=20),
    date_to: Optional[str] = Query(None, alias="dateTo", max_length=20),
    search: Optional[str] = Query(None, max_length=120),
    _api_key: str = Depends(verify_api_key),
    _admin: AuthenticatedUser = Depends(require_admin),
) -> Response:
    """
    Exports filtered, sanitized, formula-injection-protected audit logs as CSV (Admin only).
    """
    clean_from, clean_to = validate_date_range_filters(date_from, date_to)
    repo = get_audit_repository()
    csv_body = repo.export_filtered_csv(
        action_type=action_type,
        date_from=clean_from,
        date_to=clean_to,
        search=search,
    )
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="grandora-audit-logs.csv"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
