# Converse AI Real Estate Agent (v2)

End-to-end Real Estate AI automation platform with:
- **Live Speech-to-Speech Voice AI** (Twilio Media Streams + Gemini Live API, Male Voice `Charon`)
- **WhatsApp Automation & Q&A** (Twilio WhatsApp + Gemini 2.5 Flash)
- **Personalized Buyer Page** (`/p/[token]` — Floor plans, interactive EMI calculator, Google Map pin, click & intent tracking)
- **Custom Slot Booking + Google Meet** (PostgreSQL slot lock, `.ics` calendar invite, In-Person & Online Google Meet options, Max 2 Reschedules Cap)
- **Broker Live Dashboard** (`/dashboard` — JWT auth, Live funnel & drop-off stages, Inventory management, Live WhatsApp Takeover Inbox with SSE)
- **Production Guardrails** (Phone deduplication, Global DND opt-out, 3-way budget match, Working-hours callback queue, Worker cron reminders & no-show recovery)

## Quick Start

```bash
cp .env.example .env
# Fill in TWILIO_*, GEMINI_API_KEY, and domain URLs in .env
docker compose up -d --build
```

Run backend tests:
```bash
docker compose exec -T api python -m pytest -v
```
