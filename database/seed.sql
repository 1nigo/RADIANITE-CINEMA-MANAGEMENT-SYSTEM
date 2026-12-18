-- =========================================================
-- OWNER: Developer 1 · Jhon Matthew Bitangcor
-- seed.sql: the starting data the system needs to work.
--
-- How to run: Supabase → SQL Editor → paste → Run
-- (after schema.sql).
--
-- Creates:
--   • membership tiers (Bronze, Silver, Gold)
--   • 5 cinemas, each 8 rows × 12 seats (rows G–H Premium)
--   • 1 admin and 1 staff account (CHANGE THE PASSWORDS after first login)
--       admin@radianite.ph / Admin@12345
--       staff@radianite.ph / Staff@12345
--   • the 8 dummy movies from the UI
-- =========================================================

-- ---------- membership tiers (FR-35) ----------
INSERT INTO membership_tiers (name, discount_pct, min_points) VALUES
    ('Bronze', 0, 0),
    ('Silver', 5, 1000),
    ('Gold', 10, 2000);

-- ---------- auditoriums and their seats (FR-14) ----------
INSERT INTO auditoriums (name, total_rows, seats_per_row) VALUES
    ('Cinema 1', 8, 12),
    ('Cinema 2', 8, 12),
    ('Cinema 3', 8, 12),
    ('Cinema 4', 8, 12),
    ('Cinema 5', 8, 12);

INSERT INTO seats (auditorium_id, row_label, seat_number, seat_type)
SELECT a.auditorium_id,
       chr(64 + r),                                       -- 1 → A, 2 → B …
       n,
       CASE WHEN r > a.total_rows - 2 THEN 'premium' ELSE 'standard' END
FROM auditoriums a
CROSS JOIN LATERAL generate_series(1, a.total_rows) AS r
CROSS JOIN LATERAL generate_series(1, a.seats_per_row) AS n;

-- ---------- staff accounts (bcrypt hashes, cost 10) ----------
INSERT INTO users (full_name, email, password_hash, role) VALUES
    ('Radianite Admin', 'admin@radianite.ph', '$2b$10$8mqCwG51aY5qoT8NWz/UJOY57KF2xg4KfcQjlWcQtgecdFYfP4cKa', 'admin'),
    ('Counter Staff',   'staff@radianite.ph', '$2b$10$RHsQJdegftSK5X0fRTvZ1.l9/kPprmVDiCcFzlxa1LcTQFPquiWlG', 'staff');

-- ---------- dummy movies (no real artwork: the UI draws a coloured poster) ----------
INSERT INTO movies (title, synopsis, duration_min, genres, age_rating, score, release_date, status, source) VALUES
    ('Neon Horizon',
     'A courier racing across a city of light discovers that the signal she carries could switch off the sun-grid for good.',
     128, '{Sci-Fi,Action}', 'PG', 8.4, current_date - 14, 'now_showing', 'manual'),
    ('The Last Lantern',
     'In a village where every lantern holds a memory, a young keeper must decide which ones to let go before the winter festival.',
     112, '{Drama,Fantasy}', 'G', 7.9, current_date - 10, 'now_showing', 'manual'),
    ('Echoes of Mars',
     'Six months into a quiet research mission, the crew starts receiving messages from a base that was abandoned years ago.',
     134, '{Sci-Fi,Thriller}', 'R-13', 8.1, current_date - 7, 'now_showing', 'manual'),
    ('Paper Kingdoms',
     'Two siblings fold their way into a world made entirely of origami, where one wrong crease could tear everything apart.',
     96, '{Animation,Family}', 'G', 7.6, current_date - 21, 'now_showing', 'manual'),
    ('Midnight Circuit',
     'A retired street racer gets one last job: drive a stolen prototype across Metro Manila before sunrise.',
     121, '{Action,Crime}', 'R-16', 7.8, current_date - 3, 'now_showing', 'manual'),
    ('Tidebreaker',
     'A fisherman''s daughter sails into the storm season to find the island her father swore was real.',
     117, '{Adventure,Drama}', 'PG', 7.4, current_date - 30, 'now_showing', 'manual'),
    ('Starfall Academy',
     'At a school for young astronomers, the stars themselves start disappearing one by one.',
     105, '{Fantasy,Family}', 'G', NULL, current_date + 14, 'coming_soon', 'manual'),
    ('Quiet Orbit',
     'An astronaut alone on a space station learns to talk to Earth again through a child''s radio.',
     110, '{Drama,Sci-Fi}', 'PG', NULL, current_date + 35, 'coming_soon', 'manual');
