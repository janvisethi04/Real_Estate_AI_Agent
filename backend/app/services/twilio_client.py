import logging
import re
from typing import Optional
from uuid import UUID
import httpx
from twilio.base.exceptions import TwilioRestException
from twilio.rest import Client
from app.config import settings

logger = logging.getLogger(__name__)


def _get_client() -> Optional[Client]:
    if settings.TWILIO_ACCOUNT_SID and settings.TWILIO_AUTH_TOKEN:
        return Client(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN)
    return None


def send_whatsapp_message(to_phone: str, body: str) -> Optional[str]:
    """
    Send WhatsApp message via Meta Cloud API (preferred when configured)
    or Twilio WhatsApp API fallback.
    """
    if settings.META_WHATSAPP_TOKEN and settings.META_PHONE_NUMBER_ID:
        digits = re.sub(r"\D", "", to_phone.replace("whatsapp:", ""))
        url = f"https://graph.facebook.com/v21.0/{settings.META_PHONE_NUMBER_ID}/messages"
        headers = {
            "Authorization": f"Bearer {settings.META_WHATSAPP_TOKEN}",
            "Content-Type": "application/json",
        }
        payload = {
            "messaging_product": "whatsapp",
            "to": digits,
            "type": "text",
            "text": {"body": body},
        }
        try:
            resp = httpx.post(url, headers=headers, json=payload, timeout=15.0)
            if resp.status_code in (200, 201):
                data = resp.json()
                return data.get("messages", [{}])[0].get("id", "meta-sent")
            logger.warning("Meta WhatsApp send failed (%s): %s", resp.status_code, resp.text)
            return None
        except Exception as exc:
            logger.warning("Meta WhatsApp error: %s", exc)
            return None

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
