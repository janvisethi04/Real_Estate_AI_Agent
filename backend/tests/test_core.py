from datetime import datetime, timedelta
import pytest
from httpx import ASGITransport, AsyncClient

from app.config import settings
from app.db import close_db, get_pool, init_db
from app.main import app
from app.services.guardrails import (
    IST,
    compute_score_label,
    evaluate_budget_match,
    is_dnd_message,
    normalize_phone,
)


def test_phone_normalization():
    assert normalize_phone("9876543210") == "+919876543210"
    assert normalize_phone("whatsapp:+91 98765-43210") == "+919876543210"
    assert normalize_phone("919876543210") == "+919876543210"


def test_dnd_detection():
    assert is_dnd_message("STOP") is True
    assert is_dnd_message("Bhai call mat karo please") is True
    assert is_dnd_message("Wrong number hai") is True
    assert is_dnd_message("3 BHK ka price kya hai?") is False


def test_three_way_budget():
    status, stretch, _ = evaluate_budget_match(80.0, 75.0, 115.0)
    assert status == "in_budget" and stretch is False

    status, stretch, _ = evaluate_budget_match(68.0, 75.0, 115.0)
    assert status == "stretchable" and stretch is True

    status, stretch, _ = evaluate_budget_match(30.0, 75.0, 115.0)
    assert status == "out_of_budget" and stretch is False


def test_score_labels():
    assert compute_score_label(15) == "Cold"
    assert compute_score_label(40) == "Warm"
    assert compute_score_label(70) == "Hot"


@pytest.mark.asyncio
async def test_e2e_lead_flow_and_guardrails():
    await init_db()
    pool = get_pool()
    test_phone = "+919999888877"
    meta_phone = "+919999777666"
    async with pool.acquire() as conn:
        await conn.execute("DELETE FROM leads WHERE phone IN ($1, $2)", test_phone, meta_phone)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 0. Dashboard Auth Guard
        r_unauth = await client.get("/api/dashboard/overview")
        assert r_unauth.status_code == 401

        r_login = await client.post(
            "/api/auth/login",
            json={"username": settings.DASHBOARD_USERNAME, "password": settings.DASHBOARD_PASSWORD},
        )
        assert r_login.status_code == 200
        auth_headers = {"Authorization": f"Bearer {r_login.json()['access_token']}"}

        # 1. Meta Lead Ads Webhook Verification & Ingest
        r_meta_get = await client.get(
            f"/webhooks/meta/leads?hub.mode=subscribe&hub.verify_token={settings.META_VERIFY_TOKEN}&hub.challenge=12345"
        )
        assert r_meta_get.status_code == 200 and r_meta_get.text == "12345"

        r_meta_post = await client.post(
            "/webhooks/meta/leads",
            json={
                "entry": [
                    {
                        "changes": [
                            {"value": {"phone_number": meta_phone, "full_name": "Meta Lead"}}
                        ]
                    }
                ]
            },
        )
        assert r_meta_post.status_code == 200
        assert len(r_meta_post.json()["ingested"]) == 1

        # 2. Ingest & Dedup
        r1 = await client.post("/api/leads/ingest", json={"phone": "9999888877", "name": "Amit"})
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["is_new"] is True
        lead_id = d1["lead"]["id"]
        token = d1["lead"]["buyer_token"]

        r2 = await client.post("/api/leads/ingest", json={"phone": "+91 9999888877"})
        assert r2.status_code == 200
        assert r2.json()["is_new"] is False
        assert r2.json()["lead"]["id"] == lead_id

        # 3. Stretchable Qualification
        rq = await client.post(
            f"/api/leads/{lead_id}/qualify",
            json={"budget_lakhs": 68.0, "preferred_bhk": 3, "preferred_locality": "Sector 150"},
        )
        assert rq.status_code == 200
        assert rq.json()["lead"]["is_stretchable"] is True
        assert rq.json()["lead"]["stage"] == "BUYER_PAGE_SENT"

        # 4. Buyer Page & Click Tracking
        rb = await client.get(f"/api/buyer/{token}")
        assert rb.status_code == 200
        assert len(rb.json()["units"]) >= 3

        rt = await client.post(
            f"/api/buyer/{token}/track",
            json={"event_type": "floorplan_click", "payload": {"unit": "3 BHK"}},
        )
        assert rt.status_code == 200
        assert rt.json()["score_points"] >= 50

        # 5. Custom Slot Booking (Google Meet) + Double-Book Prevention + .ics + Feedback
        slot_dt = (datetime.now(IST) + timedelta(days=2)).replace(
            hour=11, minute=0, second=0, microsecond=0
        )
        rv = await client.post(
            "/api/visits/book",
            json={"buyer_token": token, "visit_type": "google_meet", "slot_start": slot_dt.isoformat()},
        )
        assert rv.status_code == 200
        visit_id = rv.json()["visit"]["id"]
        assert rv.json()["visit"]["meet_link"] is not None

        rv_dup = await client.post(
            "/api/visits/book",
            json={"buyer_token": token, "visit_type": "in_person", "slot_start": slot_dt.isoformat()},
        )
        assert rv_dup.status_code == 400

        rics = await client.get(f"/api/visits/{visit_id}/ics")
        assert rics.status_code == 200
        assert b"BEGIN:VCALENDAR" in rics.content

        # 6. Max 2 Reschedules Cap
        for i in (1, 2):
            new_dt = slot_dt + timedelta(hours=i)
            rr = await client.post(
                f"/api/visits/{visit_id}/reschedule",
                json={"new_slot_start": new_dt.isoformat()},
            )
            assert rr.status_code == 200

        rr3 = await client.post(
            f"/api/visits/{visit_id}/reschedule",
            json={"new_slot_start": (slot_dt + timedelta(hours=4)).isoformat()},
        )
        assert rr3.status_code == 400
        assert "Maximum reschedule limit" in rr3.json()["detail"]

        # 7. Visit Feedback Split
        rf = await client.post(
            f"/api/visits/{visit_id}/feedback",
            json={"rating": 5, "outcome": "ready_to_book"},
        )
        assert rf.status_code == 200
        assert rf.json()["visit"]["feedback_outcome"] == "ready_to_book"

        # 8. Broker Live Chat Takeover & Resume (with Auth)
        r_chat = await client.post(
            f"/api/dashboard/leads/{lead_id}/chat",
            headers=auth_headers,
            json={"body": "Hi Amit, main Rahul bol raha hoon."},
        )
        assert r_chat.status_code == 200
        r_res = await client.post(f"/api/dashboard/leads/{lead_id}/resume", headers=auth_headers)
        assert r_res.status_code == 200
        assert r_res.json()["ai_paused"] is False

        # 9. WhatsApp DND Opt-Out
        r_wa = await client.post(
            "/webhooks/twilio/whatsapp",
            data={"From": f"whatsapp:{test_phone}", "Body": "STOP calling me", "MessageSid": "SM123"},
        )
        assert r_wa.status_code == 200
        r_det = await client.get(f"/api/dashboard/leads/{lead_id}", headers=auth_headers)
        assert r_det.json()["lead"]["dnd"] is True

    async with pool.acquire() as conn:
        await conn.execute("DELETE FROM leads WHERE phone IN ($1, $2)", test_phone, meta_phone)
    await close_db()
