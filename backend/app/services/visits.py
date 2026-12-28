from datetime import date, datetime, time, timedelta
from typing import Optional
from uuid import UUID
import asyncpg
from icalendar import Calendar, Event

from app.config import settings
from app.db import get_pool, publish_dashboard_event
from app.services.guardrails import IST, compute_score_label

MAX_RESCHEDULES = 2


async def get_available_slots(target_date: date, rep_name: str = "Rahul Sharma") -> list[dict]:
    """Compute free slots from broker_availability minus active site_visits."""
    pool = get_pool()
    dow = target_date.weekday()  # 0=Mon .. 6=Sun
    async with pool.acquire() as conn:
        avail = await conn.fetchrow(
            """
            SELECT * FROM broker_availability
            WHERE rep_name = $1 AND day_of_week = $2 AND is_active = TRUE
            LIMIT 1
            """,
            rep_name,
            dow,
        )
        if not avail:
            return []

        day_start = datetime.combine(target_date, time(0, 0), tzinfo=IST)
        day_end = day_start + timedelta(days=1)

        booked_rows = await conn.fetch(
            """
            SELECT slot_start FROM site_visits
            WHERE rep_name = $1
              AND slot_start >= $2
              AND slot_start < $3
              AND status IN ('confirmed', 'rescheduled')
            """,
            rep_name,
            day_start,
            day_end,
        )
        booked_starts = {r["slot_start"].astimezone(IST) for r in booked_rows}

    slots = []
    slot_mins = avail["slot_minutes"]
    cursor = datetime.combine(target_date, time(avail["start_hour"], 0), tzinfo=IST)
    end_dt = datetime.combine(target_date, time(avail["end_hour"], 0), tzinfo=IST)
    now_ist = datetime.now(IST)

    while cursor + timedelta(minutes=slot_mins) <= end_dt:
        is_past = cursor <= now_ist
        is_booked = cursor in booked_starts
        slots.append(
            {
                "slot_start": cursor.isoformat(),
                "slot_end": (cursor + timedelta(minutes=slot_mins)).isoformat(),
                "label": cursor.strftime("%I:%M %p"),
                "available": (not is_past) and (not is_booked),
            }
        )
        cursor += timedelta(minutes=slot_mins)
    return slots


async def book_visit(
    lead_id: UUID,
    visit_type: str,
    slot_start: datetime,
    project_id: Optional[UUID] = None,
) -> dict:
    if visit_type not in ("in_person", "google_meet"):
        raise ValueError("visit_type must be 'in_person' or 'google_meet'")

    pool = get_pool()
    slot_ist = slot_start.astimezone(IST) if slot_start.tzinfo else slot_start.replace(tzinfo=IST)
    slot_end = slot_ist + timedelta(minutes=60)

    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE id = $1", lead_id)
        if not lead:
            raise ValueError("Lead not found")
        if lead["dnd"]:
            raise ValueError("Lead has opted out (DND)")

        if project_id is None:
            proj = await conn.fetchrow("SELECT id, map_pin_url FROM projects ORDER BY created_at ASC LIMIT 1")
        else:
            proj = await conn.fetchrow("SELECT id, map_pin_url FROM projects WHERE id = $1", project_id)

        rep_name = lead["assigned_rep_name"] or "Rahul Sharma"
        rep_phone = lead["assigned_rep_phone"] or "+919876543210"

        avail = await conn.fetchrow(
            "SELECT meet_link FROM broker_availability WHERE rep_name = $1 LIMIT 1",
            rep_name,
        )
        meet_link = (
            (avail["meet_link"] if avail else settings.DEFAULT_MEET_LINK)
            if visit_type == "google_meet"
            else None
        )
        map_pin = proj["map_pin_url"] if (proj and visit_type == "in_person") else None

        try:
            row = await conn.fetchrow(
                """
                INSERT INTO site_visits (
                    lead_id, project_id, visit_type, slot_start, slot_end,
                    status, meet_link, map_pin_url, rep_name, rep_phone
                )
                VALUES ($1, $2, $3, $4, $5, 'confirmed', $6, $7, $8, $9)
                RETURNING *
                """,
                lead_id,
                proj["id"] if proj else None,
                visit_type,
                slot_ist,
                slot_end,
                meet_link,
                map_pin,
                rep_name,
                rep_phone,
            )
        except asyncpg.UniqueViolationError:
            raise ValueError("Selected slot is already booked. Please choose another slot.")

        new_points = min(100, lead["score_points"] + 25)
        await conn.execute(
            """
            UPDATE leads
            SET stage = 'VISIT_CONFIRMED',
                drop_off_stage = NULL,
                score_points = $2,
                score_label = $3,
                updated_at = NOW()
            WHERE id = $1
            """,
            lead_id,
            new_points,
            compute_score_label(new_points),
        )
    visit = dict(row)
    await publish_dashboard_event(
        "visit_booked",
        {"lead_id": str(lead_id), "visit_id": str(visit["id"]), "visit_type": visit_type},
    )
    return visit


async def reschedule_visit(visit_id: UUID, new_slot_start: datetime) -> dict:
    """Enforces MAX_RESCHEDULES = 2 cap. 3rd attempt shifts lead to SOFT_NURTURE."""
    pool = get_pool()
    new_ist = (
        new_slot_start.astimezone(IST)
        if new_slot_start.tzinfo
        else new_slot_start.replace(tzinfo=IST)
    )
    new_end = new_ist + timedelta(minutes=60)

    async with pool.acquire() as conn:
        visit = await conn.fetchrow("SELECT * FROM site_visits WHERE id = $1", visit_id)
        if not visit:
            raise ValueError("Visit not found")
        lead = await conn.fetchrow("SELECT * FROM leads WHERE id = $1", visit["lead_id"])

        if lead["reschedule_count"] >= MAX_RESCHEDULES:
            await conn.execute(
                "UPDATE site_visits SET status = 'cancelled', updated_at = NOW() WHERE id = $1",
                visit_id,
            )
            await conn.execute(
                """
                UPDATE leads
                SET stage = 'SOFT_NURTURE',
                    drop_off_stage = 'max_reschedules_reached',
                    updated_at = NOW()
                WHERE id = $1
                """,
                lead["id"],
            )
            await publish_dashboard_event(
                "lead_updated",
                {"lead_id": str(lead["id"]), "stage": "SOFT_NURTURE"},
            )
            raise ValueError(
                f"Maximum reschedule limit ({MAX_RESCHEDULES}) reached. Moved to Soft Nurture."
            )

        try:
            updated_visit = await conn.fetchrow(
                """
                UPDATE site_visits
                SET slot_start = $2,
                    slot_end = $3,
                    status = 'rescheduled',
                    reminder_24h_sent = FALSE,
                    reminder_2h_sent = FALSE,
                    voice_fallback_triggered = FALSE,
                    updated_at = NOW()
                WHERE id = $1
                RETURNING *
                """,
                visit_id,
                new_ist,
                new_end,
            )
        except asyncpg.UniqueViolationError:
            raise ValueError("New slot is already booked. Please pick another time.")

        await conn.execute(
            """
            UPDATE leads
            SET reschedule_count = reschedule_count + 1,
                stage = 'VISIT_CONFIRMED',
                updated_at = NOW()
            WHERE id = $1
            """,
            lead["id"],
        )
    res = dict(updated_visit)
    await publish_dashboard_event(
        "visit_rescheduled",
        {"lead_id": str(lead["id"]), "visit_id": str(visit_id)},
    )
    return res


async def submit_visit_feedback(
    visit_id: UUID, rating: int, outcome: str
) -> dict:
    """
    Step 15 Post-Visit Split:
    - ready_to_book -> stage = BOOKING_READY (KYC checklist)
    - alt_option -> stage = BUYER_PAGE_SENT (Alternate unit loop)
    - thinking -> stage = SOFT_NURTURE
    """
    if outcome not in ("ready_to_book", "alt_option", "thinking"):
        raise ValueError("outcome must be ready_to_book, alt_option, or thinking")

    stage_map = {
        "ready_to_book": "BOOKING_READY",
        "alt_option": "BUYER_PAGE_SENT",
        "thinking": "SOFT_NURTURE",
    }
    pool = get_pool()
    async with pool.acquire() as conn:
        visit = await conn.fetchrow(
            """
            UPDATE site_visits
            SET status = 'completed',
                feedback_rating = $2,
                feedback_outcome = $3,
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
            """,
            visit_id,
            rating,
            outcome,
        )
        if not visit:
            raise ValueError("Visit not found")

        await conn.execute(
            "UPDATE leads SET stage = $2, updated_at = NOW() WHERE id = $1",
            visit["lead_id"],
            stage_map[outcome],
        )
    res = dict(visit)
    await publish_dashboard_event(
        "visit_feedback",
        {"lead_id": str(res["lead_id"]), "outcome": outcome, "stage": stage_map[outcome]},
    )
    return res


def generate_ics(visit: dict, project_name: str = "Skyline Crest Residences") -> bytes:
    cal = Calendar()
    cal.add("prodid", "-//Converse AI Real Estate//EN")
    cal.add("version", "2.0")

    event = Event()
    mode = "Online Google Meet" if visit["visit_type"] == "google_meet" else "Site Visit"
    event.add("summary", f"{mode} - {project_name}")
    event.add("dtstart", visit["slot_start"])
    event.add("dtend", visit["slot_end"])
    location = visit.get("meet_link") or visit.get("map_pin_url") or project_name
    event.add("location", location)
    event.add(
        "description",
        f"Assigned Advisor: {visit['rep_name']} ({visit['rep_phone']})\nLink: {location}",
    )
    cal.add_component(event)
    return cal.to_ical()
