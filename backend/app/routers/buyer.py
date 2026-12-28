from datetime import date, datetime
from typing import Optional
from uuid import UUID
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel

from app.db import get_pool
from app.services.leads import record_buyer_event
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
