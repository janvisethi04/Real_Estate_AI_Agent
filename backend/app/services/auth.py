from datetime import datetime, timedelta, timezone
from typing import Optional
import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from twilio.request_validator import RequestValidator

from app.config import settings

bearer_scheme = HTTPBearer(auto_error=False)


def create_dashboard_token(username: str) -> str:
    payload = {
        "sub": username,
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
    }
    return jwt.encode(payload, settings.DASHBOARD_AUTH_SECRET, algorithm="HS256")


def verify_dashboard_token(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> str:
    if not creds:
        raise HTTPException(status_code=401, detail="Authentication required")
    try:
        payload = jwt.decode(
            creds.credentials,
            settings.DASHBOARD_AUTH_SECRET,
            algorithms=["HS256"],
        )
        return str(payload["sub"])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


async def verify_twilio_signature(request: Request) -> None:
    """Verify X-Twilio-Signature when TWILIO_VALIDATE_SIGNATURE=true."""
    if not settings.TWILIO_VALIDATE_SIGNATURE or not settings.TWILIO_AUTH_TOKEN:
        return
    signature = request.headers.get("X-Twilio-Signature", "")
    validator = RequestValidator(settings.TWILIO_AUTH_TOKEN)
    form = await request.form()
    url = str(request.url)
    if settings.PUBLIC_BASE_URL.startswith("https://"):
        url = settings.PUBLIC_BASE_URL.rstrip("/") + request.url.path
        if request.url.query:
            url += "?" + request.url.query
    if not validator.validate(url, dict(form), signature):
        raise HTTPException(status_code=403, detail="Invalid Twilio signature")
