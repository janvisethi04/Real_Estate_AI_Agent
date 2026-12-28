CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Projects
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    locality TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT 'Noida',
    rera_id TEXT,
    possession_status TEXT NOT NULL DEFAULT 'Ready to Move',
    min_price_lakhs NUMERIC(10, 2) NOT NULL,
    max_price_lakhs NUMERIC(10, 2) NOT NULL,
    map_pin_url TEXT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
    faq_text TEXT NOT NULL DEFAULT '',
    embedding vector(1536),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Units / Floor Plans
CREATE TABLE IF NOT EXISTS units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    bhk INTEGER NOT NULL,
    carpet_area_sqft INTEGER NOT NULL,
    price_lakhs NUMERIC(10, 2) NOT NULL,
    floor_plan_url TEXT,
    brochure_url TEXT,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Leads (Phone is unique for deduplication)
CREATE TABLE IF NOT EXISTS leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone TEXT NOT NULL UNIQUE,
    name TEXT,
    source TEXT NOT NULL DEFAULT 'instagram_ad',
    stage TEXT NOT NULL DEFAULT 'NEW_LEAD',
    drop_off_stage TEXT,
    score_label TEXT NOT NULL DEFAULT 'Warm', -- Hot | Warm | Cold
    score_points INTEGER NOT NULL DEFAULT 20,
    budget_lakhs NUMERIC(10, 2),
    preferred_bhk INTEGER,
    preferred_locality TEXT,
    timeline TEXT,
    purpose TEXT, -- self_use | investment
    loan_status TEXT,
    is_stretchable BOOLEAN NOT NULL DEFAULT FALSE,
    dnd BOOLEAN NOT NULL DEFAULT FALSE,
    ai_paused BOOLEAN NOT NULL DEFAULT FALSE,
    reschedule_count INTEGER NOT NULL DEFAULT 0,
    call_retry_count INTEGER NOT NULL DEFAULT 0,
    buyer_token TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(12), 'hex'),
    summary TEXT,
    assigned_rep_name TEXT DEFAULT 'Rahul Sharma',
    assigned_rep_phone TEXT DEFAULT '+919876543210',
    last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_stage ON leads(stage);
CREATE INDEX IF NOT EXISTS idx_leads_score ON leads(score_label);
CREATE INDEX IF NOT EXISTS idx_leads_token ON leads(buyer_token);

-- 4. Messages (WhatsApp + Broker Live Chat + System)
CREATE TABLE IF NOT EXISTS messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    channel TEXT NOT NULL DEFAULT 'whatsapp', -- whatsapp | dashboard | system
    direction TEXT NOT NULL, -- inbound | outbound
    sender TEXT NOT NULL, -- user | ai | broker | system
    body TEXT NOT NULL,
    external_sid TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_lead_created ON messages(lead_id, created_at);

-- 5. Call Logs (Twilio Voice S2S)
CREATE TABLE IF NOT EXISTS call_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    twilio_call_sid TEXT UNIQUE,
    direction TEXT NOT NULL DEFAULT 'outbound',
    status TEXT NOT NULL DEFAULT 'initiated', -- initiated | in-progress | completed | no-answer | busy | failed
    duration_sec INTEGER DEFAULT 0,
    dropped_mid_call BOOLEAN NOT NULL DEFAULT FALSE,
    transcript TEXT,
    extracted_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Personalized Buyer Page Click & Engagement Events
CREATE TABLE IF NOT EXISTS buyer_page_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL, -- page_open | floorplan_click | emi_change | map_view | visit_cta | talk_broker
    unit_id UUID REFERENCES units(id) ON DELETE SET NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_buyer_events_lead ON buyer_page_events(lead_id, created_at);

-- 7. Broker Availability (Custom Slot Booking without Google Calendar)
CREATE TABLE IF NOT EXISTS broker_availability (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rep_name TEXT NOT NULL DEFAULT 'Rahul Sharma',
    rep_phone TEXT NOT NULL DEFAULT '+919876543210',
    day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6), -- 0=Mon .. 6=Sun
    start_hour INTEGER NOT NULL DEFAULT 10,
    end_hour INTEGER NOT NULL DEFAULT 19,
    slot_minutes INTEGER NOT NULL DEFAULT 60,
    meet_link TEXT NOT NULL DEFAULT 'https://meet.google.com/new',
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 8. Site Visits & Online Meet Consultations
CREATE TABLE IF NOT EXISTS site_visits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
    visit_type TEXT NOT NULL DEFAULT 'in_person', -- in_person | google_meet
    slot_start TIMESTAMPTZ NOT NULL,
    slot_end TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed', -- confirmed | rescheduled | completed | no_show | cancelled
    meet_link TEXT,
    map_pin_url TEXT,
    rep_name TEXT NOT NULL DEFAULT 'Rahul Sharma',
    rep_phone TEXT NOT NULL DEFAULT '+919876543210',
    reminder_24h_sent BOOLEAN NOT NULL DEFAULT FALSE,
    reminder_2h_sent BOOLEAN NOT NULL DEFAULT FALSE,
    voice_fallback_triggered BOOLEAN NOT NULL DEFAULT FALSE,
    feedback_rating INTEGER,
    feedback_outcome TEXT, -- ready_to_book | alt_option | thinking
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent double-booking the same active slot for the same rep
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_visit_slot
    ON site_visits(rep_name, slot_start)
    WHERE status IN ('confirmed', 'rescheduled');

-- 9. Callback Queue (When broker is busy or off-hours)
CREATE TABLE IF NOT EXISTS callback_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    scheduled_for TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- pending | completed | cancelled
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed Sample Project & Units (Idempotent)
INSERT INTO projects (id, name, locality, city, rera_id, possession_status, min_price_lakhs, max_price_lakhs, map_pin_url, latitude, longitude, highlights, faq_text)
SELECT
    '11111111-1111-1111-1111-111111111111',
    'Skyline Crest Residences',
    'Sector 150, Noida',
    'Noida',
    'UPRERAPRJ123456',
    'Ready to Move',
    75.00,
    115.00,
    'https://maps.google.com/?q=28.4422,77.4932',
    28.4422,
    77.4932,
    '["5 min from Aqua Line Metro", "Clubhouse & Swimming Pool", "24x7 3-Tier Security", "OC Received - Ready to Move"]'::jsonb,
    'Skyline Crest Residences in Sector 150 Noida is RERA approved (UPRERAPRJ123456) and Ready to Move with OC received. Metro station is 5 mins away, DPS School is 8 mins away. 80% home loan approved by SBI, HDFC, ICICI.'
WHERE NOT EXISTS (SELECT 1 FROM projects WHERE id = '11111111-1111-1111-1111-111111111111');

INSERT INTO units (id, project_id, title, bhk, carpet_area_sqft, price_lakhs, floor_plan_url, brochure_url)
SELECT '22222222-2222-2222-2222-222222222221', '11111111-1111-1111-1111-111111111111', '2 BHK Smart Luxury', 2, 980, 68.00, 'https://placehold.co/800x600/png?text=2BHK+980+sqft+Floor+Plan', 'https://example.com/skyline-2bhk.pdf'
WHERE NOT EXISTS (SELECT 1 FROM units WHERE id = '22222222-2222-2222-2222-222222222221');

INSERT INTO units (id, project_id, title, bhk, carpet_area_sqft, price_lakhs, floor_plan_url, brochure_url)
SELECT '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '3 BHK Classic Park Facing', 3, 1350, 78.00, 'https://placehold.co/800x600/png?text=3BHK+1350+sqft+Floor+Plan', 'https://example.com/skyline-3bhk-classic.pdf'
WHERE NOT EXISTS (SELECT 1 FROM units WHERE id = '22222222-2222-2222-2222-222222222222');

INSERT INTO units (id, project_id, title, bhk, carpet_area_sqft, price_lakhs, floor_plan_url, brochure_url)
SELECT '22222222-2222-2222-2222-222222222223', '11111111-1111-1111-1111-111111111111', '3 BHK Grand Corner + Study', 3, 1680, 98.00, 'https://placehold.co/800x600/png?text=3BHK+1680+sqft+Floor+Plan', 'https://example.com/skyline-3bhk-grand.pdf'
WHERE NOT EXISTS (SELECT 1 FROM units WHERE id = '22222222-2222-2222-2222-222222222223');

-- Seed Broker Availability (Mon-Sun 10:00 - 19:00)
INSERT INTO broker_availability (rep_name, rep_phone, day_of_week, start_hour, end_hour, slot_minutes, meet_link)
SELECT 'Rahul Sharma', '+919876543210', d, 10, 19, 60, 'https://meet.google.com/new'
FROM generate_series(0, 6) AS d
WHERE NOT EXISTS (SELECT 1 FROM broker_availability);
