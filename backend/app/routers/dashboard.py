import asyncio
import json
from datetime import datetime, timedelta
from typing import Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.config import settings
from app.db import get_pool, get_redis, publish_dashboard_event
from app.services.ai_agent import extract_qualification_from_text, generate_whatsapp_reply
from app.services.auth import create_dashboard_token, verify_dashboard_token
from app.services.automations import get_ai_actions, get_automations, log_ai_action, update_automations
from app.services.guardrails import IST, is_dnd_message, is_within_working_hours
from app.worker import process_visit_reminders
from app.services.leads import apply_qualification, log_message, mark_dnd, upsert_lead
from app.services.twilio_client import send_whatsapp_message, trigger_outbound_voice_call

router = APIRouter(prefix="/api", tags=["dashboard"])


class LoginIn(BaseModel):
    username: str
    password: str


class IngestLeadIn(BaseModel):
    phone: str
    name: Optional[str] = None
    source: str = "instagram_ad"
    trigger_call: bool = False


class QualifyLeadIn(BaseModel):
    budget_lakhs: Optional[float] = None
    preferred_bhk: Optional[int] = None
    preferred_locality: Optional[str] = None
    timeline: Optional[str] = None
    purpose: Optional[str] = None
    loan_status: Optional[str] = None
    summary: Optional[str] = None
    partial: bool = False


class BrokerChatIn(BaseModel):
    body: str


class HandoffRequestIn(BaseModel):
    reason: str = "discount_or_legal_query"


class ProjectIn(BaseModel):
    name: str
    locality: str
    city: str = "Noida"
    rera_id: Optional[str] = None
    possession_status: str = "Ready to Move"
    min_price_lakhs: float
    max_price_lakhs: float
    map_pin_url: Optional[str] = None
    highlights: list[str] = []
    faq_text: str = ""


class UnitIn(BaseModel):
    project_id: UUID
    title: str
    bhk: int
    carpet_area_sqft: int
    price_lakhs: float
    property_type: str = "Apartment"
    listing_type: str = "buy"
    facing: str = "Park Facing"
    furnishing: str = "Semi-Furnished"
    floor_plan_url: Optional[str] = None
    brochure_url: Optional[str] = None


class VisitStatusIn(BaseModel):
    status: str  # completed | no_show | cancelled


class ConversionIn(BaseModel):
    outcome: str  # CONVERTED | NOT_CONVERTED


@router.post("/auth/login")
async def login(body: LoginIn):
    if body.username != settings.DASHBOARD_USERNAME or body.password != settings.DASHBOARD_PASSWORD:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_dashboard_token(body.username)
    return {"ok": True, "access_token": token, "username": body.username}


@router.post("/leads/ingest")
async def ingest_lead(body: IngestLeadIn):
    lead, is_new = await upsert_lead(body.phone, body.name, body.source)
    if lead["dnd"]:
        return {"ok": False, "reason": "Lead is on Global DND", "lead": lead}

    call_sid = None
    if body.trigger_call:
        call_sid = trigger_outbound_voice_call(lead["phone"], lead["id"])
        pool = get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                "UPDATE leads SET stage = 'CALL_INITIATED', updated_at = NOW() WHERE id = $1",
                lead["id"],
            )
            await conn.execute(
                "INSERT INTO call_logs (lead_id, twilio_call_sid, direction, status) VALUES ($1, $2, 'outbound', 'initiated')",
                lead["id"],
                call_sid,
            )
    return {"ok": True, "is_new": is_new, "call_sid": call_sid, "lead": lead}


@router.post("/leads/{lead_id}/qualify")
async def qualify_lead(lead_id: UUID, body: QualifyLeadIn):
    try:
        updated = await apply_qualification(
            lead_id=lead_id,
            budget_lakhs=body.budget_lakhs,
            preferred_bhk=body.preferred_bhk,
            preferred_locality=body.preferred_locality,
            timeline=body.timeline,
            purpose=body.purpose,
            loan_status=body.loan_status,
            summary=body.summary,
            partial=body.partial,
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    return {"ok": True, "lead": updated}


@router.post("/leads/{lead_id}/handoff")
async def request_human_handoff(lead_id: UUID, body: HandoffRequestIn):
    pool = get_pool()
    now_ist = datetime.now(IST)
    in_hours = is_within_working_hours(
        now_ist, settings.BROKER_WORK_START_HOUR, settings.BROKER_WORK_END_HOUR
    )
    scheduled_for = (
        now_ist + timedelta(minutes=15)
        if in_hours
        else (now_ist + timedelta(days=1)).replace(
            hour=settings.BROKER_WORK_START_HOUR, minute=0, second=0, microsecond=0
        )
    )
    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE id = $1", lead_id)
        if not lead:
            raise HTTPException(status_code=404, detail="Lead not found")

        await conn.execute(
            "INSERT INTO callback_queue (lead_id, reason, scheduled_for) VALUES ($1, $2, $3)",
            lead_id,
            body.reason,
            scheduled_for,
        )
        await conn.execute(
            "UPDATE leads SET stage = 'HUMAN_HANDOFF', updated_at = NOW() WHERE id = $1",
            lead_id,
        )
    await publish_dashboard_event(
        "human_handoff",
        {"lead_id": str(lead_id), "in_working_hours": in_hours, "scheduled_for": scheduled_for.isoformat()},
    )
    return {
        "ok": True,
        "in_working_hours": in_hours,
        "scheduled_for": scheduled_for.isoformat(),
    }


@router.get("/dashboard/overview")
async def dashboard_overview(_user: str = Depends(verify_dashboard_token)):
    pool = get_pool()
    async with pool.acquire() as conn:
        stage_rows = await conn.fetch(
            "SELECT stage, COUNT(*)::int AS count FROM leads GROUP BY stage"
        )
        drop_rows = await conn.fetch(
            "SELECT drop_off_stage, COUNT(*)::int AS count FROM leads WHERE drop_off_stage IS NOT NULL GROUP BY drop_off_stage"
        )
        score_rows = await conn.fetch(
            "SELECT score_label, COUNT(*)::int AS count FROM leads GROUP BY score_label"
        )
        visits = await conn.fetch(
            """
            SELECT sv.*, l.name AS lead_name, l.phone AS lead_phone
            FROM site_visits sv
            JOIN leads l ON l.id = sv.lead_id
            WHERE sv.status IN ('confirmed', 'rescheduled')
            ORDER BY sv.slot_start ASC
            LIMIT 20
            """
        )
        callbacks = await conn.fetch(
            """
            SELECT cq.*, l.name AS lead_name, l.phone AS lead_phone
            FROM callback_queue cq
            JOIN leads l ON l.id = cq.lead_id
            WHERE cq.status = 'pending'
            ORDER BY cq.scheduled_for ASC
            LIMIT 20
            """
        )

    return {
        "stages": {r["stage"]: r["count"] for r in stage_rows},
        "drop_offs": {r["drop_off_stage"]: r["count"] for r in drop_rows},
        "scores": {r["score_label"]: r["count"] for r in score_rows},
        "upcoming_visits": [dict(v) for v in visits],
        "pending_callbacks": [dict(c) for c in callbacks],
    }


@router.get("/dashboard/leads")
async def list_leads(_user: str = Depends(verify_dashboard_token)):
    pool = get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT * FROM leads ORDER BY last_activity_at DESC LIMIT 100")
    return {"leads": [dict(r) for r in rows]}


@router.get("/dashboard/leads/{lead_id}")
async def get_lead_detail(lead_id: UUID, _user: str = Depends(verify_dashboard_token)):
    pool = get_pool()
    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE id = $1", lead_id)
        if not lead:
            raise HTTPException(status_code=404, detail="Lead not found")
        messages = await conn.fetch(
            "SELECT * FROM messages WHERE lead_id = $1 ORDER BY created_at ASC",
            lead_id,
        )
        calls = await conn.fetch(
            "SELECT * FROM call_logs WHERE lead_id = $1 ORDER BY created_at DESC",
            lead_id,
        )
        events = await conn.fetch(
            "SELECT * FROM buyer_page_events WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 50",
            lead_id,
        )
        visits = await conn.fetch(
            "SELECT * FROM site_visits WHERE lead_id = $1 ORDER BY created_at DESC",
            lead_id,
        )
    return {
        "lead": dict(lead),
        "messages": [dict(m) for m in messages],
        "calls": [dict(c) for c in calls],
        "events": [dict(e) for e in events],
        "visits": [dict(v) for v in visits],
    }


@router.post("/dashboard/leads/{lead_id}/takeover")
async def takeover_chat(lead_id: UUID, _user: str = Depends(verify_dashboard_token)):
    pool = get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "UPDATE leads SET ai_paused = TRUE, updated_at = NOW() WHERE id = $1 RETURNING *",
            lead_id,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Lead not found")
    await publish_dashboard_event("ai_toggled", {"lead_id": str(lead_id), "ai_paused": True})
    return {"ok": True, "ai_paused": True}


@router.post("/dashboard/leads/{lead_id}/resume")
async def resume_ai(lead_id: UUID, _user: str = Depends(verify_dashboard_token)):
    pool = get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "UPDATE leads SET ai_paused = FALSE, updated_at = NOW() WHERE id = $1 RETURNING *",
            lead_id,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Lead not found")
    await publish_dashboard_event("ai_toggled", {"lead_id": str(lead_id), "ai_paused": False})
    return {"ok": True, "ai_paused": False}


@router.post("/dashboard/leads/{lead_id}/chat")
async def send_broker_chat(
    lead_id: UUID, body: BrokerChatIn, _user: str = Depends(verify_dashboard_token)
):
    pool = get_pool()
    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE id = $1", lead_id)
        if not lead:
            raise HTTPException(status_code=404, detail="Lead not found")
        if lead["dnd"]:
            raise HTTPException(status_code=400, detail="Lead has opted out (DND)")

        await conn.execute(
            "UPDATE leads SET ai_paused = TRUE, updated_at = NOW() WHERE id = $1",
            lead_id,
        )

    sid = send_whatsapp_message(lead["phone"], body.body)
    msg = await log_message(
        lead_id=lead_id,
        channel="whatsapp",
        direction="outbound",
        sender="broker",
        body=body.body,
        external_sid=sid,
    )
    return {"ok": True, "message": msg}


@router.post("/dashboard/leads/{lead_id}/simulate-user")
async def simulate_user_message(
    lead_id: UUID, body: BrokerChatIn, _user: str = Depends(verify_dashboard_token)
):
    """Run the full autonomous AI pipeline on a simulated buyer message for live Command Center testing."""
    pool = get_pool()
    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE id = $1", lead_id)
        if not lead:
            raise HTTPException(status_code=404, detail="Lead not found")
        lead_dict = dict(lead)

    await log_message(lead_id, "whatsapp", "inbound", "user", body.body)

    if is_dnd_message(body.body):
        await mark_dnd(lead_id, reason="user_opt_out")
        reply = "Understood. Aapko ab koi call ya message nahi aayega. Dhanyavaad!"
        await log_message(lead_id, "whatsapp", "outbound", "system", reply)
        await log_ai_action("DND_GUARD_TRIGGERED", f"Opt-out detected for {lead_dict['phone']}", str(lead_id))
        return {"ok": True, "reply": reply, "dnd": True}

    if lead_dict["ai_paused"]:
        return {"ok": True, "reply": None, "ai_paused": True}

    extracted = await extract_qualification_from_text(body.body)
    if extracted and any(
        extracted.get(k) is not None
        for k in ("budget_lakhs", "preferred_bhk", "preferred_locality", "timeline", "purpose")
    ):
        is_partial = extracted.get("budget_lakhs") is None
        lead_dict = await apply_qualification(
            lead_id=lead_id,
            budget_lakhs=extracted.get("budget_lakhs"),
            preferred_bhk=extracted.get("preferred_bhk"),
            preferred_locality=extracted.get("preferred_locality"),
            timeline=extracted.get("timeline"),
            purpose=extracted.get("purpose"),
            partial=is_partial,
        )

    async with pool.acquire() as conn:
        proj = await conn.fetchrow("SELECT faq_text FROM projects ORDER BY created_at ASC LIMIT 1")
    faq = proj["faq_text"] if proj else ""
    reply_text = await generate_whatsapp_reply(lead_dict, body.body, faq)
    await log_message(lead_id, "whatsapp", "outbound", "ai", reply_text)
    await log_ai_action("AI_REPLY_SENT", f"Replied to {lead_dict['phone']} ({lead_dict['stage']})", str(lead_id))
    return {"ok": True, "reply": reply_text, "lead": lead_dict}


@router.get("/dashboard/projects")
async def list_projects(_user: str = Depends(verify_dashboard_token)):
    pool = get_pool()
    async with pool.acquire() as conn:
        projects = await conn.fetch("SELECT * FROM projects ORDER BY created_at DESC")
        units = await conn.fetch("SELECT * FROM units ORDER BY price_lakhs ASC")
    return {
        "projects": [dict(p) for p in projects],
        "units": [dict(u) for u in units],
    }


@router.post("/dashboard/projects")
async def create_project(body: ProjectIn, _user: str = Depends(verify_dashboard_token)):
    pool = get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO projects (
                name, locality, city, rera_id, possession_status,
                min_price_lakhs, max_price_lakhs, map_pin_url, highlights, faq_text
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
            RETURNING *
            """,
            body.name,
            body.locality,
            body.city,
            body.rera_id,
            body.possession_status,
            body.min_price_lakhs,
            body.max_price_lakhs,
            body.map_pin_url,
            json.dumps(body.highlights),
            body.faq_text,
        )
    return {"ok": True, "project": dict(row)}


@router.post("/dashboard/units")
async def create_unit(body: UnitIn, _user: str = Depends(verify_dashboard_token)):
    pool = get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO units (
                project_id, title, bhk, carpet_area_sqft, price_lakhs,
                property_type, listing_type, facing, furnishing, floor_plan_url, brochure_url
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            RETURNING *
            """,
            body.project_id,
            body.title,
            body.bhk,
            body.carpet_area_sqft,
            body.price_lakhs,
            body.property_type,
            body.listing_type,
            body.facing,
            body.furnishing,
            body.floor_plan_url or "https://placehold.co/800x600/png?text=Floor+Plan",
            body.brochure_url,
        )
    return {"ok": True, "unit": dict(row)}


@router.post("/dashboard/leads/{lead_id}/call")
async def trigger_lead_voice_call(lead_id: UUID, _user: str = Depends(verify_dashboard_token)):
    """1-click Outbound Gemini Speech-to-Speech AI Voice Call from Broker Dashboard."""
    pool = get_pool()
    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE id = $1", lead_id)
        if not lead:
            raise HTTPException(status_code=404, detail="Lead not found")
        if lead["dnd"]:
            raise HTTPException(status_code=400, detail="Lead is on Global DND")

        call_sid = trigger_outbound_voice_call(lead["phone"], lead["id"])
        if not call_sid:
            raise HTTPException(
                status_code=400,
                detail="Twilio Voice call could not be placed. Ensure a valid Twilio Voice Number is claimed in .env and destination number is verified on Trial.",
            )
        await conn.execute(
            "UPDATE leads SET stage = 'CALL_INITIATED', updated_at = NOW() WHERE id = $1",
            lead_id,
        )
        await conn.execute(
            "INSERT INTO call_logs (lead_id, twilio_call_sid, direction, status) VALUES ($1, $2, 'outbound', 'initiated')",
            lead_id,
            call_sid,
        )
    await publish_dashboard_event("voice_call_triggered", {"lead_id": str(lead_id), "call_sid": call_sid})
    return {"ok": True, "call_sid": call_sid}


@router.post("/dashboard/visits/{visit_id}/status")
async def update_visit_status(
    visit_id: UUID, body: VisitStatusIn, _user: str = Depends(verify_dashboard_token)
):
    if body.status not in ("completed", "no_show", "cancelled"):
        raise HTTPException(status_code=400, detail="Invalid visit status")
    pool = get_pool()
    async with pool.acquire() as conn:
        visit = await conn.fetchrow(
            "UPDATE site_visits SET status = $2, updated_at = NOW() WHERE id = $1 RETURNING *",
            visit_id,
            body.status,
        )
        if not visit:
            raise HTTPException(status_code=404, detail="Visit not found")
        if body.status == "completed":
            await conn.execute(
                "UPDATE leads SET stage = 'VISIT_COMPLETED', updated_at = NOW() WHERE id = $1",
                visit["lead_id"],
            )
        elif body.status == "no_show":
            await conn.execute(
                "UPDATE leads SET drop_off_stage = 'visit_no_show', updated_at = NOW() WHERE id = $1",
                visit["lead_id"],
            )
    await publish_dashboard_event("visit_updated", {"visit_id": str(visit_id), "status": body.status})
    return {"ok": True, "visit": dict(visit)}


@router.post("/dashboard/leads/{lead_id}/conversion")
async def update_lead_conversion(
    lead_id: UUID, body: ConversionIn, _user: str = Depends(verify_dashboard_token)
):
    if body.outcome not in ("CONVERTED", "NOT_CONVERTED"):
        raise HTTPException(status_code=400, detail="outcome must be CONVERTED or NOT_CONVERTED")
    pool = get_pool()
    async with pool.acquire() as conn:
        lead = await conn.fetchrow(
            """
            UPDATE leads
            SET stage = $2,
                drop_off_stage = CASE WHEN $2 = 'NOT_CONVERTED' THEN 'post_visit_not_converted' ELSE NULL END,
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
            """,
            lead_id,
            body.outcome,
        )
        if not lead:
            raise HTTPException(status_code=404, detail="Lead not found")
    await log_ai_action(
        f"LEAD_{body.outcome}",
        f"Post-site-visit status updated to {body.outcome} for {lead['name'] or lead['phone']}",
        str(lead_id),
    )
    await publish_dashboard_event(
        "broker_notification",
        {
            "title": f"Site Visit Outcome: {body.outcome}",
            "message": f"{lead['name'] or lead['phone']} marked as {body.outcome}",
            "lead_id": str(lead_id),
        },
    )
    return {"ok": True, "lead": dict(lead)}


@router.get("/dashboard/automations")
async def read_automations(_user: str = Depends(verify_dashboard_token)):
    return {
        "automations": await get_automations(),
        "actions": await get_ai_actions(25),
    }


@router.post("/dashboard/automations")
async def save_automations(body: dict, _user: str = Depends(verify_dashboard_token)):
    updated = await update_automations(body)
    return {"ok": True, "automations": updated}


@router.post("/dashboard/automations/run-now")
async def run_automations_now(_user: str = Depends(verify_dashboard_token)):
    await process_visit_reminders({})
    await log_ai_action("AUTOMATION_SWEEP", "Executed reminder, no-show & link-nudge sweep")
    return {"ok": True}


@router.get("/dashboard/calls")
async def list_call_logs(_user: str = Depends(verify_dashboard_token)):
    pool = get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT cl.*, l.name AS lead_name, l.phone AS lead_phone, l.stage AS lead_stage
            FROM call_logs cl
            JOIN leads l ON l.id = cl.lead_id
            ORDER BY cl.created_at DESC
            LIMIT 50
            """
        )
    return {"calls": [dict(r) for r in rows]}


@router.get("/dashboard/events")
async def sse_events():
    redis = get_redis()
    pubsub = redis.pubsub()
    await pubsub.subscribe("dashboard:events")

    async def event_generator():
        try:
            yield "event: connected\ndata: {\"ok\": true}\n\n"
            while True:
                msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=15.0)
                if msg and msg.get("data"):
                    yield f"data: {msg['data']}\n\n"
                else:
                    yield ": keepalive\n\n"
                await asyncio.sleep(0.1)
        finally:
            await pubsub.unsubscribe("dashboard:events")
            await pubsub.aclose()

    return StreamingResponse(event_generator(), media_type="text/event-stream")
