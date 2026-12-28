import json
from datetime import datetime, timezone
from app.db import get_redis, publish_dashboard_event

DEFAULT_AUTOMATIONS = {
    "auto_call_new_leads": True,
    "auto_qualify_whatsapp": True,
    "auto_send_buyer_page": True,
    "visit_reminders_24h_2h": True,
    "voice_fallback_on_no_reply": True,
    "no_show_recovery": True,
    "soft_nurture_drip": True,
}


async def get_automations() -> dict:
    r = get_redis()
    raw = await r.get("ai:automations")
    if not raw:
        await r.set("ai:automations", json.dumps(DEFAULT_AUTOMATIONS))
        return dict(DEFAULT_AUTOMATIONS)
    data = json.loads(raw)
    return {**DEFAULT_AUTOMATIONS, **data}


async def update_automations(updates: dict) -> dict:
    curr = await get_automations()
    for k, v in updates.items():
        if k in DEFAULT_AUTOMATIONS and isinstance(v, bool):
            curr[k] = v
    r = get_redis()
    await r.set("ai:automations", json.dumps(curr))
    await publish_dashboard_event("automations_updated", curr)
    return curr


async def log_ai_action(action: str, detail: str, lead_id: str | None = None) -> dict:
    entry = {
        "action": action,
        "detail": detail,
        "lead_id": lead_id,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    try:
        r = get_redis()
        await r.lpush("ai:action_log", json.dumps(entry))
        await r.ltrim("ai:action_log", 0, 49)
        await publish_dashboard_event("ai_action", entry)
    except Exception:
        pass
    return entry


async def get_ai_actions(limit: int = 25) -> list[dict]:
    try:
        r = get_redis()
        items = await r.lrange("ai:action_log", 0, limit - 1)
        return [json.loads(i) for i in items]
    except Exception:
        return []
