ALTER TABLE units ADD COLUMN IF NOT EXISTS property_type TEXT NOT NULL DEFAULT 'Apartment';
ALTER TABLE units ADD COLUMN IF NOT EXISTS listing_type TEXT NOT NULL DEFAULT 'buy';
ALTER TABLE units ADD COLUMN IF NOT EXISTS facing TEXT NOT NULL DEFAULT 'Park Facing';
ALTER TABLE units ADD COLUMN IF NOT EXISTS furnishing TEXT NOT NULL DEFAULT 'Semi-Furnished';

-- Add 2 more realistic projects + units (idempotent)
INSERT INTO projects (id, name, locality, city, rera_id, possession_status, min_price_lakhs, max_price_lakhs, map_pin_url, latitude, longitude, highlights, faq_text)
SELECT
    '11111111-1111-1111-1111-111111111112',
    'Emerald Greens Villas',
    'Greater Noida West',
    'Noida',
    'UPRERAPRJ789012',
    'Under Construction (Dec 2027)',
    125.00,
    195.00,
    'https://maps.google.com/?q=28.5892,77.4342',
    28.5892,
    77.4342,
    '["Private Lawn & Terrace", "Gated Villa Community", "EV Charging Bay", "20:80 Payment Plan"]'::jsonb,
    'Emerald Greens Villas in Greater Noida West offers 3 & 4 BHK independent villas with private lawns, 20:80 payment plan, RERA UPRERAPRJ789012, possession Dec 2027.'
WHERE NOT EXISTS (SELECT 1 FROM projects WHERE id = '11111111-1111-1111-1111-111111111112');

INSERT INTO projects (id, name, locality, city, rera_id, possession_status, min_price_lakhs, max_price_lakhs, map_pin_url, latitude, longitude, highlights, faq_text)
SELECT
    '11111111-1111-1111-1111-111111111113',
    'Apex Business Hub',
    'Noida Expressway, Sector 142',
    'Noida',
    'UPRERAPRJ456789',
    'Ready to Move',
    45.00,
    95.00,
    'https://maps.google.com/?q=28.5021,77.4105',
    28.5021,
    77.4105,
    '["Direct Expressway Frontage", "9% Assured Rental Yield", "24x7 Power Backup", "Walking Distance to Metro"]'::jsonb,
    'Apex Business Hub on Noida Expressway Sector 142 offers Ready-to-Move retail shops and office spaces starting at 45 Lakhs with high rental yield.'
WHERE NOT EXISTS (SELECT 1 FROM projects WHERE id = '11111111-1111-1111-1111-111111111113');

INSERT INTO units (id, project_id, title, bhk, carpet_area_sqft, price_lakhs, property_type, listing_type, facing, furnishing, floor_plan_url, brochure_url)
SELECT '22222222-2222-2222-2222-222222222224', '11111111-1111-1111-1111-111111111111', '4 BHK Sky Penthouse', 4, 2250, 115.00, 'Penthouse', 'buy', 'East Corner', 'Semi-Furnished', 'https://placehold.co/800x600/png?text=4BHK+Penthouse+2250+sqft', 'https://example.com/skyline-4bhk.pdf'
WHERE NOT EXISTS (SELECT 1 FROM units WHERE id = '22222222-2222-2222-2222-222222222224');

INSERT INTO units (id, project_id, title, bhk, carpet_area_sqft, price_lakhs, property_type, listing_type, facing, furnishing, floor_plan_url, brochure_url)
SELECT '22222222-2222-2222-2222-222222222225', '11111111-1111-1111-1111-111111111112', '3 BHK Duplex Villa + Lawn', 3, 1950, 135.00, 'Villa', 'buy', 'North-East', 'Unfurnished', 'https://placehold.co/800x600/png?text=3BHK+Villa+1950+sqft', 'https://example.com/emerald-3bhk.pdf'
WHERE NOT EXISTS (SELECT 1 FROM units WHERE id = '22222222-2222-2222-2222-222222222225');

INSERT INTO units (id, project_id, title, bhk, carpet_area_sqft, price_lakhs, property_type, listing_type, facing, furnishing, floor_plan_url, brochure_url)
SELECT '22222222-2222-2222-2222-222222222226', '11111111-1111-1111-1111-111111111113', 'Commercial Retail Shop (Ground)', 1, 480, 58.00, 'Commercial', 'buy', 'Main Road', 'Bare Shell', 'https://placehold.co/800x600/png?text=Retail+Shop+480+sqft', 'https://example.com/apex-shop.pdf'
WHERE NOT EXISTS (SELECT 1 FROM units WHERE id = '22222222-2222-2222-2222-222222222226');
