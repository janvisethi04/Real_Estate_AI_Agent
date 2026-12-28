import asyncio
import audioop
import base64
import json
from xml.sax.saxutils import escape as xml_escape
from uuid import UUID
from fastapi import APIRouter, Depends, Form, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import PlainTextResponse, Response
import websockets

from app.config import settings
from app.db import get_pool, publish_dashboard_event
from app.services.ai_agent import extract_qualification_from_text, generate_whatsapp_reply
from app.services.auth import verify_twilio_signature
from app.services.guardrails import is_dnd_message
from app.services.leads import apply_qualification, log_message, mark_dnd, upsert_lead
from app.services.twilio_client import send_whatsapp_message, trigger_outbound_voice_call
from app.worker import enqueue_delayed_job

router = APIRouter(tags=["webhooks"])


@router.get("/webhooks/meta/leads")
async def meta_webhook_verify(
    hub_mode: str = Query(default="", alias="hub.mode"),
    hub_verify_token: str = Query(default="", alias="hub.verify_token"),
    hub_challenge: str = Query(default="", alias="hub.challenge"),
):
    if hub_mode == "subscribe" and hub_verify_token == settings.META_VERIFY_TOKEN:
        return PlainTextResponse(content=hub_challenge)
    raise HTTPException(status_code=403, detail="Meta verification failed")


@router.post("/webhooks/meta/leads")
async def meta_webhook_ingest(request: Request):
    """Ingests Instagram/Facebook Instant Form leads and triggers ~10s AI Voice Call."""
    payload = await request.json()
    ingested = []
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            val = change.get("value", {})
            phone = val.get("phone_number") or val.get("phone")
            name = val.get("full_name") or val.get("name")
            if not phone:
                continue
            lead, _ = await upsert_lead(phone=phone, name=name, source="instagram_ad")
            if not lead["dnd"]:
                call_sid = trigger_outbound_voice_call(lead["phone"], lead["id"])
                pool = get_pool()
                async with pool.acquire() as conn:
                    await conn.execute(
                        "UPDATE leads SET stage = 'CALL_INITIATED', updated_at = NOW() WHERE id = $1",
                        lead["id"],
                    )
                    await conn.execute(
                        "INSERT INTO call_logs (lead_id, twilio_call_sid, direction, status) VALUES ($1, $2, 'outbound', 'initiated')",
                        lead["id"],
                        call_sid,
                    )
            ingested.append(str(lead["id"]))
    return {"ok": True, "ingested": ingested}


@router.get("/webhooks/meta/whatsapp")
async def meta_whatsapp_verify(
    hub_mode: str = Query(default="", alias="hub.mode"),
    hub_verify_token: str = Query(default="", alias="hub.verify_token"),
    hub_challenge: str = Query(default="", alias="hub.challenge"),
):
    if hub_mode == "subscribe" and hub_verify_token == settings.META_VERIFY_TOKEN:
        return PlainTextResponse(content=hub_challenge)
    raise HTTPException(status_code=403, detail="Meta WhatsApp verification failed")


@router.post("/webhooks/meta/whatsapp")
async def meta_whatsapp_inbound(request: Request):
    """Official Meta WhatsApp Cloud API inbound webhook."""
    payload = await request.json()
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            contacts = {c.get("wa_id"): c.get("profile", {}).get("name") for c in value.get("contacts", [])}
            for msg in value.get("messages", []):
                if msg.get("type") != "text":
                    continue
                from_phone = msg.get("from", "")
                body_text = msg.get("text", {}).get("body", "")
                msg_id = msg.get("id", "")
                profile_name = contacts.get(from_phone)

                lead, _ = await upsert_lead(phone=from_phone, name=profile_name, source="whatsapp")
                await log_message(
                    lead_id=lead["id"],
                    channel="whatsapp",
                    direction="inbound",
                    sender="user",
                    body=body_text,
                    external_sid=msg_id,
                )

                if is_dnd_message(body_text):
                    await mark_dnd(lead["id"], reason="whatsapp_opt_out")
                    reply = "Understood. Aapko ab koi call ya message nahi aayega. Dhanyavaad!"
                    sid = send_whatsapp_message(lead["phone"], reply)
                    await log_message(lead["id"], "whatsapp", "outbound", "system", reply, external_sid=sid)
                    continue

                if lead["dnd"]:
                    continue

                if lead["ai_paused"]:
                    await publish_dashboard_event(
                        "broker_inbox_ping",
                        {"lead_id": str(lead["id"]), "body": body_text},
                    )
                    continue

                extracted = await extract_qualification_from_text(body_text)
                if extracted and any(
                    extracted.get(k) is not None
                    for k in ("budget_lakhs", "preferred_bhk", "preferred_locality", "timeline", "purpose")
                ):
                    is_partial = extracted.get("budget_lakhs") is None
                    lead = await apply_qualification(
                        lead_id=lead["id"],
                        budget_lakhs=extracted.get("budget_lakhs"),
                        preferred_bhk=extracted.get("preferred_bhk"),
                        preferred_locality=extracted.get("preferred_locality"),
                        timeline=extracted.get("timeline"),
                        purpose=extracted.get("purpose"),
                        partial=is_partial,
                    )

                pool = get_pool()
                async with pool.acquire() as conn:
                    proj = await conn.fetchrow("SELECT faq_text FROM projects ORDER BY created_at ASC LIMIT 1")
                faq = proj["faq_text"] if proj else ""
                reply_text = await generate_whatsapp_reply(lead, body_text, faq)
                sid = send_whatsapp_message(lead["phone"], reply_text)
                await log_message(
                    lead_id=lead["id"],
                    channel="whatsapp",
                    direction="outbound",
                    sender="ai",
                    body=reply_text,
                    external_sid=sid,
                )
    return {"ok": True}


def _twiml_message(text: str) -> Response:
    xml = f'<?xml version="1.0" encoding="UTF-8"?>\n<Response><Message>{xml_escape(text)}</Message></Response>'
    return Response(content=xml, media_type="text/xml")


def _twiml_empty() -> Response:
    return Response(content='<?xml version="1.0" encoding="UTF-8"?>\n<Response></Response>', media_type="text/xml")


@router.post("/webhooks/twilio/whatsapp", dependencies=[Depends(verify_twilio_signature)])
async def twilio_whatsapp_inbound(
    From: str = Form(...),
    Body: str = Form(...),
    MessageSid: str = Form(default=""),
    ProfileName: str = Form(default=""),
):
    lead, _ = await upsert_lead(phone=From, name=ProfileName or None, source="whatsapp")
    await log_message(
        lead_id=lead["id"],
        channel="whatsapp",
        direction="inbound",
        sender="user",
        body=Body,
        external_sid=MessageSid,
    )

    if is_dnd_message(Body):
        await mark_dnd(lead["id"], reason="whatsapp_opt_out")
        reply = "Understood. Aapko ab koi call ya message nahi aayega. Dhanyavaad!"
        await log_message(lead["id"], "whatsapp", "outbound", "system", reply)
        return _twiml_message(reply)

    if lead["dnd"]:
        return _twiml_empty()

    if lead["ai_paused"]:
        await publish_dashboard_event(
            "broker_inbox_ping",
            {"lead_id": str(lead["id"]), "body": Body},
        )
        return _twiml_empty()

    lower = Body.strip().lower()
    if lower in ("confirm", "confirmed", "haan", "yes"):
        reply_text = "Great! Aapki visit confirmed hai. Humara advisor aapko site par milega."
    elif lower == "reschedule":
        link = f"{settings.BUYER_PORTAL_BASE_URL.rstrip('/')}/p/{lead['buyer_token']}"
        reply_text = f"Koi baat nahi! Aap apna naya date/time slot yahan se choose kar sakte hain: {link}"
    else:
        extracted = await extract_qualification_from_text(Body)
        if extracted and any(
            extracted.get(k) is not None
            for k in ("budget_lakhs", "preferred_bhk", "preferred_locality", "timeline", "purpose")
        ):
            is_partial = extracted.get("budget_lakhs") is None
            lead = await apply_qualification(
                lead_id=lead["id"],
                budget_lakhs=extracted.get("budget_lakhs"),
                preferred_bhk=extracted.get("preferred_bhk"),
                preferred_locality=extracted.get("preferred_locality"),
                timeline=extracted.get("timeline"),
                purpose=extracted.get("purpose"),
                partial=is_partial,
            )

        pool = get_pool()
        async with pool.acquire() as conn:
            proj = await conn.fetchrow("SELECT faq_text FROM projects ORDER BY created_at ASC LIMIT 1")
        faq = proj["faq_text"] if proj else ""
        reply_text = await generate_whatsapp_reply(lead, Body, faq)

    await log_message(
        lead_id=lead["id"],
        channel="whatsapp",
        direction="outbound",
        sender="ai",
        body=reply_text,
        external_sid="twiml-reply",
    )
    return _twiml_message(reply_text)


@router.post("/webhooks/twilio/voice", dependencies=[Depends(verify_twilio_signature)])
async def twilio_voice_twiml(lead_id: UUID = Query(...)):
    ws_base = settings.PUBLIC_BASE_URL.replace("https://", "wss://").replace("http://", "ws://").rstrip("/")
    stream_url = f"{ws_base}/ws/twilio/media/{lead_id}"
    twiml = f"""<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Connect>
        <Stream url="{stream_url}" />
    </Connect>
</Response>"""
    return Response(content=twiml, media_type="application/xml")


@router.post("/webhooks/twilio/voice-status", dependencies=[Depends(verify_twilio_signature)])
async def twilio_voice_status(
    lead_id: UUID = Query(...),
    CallSid: str = Form(default=""),
    CallStatus: str = Form(default="completed"),
    CallDuration: int = Form(default=0),
):
    pool = get_pool()
    async with pool.acquire() as conn:
        lead = await conn.fetchrow("SELECT * FROM leads WHERE id = $1", lead_id)
        if not lead:
            return {"ok": False, "error": "Lead not found"}

        await conn.execute(
            "UPDATE call_logs SET status = $2, duration_sec = $3 WHERE twilio_call_sid = $1",
            CallSid,
            CallStatus,
            CallDuration,
        )

        if CallStatus in ("no-answer", "busy", "failed", "canceled"):
            retries = lead["call_retry_count"]
            if retries < 1:
                await conn.execute(
                    """
                    UPDATE leads
                    SET call_retry_count = call_retry_count + 1,
                        stage = 'CALL_MISSED_RETRY',
                        drop_off_stage = 'call_not_picked',
                        updated_at = NOW()
                    WHERE id = $1
                    """,
                    lead_id,
                )
                await enqueue_delayed_job("retry_missed_call", 900, str(lead_id))
            else:
                buyer_link = f"{settings.BUYER_PORTAL_BASE_URL.rstrip('/')}/p/{lead['buyer_token']}"
                msg = (
                    f"Namaste {lead['name'] or ''}, humne aapko call kiya tha par connect nahi ho paaya. "
                    f"Aap apni matched properties, floor plans & visit booking yahan dekh sakte hain: {buyer_link}"
                )
                sid = send_whatsapp_message(lead["phone"], msg)
                await log_message(lead_id, "whatsapp", "outbound", "ai", msg, external_sid=sid)
                await conn.execute(
                    """
                    UPDATE leads
                    SET stage = 'WHATSAPP_FALLBACK',
                        drop_off_stage = 'call_not_picked',
                        updated_at = NOW()
                    WHERE id = $1
                    """,
                    lead_id,
                )
        elif CallStatus == "completed" and CallDuration < 20 and lead["stage"] in ("NEW_LEAD", "CALL_INITIATED"):
            buyer_link = f"{settings.BUYER_PORTAL_BASE_URL.rstrip('/')}/p/{lead['buyer_token']}"
            msg = (
                "Aapki call beech mein disconnect ho gayi thi. Koi baat nahi — "
                f"aap yahan WhatsApp par reply kar dein ya apna Personalized Buyer Page dekhein: {buyer_link}"
            )
            sid = send_whatsapp_message(lead["phone"], msg)
            await log_message(lead_id, "whatsapp", "outbound", "ai", msg, external_sid=sid)
            await conn.execute(
                """
                UPDATE leads
                SET stage = 'PARTIAL_QUALIFIED',
                    drop_off_stage = 'mid_call_drop',
                    updated_at = NOW()
                WHERE id = $1
                """,
                lead_id,
            )
    await publish_dashboard_event("voice_status", {"lead_id": str(lead_id), "status": CallStatus})
    return {"ok": True, "status": CallStatus}


@router.websocket("/ws/twilio/media/{lead_id}")
async def twilio_media_stream(websocket: WebSocket, lead_id: UUID):
    """
    Bidirectional Speech-to-Speech bridge:
    Twilio Media Streams (8kHz g711_ulaw) <-> Gemini Live API (16kHz/24kHz PCM, Male Voice).
    """
    await websocket.accept()
    if not settings.GEMINI_API_KEY:
        await websocket.close(code=1008, reason="GEMINI_API_KEY not configured")
        return

    gemini_ws_url = (
        "wss://generativelanguage.googleapis.com/ws/"
        f"google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key={settings.GEMINI_API_KEY}"
    )

    stream_sid = None
    in_rate_state = None
    out_rate_state = None

    try:
        async with websockets.connect(gemini_ws_url) as gemini_ws:
            setup_msg = {
                "setup": {
                    "model": settings.GEMINI_LIVE_MODEL,
                    "generationConfig": {
                        "responseModalities": ["AUDIO"],
                        "speechConfig": {
                            "voiceConfig": {
                                "prebuiltVoiceConfig": {
                                    "voiceName": settings.GEMINI_VOICE_NAME
                                }
                            }
                        },
                    },
                    "systemInstruction": {
                        "parts": [
                            {
                                "text": (
                                    "You are Converse AI, a warm, professional male Indian real estate advisor speaking natural Hinglish/English. "
                                    "Greet the caller, then qualify their budget (in Lakhs), BHK preference, locality, timeline, purpose (self_use or investment), "
                                    "and loan_status in 4 short conversational questions. Once captured, call the save_qualification tool immediately."
                                )
                            }
                        ]
                    },
                    "tools": [
                        {
                            "functionDeclarations": [
                                {
                                    "name": "save_qualification",
                                    "description": "Save buyer qualification details and send WhatsApp Personalized Buyer Page link",
                                    "parameters": {
                                        "type": "OBJECT",
                                        "properties": {
                                            "budget_lakhs": {"type": "NUMBER"},
                                            "preferred_bhk": {"type": "INTEGER"},
                                            "preferred_locality": {"type": "STRING"},
                                            "timeline": {"type": "STRING"},
                                            "purpose": {"type": "STRING"},
                                            "loan_status": {"type": "STRING"},
                                            "summary": {"type": "STRING"},
                                        },
                                    },
                                }
                            ]
                        }
                    ],
                }
            }
            await gemini_ws.send(json.dumps(setup_msg))

            async def twilio_to_gemini():
                nonlocal stream_sid, in_rate_state
                while True:
                    raw = await websocket.receive_text()
                    data = json.loads(raw)
                    event = data.get("event")
                    if event == "start":
                        stream_sid = data["start"]["streamSid"]
                    elif event == "media":
                        ulaw_bytes = base64.b64decode(data["media"]["payload"])
                        pcm8k = audioop.ulaw2lin(ulaw_bytes, 2)
                        pcm16k, in_rate_state = audioop.ratecv(pcm8k, 2, 1, 8000, 16000, in_rate_state)
                        await gemini_ws.send(
                            json.dumps(
                                {
                                    "realtimeInput": {
                                        "mediaChunks": [
                                            {
                                                "mimeType": "audio/pcm;rate=16000",
                                                "data": base64.b64encode(pcm16k).decode("ascii"),
                                            }
                                        ]
                                    }
                                }
                            )
                        )
                    elif event == "stop":
                        break

            async def gemini_to_twilio():
                nonlocal out_rate_state
                async for raw in gemini_ws:
                    evt = json.loads(raw)
                    server_content = evt.get("serverContent", {})
                    model_turn = server_content.get("modelTurn", {})
                    for part in model_turn.get("parts", []):
                        inline = part.get("inlineData")
                        if inline and stream_sid:
                            pcm24k = base64.b64decode(inline["data"])
                            pcm8k, out_rate_state = audioop.ratecv(pcm24k, 2, 1, 24000, 8000, out_rate_state)
                            ulaw_out = audioop.lin2ulaw(pcm8k, 2)
                            await websocket.send_text(
                                json.dumps(
                                    {
                                        "event": "media",
                                        "streamSid": stream_sid,
                                        "media": {"payload": base64.b64encode(ulaw_out).decode("ascii")},
                                    }
                                )
                            )

                    tool_call = evt.get("toolCall", {})
                    for fc in tool_call.get("functionCalls", []):
                        if fc.get("name") == "save_qualification":
                            args = fc.get("args", {})
                            updated = await apply_qualification(
                                lead_id=lead_id,
                                budget_lakhs=args.get("budget_lakhs"),
                                preferred_bhk=args.get("preferred_bhk"),
                                preferred_locality=args.get("preferred_locality"),
                                timeline=args.get("timeline"),
                                purpose=args.get("purpose"),
                                loan_status=args.get("loan_status"),
                                summary=args.get("summary"),
                                partial=False,
                            )
                            if updated["stage"] != "OUT_OF_BUDGET" and not updated["dnd"]:
                                link = f"{settings.BUYER_PORTAL_BASE_URL.rstrip('/')}/p/{updated['buyer_token']}"
                                msg = (
                                    f"Namaste {updated.get('name') or ''}! Call ke baad aapka Personalized Buyer Page ready hai "
                                    f"(Floor plans, EMI & Visit booking): {link}"
                                )
                                sid = send_whatsapp_message(updated["phone"], msg)
                                await log_message(lead_id, "whatsapp", "outbound", "ai", msg, external_sid=sid)
                            await gemini_ws.send(
                                json.dumps(
                                    {
                                        "toolResponse": {
                                            "functionResponses": [
                                                {
                                                    "id": fc.get("id"),
                                                    "name": "save_qualification",
                                                    "response": {"ok": True, "stage": updated["stage"]},
                                                }
                                            ]
                                        }
                                    }
                                )
                            )

            await asyncio.gather(twilio_to_gemini(), gemini_to_twilio())
    except WebSocketDisconnect:
        pass
    except Exception:
        await websocket.close()


@router.websocket("/ws/browser/voice/{lead_id}")
async def browser_voice_stream(websocket: WebSocket, lead_id: UUID):
    """
    In-Browser Speech-to-Speech Voice Agent:
    Browser AudioContext (16kHz PCM) <-> Gemini Live API (Male Voice 'Charon', 24kHz PCM).
    """
    await websocket.accept()
    if not settings.GEMINI_API_KEY:
        await websocket.send_text(json.dumps({"type": "error", "message": "GEMINI_API_KEY not configured"}))
        await websocket.close()
        return

    gemini_ws_url = (
        "wss://generativelanguage.googleapis.com/ws/"
        f"google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key={settings.GEMINI_API_KEY}"
    )

    try:
        async with websockets.connect(gemini_ws_url) as gemini_ws:
            setup_msg = {
                "setup": {
                    "model": settings.GEMINI_LIVE_MODEL,
                    "generationConfig": {
                        "responseModalities": ["AUDIO"],
                        "speechConfig": {
                            "voiceConfig": {
                                "prebuiltVoiceConfig": {
                                    "voiceName": settings.GEMINI_VOICE_NAME
                                }
                            }
                        },
                    },
                    "systemInstruction": {
                        "parts": [
                            {
                                "text": (
                                    "You are Converse AI, a friendly, confident male Indian real estate advisor speaking natural Hinglish/English. "
                                    "Greet the buyer warmly, ask their budget (in Lakhs), BHK preference, preferred locality, and timeline in short natural turns. "
                                    "Once you know their budget and BHK, call save_qualification immediately."
                                )
                            }
                        ]
                    },
                    "tools": [
                        {
                            "functionDeclarations": [
                                {
                                    "name": "save_qualification",
                                    "description": "Save buyer qualification details to CRM",
                                    "parameters": {
                                        "type": "OBJECT",
                                        "properties": {
                                            "budget_lakhs": {"type": "NUMBER"},
                                            "preferred_bhk": {"type": "INTEGER"},
                                            "preferred_locality": {"type": "STRING"},
                                            "timeline": {"type": "STRING"},
                                            "purpose": {"type": "STRING"},
                                            "summary": {"type": "STRING"},
                                        },
                                    },
                                }
                            ]
                        }
                    ],
                }
            }
            await gemini_ws.send(json.dumps(setup_msg))
            await websocket.send_text(json.dumps({"type": "ready", "voice": settings.GEMINI_VOICE_NAME}))

            async def browser_to_gemini():
                while True:
                    raw = await websocket.receive_text()
                    msg = json.loads(raw)
                    if msg.get("type") == "audio" and msg.get("data"):
                        await gemini_ws.send(
                            json.dumps(
                                {
                                    "realtimeInput": {
                                        "mediaChunks": [
                                            {
                                                "mimeType": "audio/pcm;rate=16000",
                                                "data": msg["data"],
                                            }
                                        ]
                                    }
                                }
                            )
                        )

            async def gemini_to_browser():
                async for raw in gemini_ws:
                    evt = json.loads(raw)
                    model_turn = evt.get("serverContent", {}).get("modelTurn", {})
                    for part in model_turn.get("parts", []):
                        inline = part.get("inlineData")
                        if inline and inline.get("data"):
                            await websocket.send_text(
                                json.dumps({"type": "audio", "data": inline["data"]})
                            )

                    tool_call = evt.get("toolCall", {})
                    for fc in tool_call.get("functionCalls", []):
                        if fc.get("name") == "save_qualification":
                            args = fc.get("args", {})
                            updated = await apply_qualification(
                                lead_id=lead_id,
                                budget_lakhs=args.get("budget_lakhs"),
                                preferred_bhk=args.get("preferred_bhk"),
                                preferred_locality=args.get("preferred_locality"),
                                timeline=args.get("timeline"),
                                purpose=args.get("purpose"),
                                summary=args.get("summary"),
                                partial=False,
                            )
                            await websocket.send_text(
                                json.dumps(
                                    {
                                        "type": "qualified",
                                        "stage": updated["stage"],
                                        "budget_lakhs": float(updated["budget_lakhs"]) if updated["budget_lakhs"] else None,
                                        "preferred_bhk": updated["preferred_bhk"],
                                    }
                                )
                            )
                            await gemini_ws.send(
                                json.dumps(
                                    {
                                        "toolResponse": {
                                            "functionResponses": [
                                                {
                                                    "id": fc.get("id"),
                                                    "name": "save_qualification",
                                                    "response": {"ok": True, "stage": updated["stage"]},
                                                }
                                            ]
                                        }
                                    }
                                )
                            )

            await asyncio.gather(browser_to_gemini(), gemini_to_browser())
    except WebSocketDisconnect:
        pass
    except Exception:
        try:
            await websocket.close()
        except Exception:
            pass
