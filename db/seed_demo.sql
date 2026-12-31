-- Rich Realistic Real Estate Dummy Data (Idempotent)
INSERT INTO leads (id, phone, name, source, stage, drop_off_stage, score_label, score_points, budget_lakhs, preferred_bhk, preferred_locality, timeline, purpose, loan_status, is_stretchable, dnd, ai_paused, reschedule_count, buyer_token, summary)
VALUES
  ('aaaa1111-1111-1111-1111-111111111101', '+919876543211', 'Rahul Verma', 'instagram_ad', 'VISIT_CONFIRMED', NULL, 'Hot', 85, 85.00, 3, 'Sector 150, Noida', 'Immediate (1 Month)', 'self_use', 'Pre-approved HDFC', FALSE, FALSE, FALSE, 0, 'demo_rahul_85l', 'Looking for 3 BHK Park Facing Ready-to-Move in Sector 150 Noida. Budget 85L, HDFC loan pre-approved.'),
  ('aaaa1111-1111-1111-1111-111111111102', '+919876543212', 'Priya Mehta', 'instagram_ad', 'BUYER_PAGE_SENT', NULL, 'Hot', 72, 130.00, 3, 'Greater Noida West', '2-3 Months', 'self_use', '80% Loan Needed', FALSE, FALSE, FALSE, 1, 'demo_priya_130l', 'Interested in 3 BHK Duplex Villa with private lawn. Clicked floor plan 3 times and checked EMI.'),
  ('aaaa1111-1111-1111-1111-111111111103', '+919876543213', 'Aman Gupta', 'whatsapp', 'PARTIAL_QUALIFIED', 'mid_call_drop', 'Warm', 45, 68.00, 2, 'Noida Expressway', '3-6 Months', 'investment', 'Checking Eligibility', TRUE, FALSE, FALSE, 0, 'demo_aman_68l', 'Stretchable budget 68L. Showed 2 BHK Smart Luxury + flexible payment plan.'),
  ('aaaa1111-1111-1111-1111-111111111104', '+919876543214', 'Vikram Singh', 'instagram_ad', 'HUMAN_HANDOFF', NULL, 'Hot', 78, 115.00, 4, 'Sector 150, Noida', 'Immediate', 'self_use', 'Self-Funded', FALSE, FALSE, TRUE, 0, 'demo_vikram_115l', 'Requested corporate bulk discount on 4 BHK Sky Penthouse. Handed off to senior broker.'),
  ('aaaa1111-1111-1111-1111-111111111105', '+919876543215', 'Neha Kapoor', 'instagram_ad', 'OUT_OF_BUDGET', 'budget_mismatch', 'Cold', 15, 32.00, 2, 'Noida', '6+ Months', 'self_use', 'Loan Required', FALSE, FALSE, FALSE, 0, 'demo_neha_32l', 'Budget 32L below minimum 45L threshold. Politely disqualified.')
ON CONFLICT (phone) DO NOTHING;

-- Sample Conversation Messages for Rahul Verma
INSERT INTO messages (lead_id, channel, direction, sender, body, external_sid)
SELECT 'aaaa1111-1111-1111-1111-111111111101', 'whatsapp', 'inbound', 'user', 'Mujhe Sector 150 Noida mein 3 BHK ready-to-move flat chahiye, budget 85 lakh hai.', 'demo-msg-1'
WHERE NOT EXISTS (SELECT 1 FROM messages WHERE external_sid = 'demo-msg-1');

INSERT INTO messages (lead_id, channel, direction, sender, body, external_sid)
SELECT 'aaaa1111-1111-1111-1111-111111111101', 'whatsapp', 'outbound', 'ai', 'Namaste Rahul! Skyline Crest Residences (Sector 150, Ready-to-Move, RERA approved) aapke ₹85L budget mein bilkul fit hai. Maine aapka 3 BHK Classic Park Facing slot lock kiya hai aur Personalized Buyer Page bhej diya hai.', 'demo-msg-2'
WHERE NOT EXISTS (SELECT 1 FROM messages WHERE external_sid = 'demo-msg-2');

-- Sample Call Logs
INSERT INTO call_logs (lead_id, twilio_call_sid, direction, status, duration_sec, transcript)
SELECT 'aaaa1111-1111-1111-1111-111111111101', 'CA_DEMO_RAHUL_001', 'outbound', 'completed', 142, 'Qualified: 3 BHK, Sector 150 Noida, ₹85L, HDFC Pre-approved.'
WHERE NOT EXISTS (SELECT 1 FROM call_logs WHERE twilio_call_sid = 'CA_DEMO_RAHUL_001');

INSERT INTO call_logs (lead_id, twilio_call_sid, direction, status, duration_sec, transcript)
SELECT 'aaaa1111-1111-1111-1111-111111111102', 'CA_DEMO_PRIYA_002', 'outbound', 'completed', 98, 'Qualified: 3 BHK Villa, Greater Noida West, ₹1.3 Cr.'
WHERE NOT EXISTS (SELECT 1 FROM call_logs WHERE twilio_call_sid = 'CA_DEMO_PRIYA_002');

-- Sample Upcoming Site Visits
INSERT INTO site_visits (lead_id, project_id, visit_type, slot_start, slot_end, status, map_pin_url, rep_name, rep_phone)
SELECT 'aaaa1111-1111-1111-1111-111111111101', '11111111-1111-1111-1111-111111111111', 'in_person',
       NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day 1 hour', 'confirmed',
       'https://maps.google.com/?q=28.4422,77.4932', 'Rahul Sharma', '+919876543210'
WHERE NOT EXISTS (SELECT 1 FROM site_visits WHERE lead_id = 'aaaa1111-1111-1111-1111-111111111101');

INSERT INTO site_visits (lead_id, project_id, visit_type, slot_start, slot_end, status, meet_link, rep_name, rep_phone)
SELECT 'aaaa1111-1111-1111-1111-111111111102', '11111111-1111-1111-1111-111111111112', 'google_meet',
       NOW() + INTERVAL '2 days', NOW() + INTERVAL '2 days 1 hour', 'confirmed',
       'https://meet.google.com/new', 'Rahul Sharma', '+919876543210'
WHERE NOT EXISTS (SELECT 1 FROM site_visits WHERE lead_id = 'aaaa1111-1111-1111-1111-111111111102');

-- Sample Pending Callback
INSERT INTO callback_queue (lead_id, reason, scheduled_for, status)
SELECT 'aaaa1111-1111-1111-1111-111111111104', '4 BHK Sky Penthouse Corporate Discount Negotiation', NOW() + INTERVAL '15 minutes', 'pending'
WHERE NOT EXISTS (SELECT 1 FROM callback_queue WHERE lead_id = 'aaaa1111-1111-1111-1111-111111111104');
