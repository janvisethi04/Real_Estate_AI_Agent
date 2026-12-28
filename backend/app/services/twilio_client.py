import logging
from typing import Optional
from uuid import UUID
from twilio.base.exceptions import TwilioRestException
from twilio.rest import Client
from app.config import settings

logger = logging.getLogger(__name__)


def _get_client() -> Optional[Client]:
    if settings.TWILIO_ACCOUNT_SID and settings.TWILIO_AUTH_TOKEN:
        return Client(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN)
    return None


def send_whatsapp_message(to_phone: str, body: str) -> Optional[str]:
    """Send WhatsApp message via Twilio. Returns SID, 'dry-run-wa', or None on Twilio error."""
    client = _get_client()
    if not client:
        return "dry-run-wa"

    to_wa = to_phone if to_phone.startswith("whatsapp:") else f"whatsapp:{to_phone}"
    try:
        msg = client.messages.create(
            from_=settings.TWILIO_WHATSAPP_NUMBER,
            to=to_wa,
            body=body,
        )
        return msg.sid
    except TwilioRestException as exc:
        logger.warning("Twilio WhatsApp send failed for %s: %s", to_phone, exc.msg)
        return None


def trigger_outbound_voice_call(to_phone: str, lead_id: UUID) -> Optional[str]:
    """Initiate Twilio Voice call that connects to our S2S Media Stream."""
    client = _get_client()
    if not client or not settings.TWILIO_VOICE_NUMBER:
        return "dry-run-call"

    base = settings.PUBLIC_BASE_URL.rstrip("/")
    try:
        call = client.calls.create(
            from_=settings.TWILIO_VOICE_NUMBER,
            to=to_phone,
            url=f"{base}/webhooks/twilio/voice?lead_id={lead_id}",
            status_callback=f"{base}/webhooks/twilio/voice-status?lead_id={lead_id}",
            status_callback_event=["initiated", "ringing", "answered", "completed"],
        )
        return call.sid
    except TwilioRestException as exc:
        logger.warning("Twilio Voice call failed for %s: %s", to_phone, exc.msg)
        return None
