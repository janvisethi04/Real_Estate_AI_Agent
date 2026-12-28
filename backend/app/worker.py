from datetime import datetime, timedelta
from arq import create_pool, cron
from arq.connections import RedisSettings

from app.config import settings
from app.db import close_db, get_pool, init_db
from app.services.automations import get_automations, log_ai_action
from app.services.guardrails import IST
from app.services.leads import log_message
from app.services.twilio_client import send_whatsapp_message, trigger_outbound_voice_call


async def startup(ctx):
    await init_db()


async def shutdown(ctx):
    await close_db()


async def enqueue_delayed_job(func_name: str, delay_seconds: int, *args) -> None:
    """Enqueue a delayed background job via ARQ/Redis."""
    try:
        redis = await create_pool(RedisSettings.from_dsn(settings.REDIS_URL))
        await redis.enqueue_job(func_name, *args, _defer_by=timedelta(seconds=delay_seconds))
        await redis.aclose()
    except Exception:
        pass


async def process_visit_reminders(ctx):
    """
    Runs every 15 mins via cron:
    - 24h WhatsApp reminder
    - 2h WhatsApp reminder
    - Voice Fallback if 2h reminder went unanswered
    - 2h Buyer Page link-unopened nudge
    - No-show recovery (1h after slot_start)
    """
    pool = get_pool()
    autos = await get_automations()
    now = datetime.now(IST)
    async with pool.acquire() as conn:
        # 1. 24h reminders
        rows_24h = [] if not autos.get("visit_reminders_24h_2h", True) else await conn.fetch(
            """
            SELECT sv.*, l.phone, l.name, l.dnd
            FROM site_visits sv
            JOIN leads l ON l.id = sv.lead_id
            WHERE sv.status IN ('confirmed', 'rescheduled')
              AND sv.reminder_24h_sent = FALSE
              AND sv.slot_start BETWEEN $1 AND $2
              AND l.dnd = FALSE
            """,
            now + timedelta(hours=2),
            now + timedelta(hours=24),
        )
        for r in rows_24h:
            msg = (
                f"Reminder: Kal aapka {r['visit_type'].replace('_', ' ')} scheduled hai "
                f"at {r['slot_start'].astimezone(IST).strftime('%I:%M %p')}. "
                f"Reply CONFIRM ya RESCHEDULE."
            )
            send_whatsapp_message(r["phone"], msg)
            await log_message(r["lead_id"], "whatsapp", "outbound", "ai", msg)
            await conn.execute("UPDATE site_visits SET reminder_24h_sent = TRUE WHERE id = $1", r["id"])

        # 2. 2h reminders
        rows_2h = await conn.fetch(
            """
            SELECT sv.*, l.phone, l.name, l.dnd
            FROM site_visits sv
            JOIN leads l ON l.id = sv.lead_id
            WHERE sv.status IN ('confirmed', 'rescheduled')
              AND sv.reminder_2h_sent = FALSE
              AND sv.slot_start BETWEEN $1 AND $2
              AND l.dnd = FALSE
            """,
            now,
            now + timedelta(hours=2),
        )
        for r in rows_2h:
            link = r["meet_link"] or r["map_pin_url"] or ""
            msg = (
                f"2-Hour Reminder: Aaj {r['slot_start'].astimezone(IST).strftime('%I:%M %p')} par "
                f"aapka {r['visit_type'].replace('_', ' ')} hai. {link}\nReply CONFIRM."
            )
            send_whatsapp_message(r["phone"], msg)
            await log_message(r["lead_id"], "whatsapp", "outbound", "ai", msg)
            await conn.execute("UPDATE site_visits SET reminder_2h_sent = TRUE WHERE id = $1", r["id"])

        # 3. Voice Fallback (if 2h reminder sent, 1h left, no inbound confirmation yet)
        voice_fallbacks = await conn.fetch(
            """
            SELECT sv.*, l.phone, l.dnd
            FROM site_visits sv
            JOIN leads l ON l.id = sv.lead_id
            WHERE sv.status IN ('confirmed', 'rescheduled')
              AND sv.reminder_2h_sent = TRUE
              AND sv.voice_fallback_triggered = FALSE
              AND sv.slot_start BETWEEN $1 AND $2
              AND l.dnd = FALSE
            """,
            now,
            now + timedelta(minutes=75),
        )
        for vf in voice_fallbacks:
            trigger_outbound_voice_call(vf["phone"], vf["lead_id"])
            await conn.execute(
                "UPDATE site_visits SET voice_fallback_triggered = TRUE WHERE id = $1", vf["id"]
            )

        # 4. 2h Link-Unopened Nudge
        unopened = await conn.fetch(
            """
            SELECT l.*
            FROM leads l
            WHERE l.stage = 'BUYER_PAGE_SENT'
              AND l.dnd = FALSE
              AND l.updated_at < $1
              AND NOT EXISTS (SELECT 1 FROM buyer_page_events e WHERE e.lead_id = l.id)
            LIMIT 20
            """,
            now - timedelta(hours=2),
        )
        for u in unopened:
            link = f"{settings.BUYER_PORTAL_BASE_URL.rstrip('/')}/p/{u['buyer_token']}"
            msg = f"Hi {u['name'] or ''}, aapke matching 3 BHK floor plans & EMI calculator yahan ready hain: {link}"
            send_whatsapp_message(u["phone"], msg)
            await log_message(u["id"], "whatsapp", "outbound", "ai", msg)
            await conn.execute("UPDATE leads SET stage = 'NUDGE_SENT', updated_at = NOW() WHERE id = $1", u["id"])

        # 5. No-show recovery (1h after slot_start)
        no_shows = [] if not autos.get("no_show_recovery", True) else await conn.fetch(
            """
            SELECT sv.*, l.phone, l.name, l.buyer_token, l.dnd
            FROM site_visits sv
            JOIN leads l ON l.id = sv.lead_id
            WHERE sv.status IN ('confirmed', 'rescheduled')
              AND sv.slot_start < $1
              AND l.dnd = FALSE
            """,
            now - timedelta(hours=1),
        )
        for ns in no_shows:
            await conn.execute(
                "UPDATE site_visits SET status = 'no_show', updated_at = NOW() WHERE id = $1",
                ns["id"],
            )
            await conn.execute(
                "UPDATE leads SET drop_off_stage = 'visit_no_show', updated_at = NOW() WHERE id = $1",
                ns["lead_id"],
            )
            link = f"{settings.BUYER_PORTAL_BASE_URL.rstrip('/')}/p/{ns['buyer_token']}"
            msg = f"Hi {ns['name'] or ''}, aaj aap visit par nahi aa paaye. Naya slot yahan book karein: {link}"
            send_whatsapp_message(ns["phone"], msg)
            await log_message(ns["lead_id"], "whatsapp", "outbound", "ai", msg)


async def retry_missed_call(ctx, lead_id: str):
    pool = get_pool()
    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE id = $1", lead_id)
        if lead and not lead["dnd"] and lead["stage"] == "CALL_MISSED_RETRY":
            trigger_outbound_voice_call(lead["phone"], lead["id"])


class WorkerSettings:
    functions = [process_visit_reminders, retry_missed_call]
    cron_jobs = [cron(process_visit_reminders, minute={0, 15, 30, 45})]
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = RedisSettings.from_dsn(settings.REDIS_URL)
