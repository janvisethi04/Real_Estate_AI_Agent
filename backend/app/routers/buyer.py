from datetime import date, datetime, timedelta
from typing import Optional
from uuid import UUID
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel

from app.config import settings
from app.db import get_pool, publish_dashboard_event
from app.services.ai_agent import extract_qualification_from_text, generate_whatsapp_reply
from app.services.automations import log_ai_action
from app.services.guardrails import IST, is_dnd_message
from app.services.leads import apply_qualification, log_message, mark_dnd, record_buyer_event
from app.services.visits import (
    book_visit,
    generate_ics,
    get_available_slots,
    reschedule_visit,
    submit_visit_feedback,
)

router = APIRouter(prefix="/api", tags=["buyer"])


class TrackEventIn(BaseModel):
    event_type: str
    unit_id: Optional[UUID] = None
    payload: dict = {}


class BookVisitIn(BaseModel):
    buyer_token: str
    visit_type: str  # in_person | google_meet
    slot_start: datetime
    project_id: Optional[UUID] = None


class RescheduleVisitIn(BaseModel):
    new_slot_start: datetime


class VisitFeedbackIn(BaseModel):
    rating: int
    outcome: str  # ready_to_book | alt_option | thinking


class PublicWhatsappIn(BaseModel):
    buyer_token: str
    message: str


@router.post("/public/whatsapp-chat")
async def public_whatsapp_chat(body: PublicWhatsappIn):
    """
    Powers the /user WhatsApp screen after Instagram Lead Form submit:
    asks preliminary questions + call availability, updates CRM live,
    schedules callback if user picks a call time, and shares /p/[token].
    """
    pool = get_pool()
    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE buyer_token = $1", body.buyer_token)
        if not lead:
            raise HTTPException(status_code=404, detail="Lead not found")
        lead_dict = dict(lead)

    await log_message(lead_dict["id"], "whatsapp", "inbound", "user", body.message)

    if is_dnd_message(body.message):
        await mark_dnd(lead_dict["id"], reason="whatsapp_opt_out")
        reply = "Understood. Aapko ab koi call ya message nahi aayega. Dhanyavaad!"
        await log_message(lead_dict["id"], "whatsapp", "outbound", "system", reply)
        return {"ok": True, "reply": reply, "dnd": True}

    lower = body.message.lower()
    call_slot_scheduled = None
    now_ist = datetime.now(IST)
    if "5" in lower or "evening" in lower or "shaam" in lower:
        call_slot_scheduled = now_ist.replace(hour=17, minute=0, second=0, microsecond=0)
    elif "tomorrow" in lower or "kal" in lower or "11" in lower:
        call_slot_scheduled = (now_ist + timedelta(days=1)).replace(hour=11, minute=0, second=0, microsecond=0)
    elif "call now" in lower or "abhi" in lower:
        call_slot_scheduled = now_ist

    if call_slot_scheduled is not None:
        async with pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO callback_queue (lead_id, reason, scheduled_for) VALUES ($1, $2, $3)",
                lead_dict["id"],
                f"User requested call availability: {body.message[:60]}",
                call_slot_scheduled,
            )
        await log_ai_action(
            "CALL_AVAILABILITY_SAVED",
            f"Scheduled AI Voice Call for {lead_dict['name'] or lead_dict['phone']} ({body.message[:40]})",
            str(lead_dict["id"]),
        )
        await publish_dashboard_event(
            "broker_notification",
            {
                "title": "Voice Call Availability Captured",
                "message": f"{lead_dict['name'] or lead_dict['phone']} requested: {body.message[:50]}",
                "lead_id": str(lead_dict["id"]),
            },
        )

    extracted = await extract_qualification_from_text(body.message)
    if extracted and any(
        extracted.get(k) is not None
        for k in ("budget_lakhs", "preferred_bhk", "preferred_locality", "timeline", "purpose")
    ):
        is_partial = extracted.get("budget_lakhs") is None
        lead_dict = await apply_qualification(
            lead_id=lead_dict["id"],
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

    prompt_msg = (
        f"{body.message}\n"
        "[Instruction: Keep it conversational in Hinglish. If call availability wasn't mentioned yet, ask 'Voice AI advisor aapko kab call kare — Abhi, Shaam 5-7 PM, ya Kal 11 AM?'. "
        "Also share their Personalized Buyer Page link if they shared budget/BHK.]"
    )
    reply_text = await generate_whatsapp_reply(lead_dict, prompt_msg, faq)
    await log_message(lead_dict["id"], "whatsapp", "outbound", "ai", reply_text)

    buyer_url = f"{settings.BUYER_PORTAL_BASE_URL.rstrip('/')}/p/{lead_dict['buyer_token']}"
    return {
        "ok": True,
        "reply": reply_text,
        "lead": {
            "id": str(lead_dict["id"]),
            "stage": lead_dict["stage"],
            "budget_lakhs": float(lead_dict["budget_lakhs"]) if lead_dict["budget_lakhs"] else None,
            "preferred_bhk": lead_dict["preferred_bhk"],
            "score_label": lead_dict["score_label"],
            "buyer_token": lead_dict["buyer_token"],
        },
        "buyer_url": buyer_url,
    }


@router.get("/buyer/{token}")
async def get_buyer_page(token: str):
    pool = get_pool()
    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE buyer_token = $1", token)
        if not lead:
            raise HTTPException(status_code=404, detail="Buyer page not found")

        projects = await conn.fetch("SELECT * FROM projects ORDER BY created_at ASC")
        project = projects[0] if projects else None
        units = await conn.fetch(
            """
            SELECT u.*, p.name AS project_name, p.locality AS project_locality,
                   p.possession_status, p.rera_id, p.map_pin_url
            FROM units u
            JOIN projects p ON p.id = u.project_id
            WHERE u.is_available = TRUE
            ORDER BY u.price_lakhs ASC
            """
        )
        visits = await conn.fetch(
            "SELECT * FROM site_visits WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 5",
            lead["id"],
        )

    return {
        "lead": {
            "id": str(lead["id"]),
            "name": lead["name"],
            "stage": lead["stage"],
            "budget_lakhs": float(lead["budget_lakhs"]) if lead["budget_lakhs"] else None,
            "preferred_bhk": lead["preferred_bhk"],
            "is_stretchable": lead["is_stretchable"],
            "score_label": lead["score_label"],
            "reschedule_count": lead["reschedule_count"],
        },
        "project": dict(project) if project else None,
        "projects": [dict(p) for p in projects],
        "units": [dict(u) for u in units],
        "visits": [dict(v) for v in visits],
    }


@router.post("/buyer/{token}/track")
async def track_buyer_event(token: str, body: TrackEventIn):
    try:
        updated = await record_buyer_event(token, body.event_type, body.unit_id, body.payload)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    return {
        "ok": True,
        "score_label": updated["score_label"],
        "score_points": updated["score_points"],
    }


@router.get("/visits/slots")
async def list_slots(target_date: date = Query(...)):
    slots = await get_available_slots(target_date)
    return {"date": target_date.isoformat(), "slots": slots}


@router.post("/visits/book")
async def create_visit(body: BookVisitIn):
    pool = get_pool()
    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT id FROM leads WHERE buyer_token = $1", body.buyer_token)
        if not lead:
            raise HTTPException(status_code=404, detail="Invalid buyer token")
    try:
        visit = await book_visit(lead["id"], body.visit_type, body.slot_start, body.project_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"ok": True, "visit": visit}


@router.post("/visits/{visit_id}/reschedule")
async def reschedule(visit_id: UUID, body: RescheduleVisitIn):
    try:
        visit = await reschedule_visit(visit_id, body.new_slot_start)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"ok": True, "visit": visit}


@router.post("/visits/{visit_id}/feedback")
async def post_visit_feedback(visit_id: UUID, body: VisitFeedbackIn):
    try:
        visit = await submit_visit_feedback(visit_id, body.rating, body.outcome)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"ok": True, "visit": visit}


@router.get("/visits/{visit_id}/ics")
async def download_ics(visit_id: UUID):
    pool = get_pool()
    async with pool.acquire() as conn:
        visit = await conn.fetchrow("SELECT * FROM site_visits WHERE id = $1", visit_id)
        if not visit:
            raise HTTPException(status_code=404, detail="Visit not found")
    ics_bytes = generate_ics(dict(visit))
    return Response(
        content=ics_bytes,
        media_type="text/calendar",
        headers={"Content-Disposition": f"attachment; filename=visit-{visit_id}.ics"},
    )
