-- =========================================================
-- OWNER: Developer 1 · Jhon Matthew Bitangcor
-- demo.sql: OPTIONAL sample data for presentations and testing.
--
-- Run it after seed.sql if you want the app to have something to
-- show right away. Skip it for a clean, empty system.
--
-- Creates:
--   • screenings for the 6 "now showing" movies for the next 5 days
--     (dates are relative to the day you run it)
--   • F&B items, suppliers and one promo code (RADIANT10 = 10% off)
-- Re-run it whenever the demo screenings are in the past.
-- =========================================================

-- ---------- screenings for today + the next 4 days ----------
WITH plan (title, cinema, start_hhmm, price) AS (
    VALUES
        ('Neon Horizon',     'Cinema 1', '10:30', 350), ('Neon Horizon',     'Cinema 1', '13:45', 350),
        ('Neon Horizon',     'Cinema 1', '17:00', 350), ('Neon Horizon',     'Cinema 1', '20:15', 350),
        ('The Last Lantern', 'Cinema 2', '11:00', 350), ('The Last Lantern', 'Cinema 2', '14:10', 350),
        ('The Last Lantern', 'Cinema 2', '18:30', 350),
        ('Echoes of Mars',   'Cinema 3', '12:15', 350), ('Echoes of Mars',   'Cinema 3', '15:40', 350),
        ('Echoes of Mars',   'Cinema 3', '19:05', 350), ('Echoes of Mars',   'Cinema 3', '22:10', 350),
        ('Tidebreaker',      'Cinema 4', '11:00', 320), ('Tidebreaker',      'Cinema 4', '13:30', 320),
        ('Midnight Circuit', 'Cinema 4', '16:20', 380), ('Midnight Circuit', 'Cinema 4', '19:30', 380),
        ('Midnight Circuit', 'Cinema 4', '22:30', 380),
        ('Paper Kingdoms',   'Cinema 5', '10:00', 300), ('Paper Kingdoms',   'Cinema 5', '12:30', 300),
        ('Paper Kingdoms',   'Cinema 5', '15:00', 300)
),
days AS (
    SELECT ((now() AT TIME ZONE 'Asia/Manila')::date + d) AS day FROM generate_series(0, 4) AS d
),
new_screenings AS (
    INSERT INTO screenings (movie_id, auditorium_id, start_time, end_time, base_price)
    SELECT m.movie_id,
           a.auditorium_id,
           ((days.day + p.start_hhmm::time) AT TIME ZONE 'Asia/Manila'),
           ((days.day + p.start_hhmm::time) AT TIME ZONE 'Asia/Manila')
               + make_interval(mins => m.duration_min + 15),
           p.price
    FROM plan p
    JOIN movies m       ON m.title = p.title
    JOIN auditoriums a  ON a.name = p.cinema
    CROSS JOIN days
    WHERE NOT EXISTS (                      -- skip if this exact screening already exists
        SELECT 1 FROM screenings s
        WHERE s.auditorium_id = a.auditorium_id
          AND s.start_time = ((days.day + p.start_hhmm::time) AT TIME ZONE 'Asia/Manila')
    )
    RETURNING screening_id, auditorium_id
)
INSERT INTO screening_seats (screening_id, seat_id)
SELECT ns.screening_id, s.seat_id
FROM new_screenings ns
JOIN seats s ON s.auditorium_id = ns.auditorium_id;

-- ---------- F&B items ----------
INSERT INTO fb_items (name, category, price, unit_cost, stock_qty, reorder_level, icon) VALUES
    ('Classic Popcorn (L)', 'Popcorn', 180, 55, 42, 10, '🍿'),
    ('Cheese Popcorn (L)',  'Popcorn', 200, 62, 8,  10, '🍿'),
    ('Caramel Popcorn (M)', 'Popcorn', 170, 58, 25, 10, '🍿'),
    ('Iced Cola (L)',       'Drinks',  95,  22, 60, 15, '🥤'),
    ('Bottled Water',       'Drinks',  45,  12, 120, 20, '💧'),
    ('Iced Tea (L)',        'Drinks',  90,  20, 6,  10, '🧋'),
    ('Nachos & Cheese',     'Snacks',  160, 60, 18, 8,  '🧀'),
    ('Hotdog Sandwich',     'Snacks',  140, 52, 0,  8,  '🌭'),
    ('Duo Combo',           'Combos',  399, 120, 30, 5, '🎬')
ON CONFLICT (name) DO NOTHING;

-- ---------- suppliers ----------
INSERT INTO suppliers (name, contact, supplies) VALUES
    ('Golden Kernel Trading', '0917 555 0101', 'Popcorn kernels, cheese powder'),
    ('Metro Beverages Inc.',  '(02) 8555 0199', 'Soft drinks, water, iced tea'),
    ('Snack Hub PH',          '0918 555 0142', 'Nachos, chocolate, hotdogs')
ON CONFLICT (name) DO NOTHING;

-- ---------- one promo code, valid for 60 days ----------
INSERT INTO promotions (code, discount_pct, valid_from, valid_to) VALUES
    ('RADIANT10', 10, current_date, current_date + 60)
ON CONFLICT (code) DO NOTHING;
