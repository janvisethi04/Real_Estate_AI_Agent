import json
from typing import Optional
from uuid import UUID
import asyncpg

from app.db import get_pool, publish_dashboard_event
from app.services.automations import log_ai_action
from app.services.guardrails import (
    compute_score_label,
    evaluate_budget_match,
    normalize_phone,
)


async def upsert_lead(
    phone: str,
    name: Optional[str] = None,
    source: str = "instagram_ad",
) -> tuple[dict, bool]:
    """
    Deduplicate by normalized phone.
    Returns (lead_dict, is_new).
    """
    norm_phone = normalize_phone(phone)
    pool = get_pool()
    async with pool.acquire() as conn:
        existing = await conn.fetchrow("SELECT * FROM leads WHERE phone = $1", norm_phone)
        if existing:
            if name and not existing["name"]:
                existing = await conn.fetchrow(
                    "UPDATE leads SET name = $2, last_activity_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *",
                    existing["id"],
                    name,
                )
            else:
                existing = await conn.fetchrow(
                    "UPDATE leads SET last_activity_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *",
                    existing["id"],
                )
            return dict(existing), False

        row = await conn.fetchrow(
            """
            INSERT INTO leads (phone, name, source, stage, score_label, score_points)
            VALUES ($1, $2, $3, 'NEW_LEAD', 'Warm', 20)
            RETURNING *
            """,
            norm_phone,
            name,
            source,
        )
        lead = dict(row)
        await publish_dashboard_event("lead_created", {"lead_id": str(lead["id"]), "phone": norm_phone})
        return lead, True


async def mark_dnd(lead_id: UUID, reason: str = "user_opt_out") -> dict:
    pool = get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            UPDATE leads
            SET dnd = TRUE,
                stage = 'DND_OPT_OUT',
                drop_off_stage = $2,
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
            """,
            lead_id,
            reason,
        )
    lead = dict(row)
    await publish_dashboard_event("lead_updated", {"lead_id": str(lead_id), "dnd": True})
    return lead


async def log_message(
    lead_id: UUID,
    channel: str,
    direction: str,
    sender: str,
    body: str,
    external_sid: Optional[str] = None,
    metadata: Optional[dict] = None,
) -> dict:
    pool = get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO messages (lead_id, channel, direction, sender, body, external_sid, metadata)
            VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
            RETURNING *
            """,
            lead_id,
            channel,
            direction,
            sender,
            body,
            external_sid,
            json.dumps(metadata or {}),
        )
        await conn.execute(
            "UPDATE leads SET last_activity_at = NOW(), updated_at = NOW() WHERE id = $1",
            lead_id,
        )
    msg = dict(row)
    await publish_dashboard_event(
        "new_message",
        {
            "lead_id": str(lead_id),
            "channel": channel,
            "direction": direction,
            "sender": sender,
            "body": body,
            "created_at": str(msg["created_at"]),
        },
    )
    return msg


async def apply_qualification(
    lead_id: UUID,
    budget_lakhs: Optional[float] = None,
    preferred_bhk: Optional[int] = None,
    preferred_locality: Optional[str] = None,
    timeline: Optional[str] = None,
    purpose: Optional[str] = None,
    loan_status: Optional[str] = None,
    summary: Optional[str] = None,
    partial: bool = False,
) -> dict:
    """
    Save voice/chat qualification and run 3-Way Budget & Match Check.
    """
    pool = get_pool()
    async with pool.acquire() as conn:
        project = await conn.fetchrow("SELECT * FROM projects ORDER BY created_at ASC LIMIT 1")
        lead = await conn.fetchrow("SELECT * FROM leads WHERE id = $1", lead_id)
        if not lead:
            raise ValueError("Lead not found")

        new_stage = "PARTIAL_QUALIFIED" if partial else "BUYER_PAGE_SENT"
        drop_off = "mid_call_drop" if partial else None
        is_stretch = lead["is_stretchable"]
        score_delta = 10 if partial else 25

        if budget_lakhs is not None and project:
            status, is_stretch, _ = evaluate_budget_match(
                float(budget_lakhs),
                float(project["min_price_lakhs"]),
                float(project["max_price_lakhs"]),
            )
            if status == "out_of_budget" and not partial:
                new_stage = "OUT_OF_BUDGET"
                drop_off = "budget_mismatch"
                score_delta = -10
            elif status == "stretchable":
                score_delta += 5

        new_points = max(0, min(100, lead["score_points"] + score_delta))
        new_label = compute_score_label(new_points)

        row = await conn.fetchrow(
            """
            UPDATE leads
            SET budget_lakhs = COALESCE($2, budget_lakhs),
                preferred_bhk = COALESCE($3, preferred_bhk),
                preferred_locality = COALESCE($4, preferred_locality),
                timeline = COALESCE($5, timeline),
                purpose = COALESCE($6, purpose),
                loan_status = COALESCE($7, loan_status),
                summary = COALESCE($8, summary),
                is_stretchable = $9,
                stage = $10,
                drop_off_stage = $11,
                score_points = $12,
                score_label = $13,
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
            """,
            lead_id,
            budget_lakhs,
            preferred_bhk,
            preferred_locality,
            timeline,
            purpose,
            loan_status,
            summary,
            is_stretch,
            new_stage,
            drop_off,
            new_points,
            new_label,
        )
    updated = dict(row)
    await log_ai_action(
        "QUALIFICATION_SAVED",
        f"Extracted ₹{budget_lakhs or '?'}L / {preferred_bhk or '?'} BHK → Stage: {new_stage} ({new_label})",
        str(lead_id),
    )
    await publish_dashboard_event(
        "lead_qualified",
        {"lead_id": str(lead_id), "stage": new_stage, "score_label": new_label},
    )
    return updated


async def record_buyer_event(
    token: str,
    event_type: str,
    unit_id: Optional[UUID] = None,
    payload: Optional[dict] = None,
) -> dict:
    pool = get_pool()
    score_weights = {
        "page_open": 5,
        "floorplan_click": 10,
        "emi_change": 10,
        "map_view": 8,
        "visit_cta": 15,
        "talk_broker": 15,
    }
    delta = score_weights.get(event_type, 5)

    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE buyer_token = $1", token)
        if not lead:
            raise ValueError("Invalid buyer token")

        await conn.execute(
            """
            INSERT INTO buyer_page_events (lead_id, event_type, unit_id, payload)
            VALUES ($1, $2, $3, $4::jsonb)
            """,
            lead["id"],
            event_type,
            unit_id,
            json.dumps(payload or {}),
        )
        new_points = min(100, lead["score_points"] + delta)
        new_label = compute_score_label(new_points)
        updated = await conn.fetchrow(
            """
            UPDATE leads
            SET score_points = $2,
                score_label = $3,
                last_activity_at = NOW(),
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
            """,
            lead["id"],
            new_points,
            new_label,
        )
    res = dict(updated)
    await publish_dashboard_event(
        "buyer_engagement",
        {
            "lead_id": str(res["id"]),
            "event_type": event_type,
            "score_label": new_label,
            "score_points": new_points,
        },
    )
    return res
