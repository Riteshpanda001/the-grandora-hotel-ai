"""
Integration tests for FastAPI endpoints: /health, /api/v1/chat, /api/v1/feedback.
"""

from fastapi.testclient import TestClient
import pytest
from app.main import app


@pytest.fixture(scope="module")
def client():
    """Provides a TestClient with lifespan context executed."""
    with TestClient(app) as test_client:
        yield test_client


def test_root_endpoint(client):
    """Tests GET / returns service information."""
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "online"
    assert "The Grandora Hotel" in data["service"]


def test_health_endpoint(client):
    """Tests GET /health returns healthy status."""
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["vector_store_loaded"] is True
    assert data["total_chunks"] > 0


def test_chat_endpoint_valid_request(client):
    """Tests POST /api/v1/chat returns concierge answer with sources."""
    payload = {
        "message": "What time is check in and check out at The Grandora?",
        "session_id": "guest_session_100",
    }
    response = client.post("/api/v1/chat", json=payload)
    assert response.status_code == 200
    data = response.json()

    assert data["session_id"] == "guest_session_100"
    assert "response_time_ms" in data
    assert isinstance(data["sources"], list)
    assert len(data["sources"]) > 0
    # Must retrieve relevant source chunks from official PDF
    assert any("2:00 PM" in s["content"] or "11:00 AM" in s["content"] or "Check-In" in s["content"] for s in data["sources"])
    # Must provide safe, un-fabricated response referencing front desk or times
    assert "9692229676" in data["message"] or "2:00 PM" in data["message"]


def test_chat_session_history(client):
    """Tests retrieving and clearing session history."""
    session_id = "history_test_session"
    # Send a turn
    client.post("/api/v1/chat", json={"message": "Do you have a spa?", "session_id": session_id})

    # Retrieve history
    hist_resp = client.get(f"/api/v1/chat/history/{session_id}")
    assert hist_resp.status_code == 200
    history = hist_resp.json()
    assert len(history) >= 2  # user message and assistant reply

    # Clear history
    del_resp = client.delete(f"/api/v1/chat/history/{session_id}")
    assert del_resp.status_code == 204

    # Verify empty
    hist_resp_after = client.get(f"/api/v1/chat/history/{session_id}")
    assert len(hist_resp_after.json()) == 0


def test_feedback_submission(client):
    """Tests POST /api/v1/feedback records guest review."""
    payload = {
        "session_id": "guest_session_100",
        "rating": 5,
        "comments": "The concierge provided fast and exceptionally polite details on the luxury suite!"
    }
    response = client.post("/api/v1/feedback", json=payload)
    assert response.status_code == 201
    data = response.json()
    assert data["status"] == "recorded"
    assert "id" in data


def test_hotel_info_endpoint(client):
    """Tests GET /api/hotel-info returns authoritative hotel details."""
    response = client.get("/api/hotel-info")
    assert response.status_code == 200
    data = response.json()
    assert data["hotelName"] == "The Grandora Hotel"
    assert "Brahmapur" in data["location"]["city"] or "Berhampur" in data["location"]["city"]
    assert data["location"]["phone"] == "9692229676"
    assert len(data["rooms"]) == 5
    # Verify Deluxe Room published rate is ₹3,000
    deluxe = next((r for r in data["rooms"] if r["id"] == "deluxe-room"), None)
    assert deluxe is not None
    assert deluxe["publishedRateInr"] == 3000


def test_inquiry_submission_and_retrieval(client):
    """Tests POST /api/inquiries enforces verified auth and links to guest & admin retrieval."""
    import jwt, time
    from app.core.config import get_settings
    settings = get_settings()
    secret = settings.SUPABASE_JWT_SECRET or settings.SECRET_KEY

    payload = {
        "fullName": "Priya Sharma",
        "email": "priya.sharma@example.in",
        "phone": "+91 98765 43210",
        "checkInDate": "2027-06-10",
        "checkOutDate": "2027-06-12",
        "guests": 2,
        "roomId": "deluxe-room",
        "inquiryType": "Reservation Inquiry",
        "message": "Requesting quiet room facing campus."
    }
    assert client.post("/api/inquiries", json=payload).status_code == 401

    unverified_guest_token = jwt.encode(
        {
            "sub": "guest-priya-chat-test",
            "email": "priya.sharma@example.in",
            "aud": "authenticated",
            "exp": int(time.time()) + 3600,
            "app_metadata": {"role": "guest"},
        },
        secret,
        algorithm="HS256",
    )
    assert (
        client.post(
            "/api/inquiries",
            json=payload,
            headers={"Authorization": f"Bearer {unverified_guest_token}"},
        ).status_code
        == 403
    )

    verified_guest_token = jwt.encode(
        {
            "sub": "guest-priya-chat-test",
            "email": "priya.sharma@example.in",
            "email_verified": True,
            "aud": "authenticated",
            "exp": int(time.time()) + 3600,
            "app_metadata": {"role": "guest"},
        },
        secret,
        algorithm="HS256",
    )
    create_resp = client.post(
        "/api/inquiries",
        json=payload,
        headers={"Authorization": f"Bearer {verified_guest_token}"},
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert "referenceId" in created
    assert created["statusLabel"] == "Pending Confirmation"
    assert created.get("claimToken") is None

    # Verify guest sees the linked inquiry in /api/inquiries/my
    my_resp = client.get("/api/inquiries/my", headers={"Authorization": f"Bearer {verified_guest_token}"})
    assert my_resp.status_code == 200
    assert any(i["referenceId"] == created["referenceId"] for i in my_resp.json())

    # Verify unauthenticated listing is blocked (HTTP 401)
    unauth_resp = client.get("/api/inquiries")
    assert unauth_resp.status_code == 401

    # Verify retrieval with admin authorization
    admin_token = jwt.encode(
        {
            "sub": "admin-chat-tester",
            "email": "admin@grandora.com",
            "aud": "authenticated",
            "exp": int(time.time()) + 3600,
            "app_metadata": {"role": "admin"},
        },
        secret,
        algorithm="HS256",
    )
    list_resp = client.get("/api/inquiries", headers={"Authorization": f"Bearer {admin_token}"})
    assert list_resp.status_code == 200
    inquiries = list_resp.json()
    assert any(i["referenceId"] == created["referenceId"] for i in inquiries)


def test_inquiry_validation(client):
    """Tests POST /api/inquiries rejects invalid input for verified guests."""
    import jwt, time
    from app.core.config import get_settings
    settings = get_settings()
    secret = settings.SUPABASE_JWT_SECRET or settings.SECRET_KEY
    verified_guest_token = jwt.encode(
        {
            "sub": "guest-validation-test",
            "email": "valid@example.com",
            "email_verified": True,
            "aud": "authenticated",
            "exp": int(time.time()) + 3600,
            "app_metadata": {"role": "guest"},
        },
        secret,
        algorithm="HS256",
    )
    headers = {"Authorization": f"Bearer {verified_guest_token}"}

    # Invalid email
    bad_email_resp = client.post(
        "/api/inquiries",
        json={"fullName": "Test User", "email": "not-an-email"},
        headers=headers,
    )
    assert bad_email_resp.status_code == 422 or bad_email_resp.status_code == 400

    # Short name
    bad_name_resp = client.post(
        "/api/inquiries",
        json={"fullName": "", "email": "valid@example.com"},
        headers=headers,
    )
    assert bad_name_resp.status_code == 422 or bad_name_resp.status_code == 400


def test_root_api_chat_endpoint(client):
    """Tests POST /api/chat (used by frontend proxy) works identically to /api/v1/chat."""
    payload = {
        "message": "Where is The Grandora Hotel located?",
        "history": []
    }
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert "message" in data or "reply" in data
    assert "sources" in data
