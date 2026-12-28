import json
from typing import Optional
import httpx
from openai import AsyncOpenAI
from app.config import settings


async def extract_qualification_from_text(user_message: str) -> Optional[dict]:
    """
    Use Gemini 2.5 Flash to extract structured real estate qualification fields
    from a WhatsApp message (budget_lakhs, preferred_bhk, preferred_locality, timeline, purpose).
    """
    if not settings.GEMINI_API_KEY:
        return None

    prompt = (
        "Extract real estate buyer qualification fields from this message if present. "
        "Return ONLY valid JSON with keys: budget_lakhs (number or null), preferred_bhk (integer or null), "
        "preferred_locality (string or null), timeline (string or null), purpose ('self_use'|'investment'|null). "
        "If a field is not mentioned, set it to null. Convert crore to lakhs (e.g., 1.2 Cr = 120).\n"
        f"Message: {user_message}"
    )
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_CHAT_MODEL}:generateContent?key={settings.GEMINI_API_KEY}"
    )
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.1,
            "maxOutputTokens": 250,
            "responseMimeType": "application/json",
            "thinkingConfig": {"thinkingBudget": 0},
        },
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code == 200:
                text = (
                    resp.json()
                    .get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                )
                if text:
                    return json.loads(text)
    except Exception:
        pass
    return None


async def generate_whatsapp_reply(
    lead: dict,
    user_message: str,
    project_faq: str,
) -> str:
    """
    Generate Hinglish/English WhatsApp reply using Gemini 2.5 Flash (preferred),
    OpenAI fallback, or smart deterministic fallback.
    """
    buyer_link = f"{settings.BUYER_PORTAL_BASE_URL.rstrip('/')}/p/{lead['buyer_token']}"
    system_prompt = (
        "You are Converse AI, a helpful male Indian real estate AI agent speaking natural Hinglish/English. "
        "Keep replies concise (2-4 lines). Use only the provided project facts. "
        "If the buyer hasn't shared their budget or BHK yet, politely ask for it. "
        "If they shared their requirement, confirm the match and share the Personalized Buyer Page link.\n"
        f"Lead Current Stage: {lead.get('stage')} | Budget: {lead.get('budget_lakhs')}L | BHK: {lead.get('preferred_bhk')}\n"
        f"Project Info: {project_faq}\n"
        f"Buyer Page Link (floor plans, EMI calculator, Site Visit / Google Meet booking): {buyer_link}"
    )

    if settings.GEMINI_API_KEY:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.GEMINI_CHAT_MODEL}:generateContent?key={settings.GEMINI_API_KEY}"
        )
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_message}]}],
            "generationConfig": {
                "temperature": 0.4,
                "maxOutputTokens": 600,
                "thinkingConfig": {"thinkingBudget": 0},
            },
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    text = (
                        data.get("candidates", [{}])[0]
                        .get("content", {})
                        .get("parts", [{}])[0]
                        .get("text", "")
                    )
                    if text:
                        return text.strip()
        except Exception:
            pass

    if settings.OPENAI_API_KEY:
        client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
        resp = await client.chat.completions.create(
            model=settings.OPENAI_CHAT_MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message},
            ],
            temperature=0.4,
            max_tokens=220,
        )
        return resp.choices[0].message.content or f"Details yahan dekhein: {buyer_link}"

    lower = user_message.lower()
    if "emi" in lower or "loan" in lower:
        return (
            f"80% home loan SBI, HDFC aur ICICI se approved hai. "
            f"Aap apne Personalized Buyer Page par live EMI calculate kar sakte hain: {buyer_link}"
        )
    if "rera" in lower or "possession" in lower or "metro" in lower:
        return f"{project_faq}\n\nFloor plans & visit booking ke liye dekhein: {buyer_link}"
    if "visit" in lower or "slot" in lower or "meet" in lower:
        return (
            f"Bilkul! Aap In-Person Site Visit ya Online Google Meet slot yahan se book kar sakte hain: {buyer_link}"
        )
    return (
        f"Namaste {lead.get('name') or ''}! Main Converse AI hoon. "
        f"Aapke matching floor plans, EMI calculator aur site visit booking yahan ready hai: {buyer_link}"
    )
