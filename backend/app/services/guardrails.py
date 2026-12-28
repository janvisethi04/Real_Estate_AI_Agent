import re
from datetime import datetime, timezone, timedelta
from typing import Tuple

IST = timezone(timedelta(hours=5, minutes=30))

DND_KEYWORDS = (
    "stop",
    "unsubscribe",
    "dnd",
    "mat call",
    "call mat",
    "band karo",
    "wrong number",
    "galat number",
    "not interested stop",
    "delete my data",
)


def normalize_phone(phone: str) -> str:
    """Normalize Indian/international phone numbers for deduplication."""
    raw = phone.replace("whatsapp:", "").strip()
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 10:
        return f"+91{digits}"
    if len(digits) == 12 and digits.startswith("91"):
        return f"+{digits}"
    if raw.startswith("+"):
        return f"+{digits}"
    return f"+{digits}" if digits else raw


def is_dnd_message(text: str) -> bool:
    lowered = text.lower().strip()
    return any(kw in lowered for kw in DND_KEYWORDS)


def evaluate_budget_match(
    budget_lakhs: float, min_price_lakhs: float, max_price_lakhs: float
) -> Tuple[str, bool, str]:
    """
    3-Way Budget & Match Check:
    - in_budget: budget >= min_price_lakhs
    - stretchable: within 15% below min_price_lakhs
    - out_of_budget: more than 15% below min_price_lakhs
    """
    if budget_lakhs >= min_price_lakhs:
        return "in_budget", False, "Matches project pricing."
    stretch_floor = min_price_lakhs * 0.85
    if budget_lakhs >= stretch_floor:
        return (
            "stretchable",
            True,
            f"Borderline budget ({budget_lakhs}L vs {min_price_lakhs}L). Show smaller unit / flexible payment plan.",
        )
    return (
        "out_of_budget",
        False,
        f"Budget ({budget_lakhs}L) is below minimum project threshold ({min_price_lakhs}L).",
    )


def compute_score_label(points: int) -> str:
    if points >= 60:
        return "Hot"
    if points >= 30:
        return "Warm"
    return "Cold"


def is_within_working_hours(
    dt: datetime | None = None, start_hour: int = 10, end_hour: int = 19
) -> bool:
    now_ist = (dt or datetime.now(IST)).astimezone(IST)
    return start_hour <= now_ist.hour < end_hour
