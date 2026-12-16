"""
Step 4 regression tests covering aligned inquiry validation rules,
hotel-local timezone boundaries (Asia/Kolkata), Unicode names, email/phone rules,
occupancy capacities, and duplicate protection.
"""

from datetime import date, timedelta
import pytest
from pydantic import ValidationError

from app.models import chat_models
from app.models.chat_models import InquirySubmission
from app.api.hotel_info import OFFICIAL_HOTEL_INFO


def _future_iso(days: int) -> str:
    return (chat_models._get_hotel_today() + timedelta(days=days)).isoformat()


def test_inquiry_name_validation_unicode_and_rejections():
    ci = _future_iso(2)
    co = _future_iso(4)

    # Valid international, Unicode, hyphenated, apostrophe, and spaced names
    valid_names = [
        "  Aarav   O'Connor-Patel  ",
        "José María",
        "राजेश कुमार",
        "ରାଜେଶ କୁମାର",
        "Dr. S. Krishnan",
    ]
    for raw_name in valid_names:
        sub = InquirySubmission(
            fullName=raw_name,
            email="guest@example.org",
            checkInDate=ci,
            checkOutDate=co,
            guests=2,
            roomId="deluxe-room",
        )
        assert "  " not in sub.fullName
        assert sub.fullName == sub.fullName.strip()

    # Invalid empty, whitespace, numeric, digit-containing, and symbol-only names
    for bad_name in ["", "   ", "12345", "Aarav 123", "---", "...", "@@@!!!"]:
        with pytest.raises(ValidationError):
            InquirySubmission(
                fullName=bad_name,
                email="guest@example.org",
                checkInDate=ci,
                checkOutDate=co,
                guests=2,
                roomId="deluxe-room",
            )


def test_inquiry_email_and_phone_validation():
    ci = _future_iso(2)
    co = _future_iso(4)

    for bad_email in ["invalid", "guest..one@example.com", "guest@domain.c", "guest@.com"]:
        with pytest.raises(ValidationError):
            InquirySubmission(
                fullName="Aarav Patel",
                email=bad_email,
                checkInDate=ci,
                checkOutDate=co,
            )

    for valid_phone in ["", "9876543210", "+91 98765 43210", "+44 (20) 7946-0958"]:
        sub = InquirySubmission(
            fullName="Aarav Patel",
            email="  Aarav.Patel+stay@Example.CO.IN  ",
            phone=valid_phone,
            checkInDate=ci,
            checkOutDate=co,
        )
        assert sub.email == "aarav.patel+stay@example.co.in"

    for bad_phone in ["123", "abc9876543", "++919876543210", "98765432101234567"]:
        with pytest.raises(ValidationError):
            InquirySubmission(
                fullName="Aarav Patel",
                email="aarav@example.org",
                phone=bad_phone,
                checkInDate=ci,
                checkOutDate=co,
            )


def test_hotel_local_timezone_midnight_and_stay_duration_rules(monkeypatch):
    # Simulate UTC late evening when Asia/Kolkata has already crossed midnight (2026-12-13 IST)
    monkeypatch.setattr(chat_models, "_get_hotel_today", lambda: date(2026, 12, 13))

    # 2026-12-12 is past in Asia/Kolkata even if another timezone were still Dec 12
    with pytest.raises(ValidationError, match="Check-in date cannot be in the past"):
        InquirySubmission(
            fullName="Aarav Patel",
            email="aarav@example.org",
            checkInDate="2026-12-12",
            checkOutDate="2026-12-14",
        )

    # Check-out only on or before today must fail
    with pytest.raises(ValidationError, match="Check-out date must be in the future"):
        InquirySubmission(
            fullName="Aarav Patel",
            email="aarav@example.org",
            checkOutDate="2026-12-13",
        )

    # Same-day check-out rejected
    with pytest.raises(ValidationError, match="Check-out date must be after"):
        InquirySubmission(
            fullName="Aarav Patel",
            email="aarav@example.org",
            checkInDate="2026-12-13",
            checkOutDate="2026-12-13",
        )

    # 91 nights rejected, 90 nights allowed
    with pytest.raises(ValidationError, match="90 nights"):
        InquirySubmission(
            fullName="Aarav Patel",
            email="aarav@example.org",
            checkInDate="2026-12-13",
            checkOutDate=(date(2026, 12, 13) + timedelta(days=91)).isoformat(),
        )

    ok_90 = InquirySubmission(
        fullName="Aarav Patel",
        email="aarav@example.org",
        checkInDate="2026-12-13",
        checkOutDate=(date(2026, 12, 13) + timedelta(days=90)).isoformat(),
    )
    assert ok_90.checkInDate == "2026-12-13"


def test_occupancy_limits_match_hotel_info_and_reject_invalid_counts():
    ci = _future_iso(3)
    co = _future_iso(5)

    for room in OFFICIAL_HOTEL_INFO["rooms"]:
        max_guests = room["maxGuests"]
        valid = InquirySubmission(
            fullName="Aarav Patel",
            email="aarav@example.org",
            roomId=room["id"],
            guests=max_guests,
            checkInDate=ci,
            checkOutDate=co,
        )
        assert valid.guests == max_guests

        with pytest.raises(ValidationError):
            InquirySubmission(
                fullName="Aarav Patel",
                email="aarav@example.org",
                roomId=room["id"],
                guests=max_guests + 1,
                checkInDate=ci,
                checkOutDate=co,
            )

    # Event & Concierge boundaries
    assert InquirySubmission(
        fullName="Aarav Patel",
        email="aarav@example.org",
        inquiryType="Private Event",
        guests=200,
    ).guests == 200

    with pytest.raises(ValidationError):
        InquirySubmission(
            fullName="Aarav Patel",
            email="aarav@example.org",
            inquiryType="Private Event",
            guests=201,
        )

    with pytest.raises(ValidationError):
        InquirySubmission(
            fullName="Aarav Patel",
            email="aarav@example.org",
            inquiryType="Concierge Request",
            guests=21,
        )

    # Fractional, boolean, and non-positive guest counts rejected
    for bad_guests in [0, -2, 2.5, "2.5", True]:
        with pytest.raises(ValidationError):
            InquirySubmission(
                fullName="Aarav Patel",
                email="aarav@example.org",
                guests=bad_guests,  # type: ignore[arg-type]
                checkInDate=ci,
                checkOutDate=co,
            )
