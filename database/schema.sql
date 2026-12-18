-- =========================================================
-- OWNER: Developer 1 · Jhon Matthew Bitangcor
-- schema.sql: creates the 18 tables from the SRS ERD (Figure 5)
--
-- How to run: Supabase → SQL Editor → paste this file → Run.
-- Run it once on an empty database, then run seed.sql.
-- Running it again DROPS every table and all data.
-- =========================================================

DROP TABLE IF EXISTS deliveries, suppliers, fb_order_items, fb_orders, fb_items,
    feedback, tickets, payments, screening_seats, bookings, screenings, seats,
    auditoriums, movies, promotions, customers, membership_tiers, users CASCADE;

-- ---------- 1. users: everyone who can log in ----------
CREATE TABLE users (
    user_id        SERIAL PRIMARY KEY,
    full_name      VARCHAR(100) NOT NULL,
    email          VARCHAR(150) NOT NULL UNIQUE,
    password_hash  VARCHAR(100) NOT NULL,                 -- bcrypt hash only (NFR-05)
    role           VARCHAR(10)  NOT NULL CHECK (role IN ('customer', 'staff', 'admin')),
    status         VARCHAR(10)  NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------- 2. membership_tiers: Bronze, Silver, Gold ----------
CREATE TABLE membership_tiers (
    tier_id       SERIAL PRIMARY KEY,
    name          VARCHAR(30)  NOT NULL UNIQUE,
    discount_pct  NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 100),
    min_points    INT          NOT NULL DEFAULT 0 CHECK (min_points >= 0)
);

-- ---------- 3. customers: extra details for customer accounts ----------
CREATE TABLE customers (
    customer_id  SERIAL PRIMARY KEY,
    user_id      INT NOT NULL UNIQUE REFERENCES users(user_id) ON DELETE CASCADE,
    tier_id      INT REFERENCES membership_tiers(tier_id),
    phone        VARCHAR(20) NOT NULL,
    points       INT NOT NULL DEFAULT 0 CHECK (points >= 0)
);

-- ---------- 4. promotions: promo codes ----------
CREATE TABLE promotions (
    promo_id      SERIAL PRIMARY KEY,
    code          VARCHAR(30)  NOT NULL UNIQUE,
    discount_pct  NUMERIC(5,2) NOT NULL CHECK (discount_pct > 0 AND discount_pct <= 100),
    valid_from    DATE NOT NULL,
    valid_to      DATE NOT NULL,
    active        BOOLEAN NOT NULL DEFAULT TRUE,
    CHECK (valid_to >= valid_from)
);

-- ---------- 5. movies ----------
CREATE TABLE movies (
    movie_id      SERIAL PRIMARY KEY,
    tmdb_id       INT UNIQUE,                             -- NULL for movies added manually
    title         VARCHAR(200) NOT NULL,
    synopsis      TEXT NOT NULL DEFAULT '',
    duration_min  INT NOT NULL CHECK (duration_min > 0),
    poster_url    TEXT,
    genres        TEXT[] NOT NULL DEFAULT '{}',
    age_rating    VARCHAR(10) NOT NULL DEFAULT 'G',
    score         NUMERIC(3,1),                           -- TMDB vote average (0–10)
    release_date  DATE,
    status        VARCHAR(15) NOT NULL DEFAULT 'now_showing'
                  CHECK (status IN ('now_showing', 'coming_soon', 'archived')),
    source        VARCHAR(10) NOT NULL DEFAULT 'manual' CHECK (source IN ('tmdb', 'manual')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- 6. auditoriums: the cinemas ----------
CREATE TABLE auditoriums (
    auditorium_id  SERIAL PRIMARY KEY,
    name           VARCHAR(50) NOT NULL UNIQUE,
    total_rows     INT NOT NULL CHECK (total_rows BETWEEN 1 AND 26),
    seats_per_row  INT NOT NULL CHECK (seats_per_row BETWEEN 1 AND 40)
);

-- ---------- 7. seats: the physical seats of each auditorium ----------
CREATE TABLE seats (
    seat_id        SERIAL PRIMARY KEY,
    auditorium_id  INT NOT NULL REFERENCES auditoriums(auditorium_id) ON DELETE CASCADE,
    row_label      CHAR(1) NOT NULL,
    seat_number    INT NOT NULL CHECK (seat_number > 0),
    seat_type      VARCHAR(10) NOT NULL DEFAULT 'standard' CHECK (seat_type IN ('standard', 'premium')),
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,          -- FALSE = broken / disabled seat (FR-14)
    UNIQUE (auditorium_id, row_label, seat_number)
);

-- ---------- 8. screenings: one showing of a movie ----------
CREATE TABLE screenings (
    screening_id   SERIAL PRIMARY KEY,
    movie_id       INT NOT NULL REFERENCES movies(movie_id),
    auditorium_id  INT NOT NULL REFERENCES auditoriums(auditorium_id),
    start_time     TIMESTAMPTZ NOT NULL,
    end_time       TIMESTAMPTZ NOT NULL,                  -- start + runtime + 15 min (FR-04)
    base_price     NUMERIC(10,2) NOT NULL CHECK (base_price >= 0),
    status         VARCHAR(10) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
    CHECK (end_time > start_time)
);
CREATE INDEX idx_screenings_start ON screenings (start_time);

-- ---------- 9. bookings ----------
CREATE TABLE bookings (
    booking_id           SERIAL PRIMARY KEY,
    reference_code       VARCHAR(12) NOT NULL UNIQUE,     -- e.g. RAD-8F3K2Q
    customer_id          INT REFERENCES customers(customer_id),   -- NULL for anonymous walk-ins
    screening_id         INT NOT NULL REFERENCES screenings(screening_id),
    promo_id             INT REFERENCES promotions(promo_id),
    created_by           INT NOT NULL REFERENCES users(user_id),  -- customer or staff member
    subtotal             NUMERIC(10,2) NOT NULL,
    membership_discount  NUMERIC(10,2) NOT NULL DEFAULT 0,
    promo_discount       NUMERIC(10,2) NOT NULL DEFAULT 0,
    total_amount         NUMERIC(10,2) NOT NULL CHECK (total_amount >= 0),
    status               VARCHAR(10) NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'confirmed', 'cancelled', 'expired')),
    points_earned        INT NOT NULL DEFAULT 0,
    email_status         VARCHAR(10) NOT NULL DEFAULT 'none'
                         CHECK (email_status IN ('none', 'pending', 'sent', 'failed', 'skipped')),
    email_attempts       INT NOT NULL DEFAULT 0,
    email_last_try       TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    confirmed_at         TIMESTAMPTZ,
    cancelled_at         TIMESTAMPTZ
);
CREATE INDEX idx_bookings_customer ON bookings (customer_id);
CREATE INDEX idx_bookings_screening ON bookings (screening_id);

-- ---------- 10. screening_seats: status of every seat for every screening ----------
CREATE TABLE screening_seats (
    screening_seat_id  SERIAL PRIMARY KEY,
    screening_id       INT NOT NULL REFERENCES screenings(screening_id) ON DELETE CASCADE,
    seat_id            INT NOT NULL REFERENCES seats(seat_id) ON DELETE CASCADE,
    status             VARCHAR(10) NOT NULL DEFAULT 'available'
                       CHECK (status IN ('available', 'held', 'booked')),
    held_until         TIMESTAMPTZ,                       -- end of the 5-minute hold
    hold_id            UUID,                              -- groups the seats of one hold
    held_by            INT REFERENCES users(user_id),
    booking_id         INT REFERENCES bookings(booking_id),
    UNIQUE (screening_id, seat_id)                        -- one row per seat per screening: no double booking
);
CREATE INDEX idx_screening_seats_hold ON screening_seats (hold_id);

-- ---------- 11. payments: simulated online payments and cash ----------
CREATE TABLE payments (
    payment_id     SERIAL PRIMARY KEY,
    booking_id     INT NOT NULL REFERENCES bookings(booking_id),
    provider_ref   VARCHAR(40) NOT NULL,                  -- our own reference (no payment gateway)
    amount         NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
    method         VARCHAR(10) NOT NULL CHECK (method IN ('simulated', 'cash')),
    status         VARCHAR(10) NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'refunded')),
    cash_received  NUMERIC(10,2),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    refunded_at    TIMESTAMPTZ
);

-- ---------- 12. tickets: one per booked seat ----------
CREATE TABLE tickets (
    ticket_id          SERIAL PRIMARY KEY,
    booking_id         INT NOT NULL REFERENCES bookings(booking_id),
    screening_seat_id  INT NOT NULL REFERENCES screening_seats(screening_seat_id),
    qr_token           VARCHAR(40) NOT NULL UNIQUE,
    price              NUMERIC(10,2) NOT NULL,
    status             VARCHAR(10) NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'used', 'void')),
    used_at            TIMESTAMPTZ
);

-- ---------- 13. feedback: one per attended booking (FR-39) ----------
CREATE TABLE feedback (
    feedback_id  SERIAL PRIMARY KEY,
    customer_id  INT NOT NULL REFERENCES customers(customer_id),
    movie_id     INT NOT NULL REFERENCES movies(movie_id),
    booking_id   INT NOT NULL UNIQUE REFERENCES bookings(booking_id),
    rating       INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment      TEXT NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- 14. fb_items: food and drinks ----------
CREATE TABLE fb_items (
    item_id        SERIAL PRIMARY KEY,
    name           VARCHAR(100) NOT NULL UNIQUE,
    category       VARCHAR(20) NOT NULL CHECK (category IN ('Popcorn', 'Drinks', 'Snacks', 'Combos')),
    price          NUMERIC(10,2) NOT NULL CHECK (price >= 0),
    unit_cost      NUMERIC(10,2) NOT NULL CHECK (unit_cost >= 0),
    stock_qty      INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    reorder_level  INT NOT NULL DEFAULT 10 CHECK (reorder_level >= 0),
    icon           VARCHAR(8) NOT NULL DEFAULT '🍿',
    active         BOOLEAN NOT NULL DEFAULT TRUE
);

-- ---------- 15. fb_orders: one F&B sale ----------
CREATE TABLE fb_orders (
    fb_order_id    SERIAL PRIMARY KEY,
    staff_id       INT NOT NULL REFERENCES users(user_id),
    customer_id    INT REFERENCES customers(customer_id),
    total          NUMERIC(10,2) NOT NULL CHECK (total >= 0),
    cash_received  NUMERIC(10,2) NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- 16. fb_order_items: the lines of a sale ----------
CREATE TABLE fb_order_items (
    id           SERIAL PRIMARY KEY,
    fb_order_id  INT NOT NULL REFERENCES fb_orders(fb_order_id) ON DELETE CASCADE,
    item_id      INT NOT NULL REFERENCES fb_items(item_id),
    quantity     INT NOT NULL CHECK (quantity > 0),
    unit_price   NUMERIC(10,2) NOT NULL,
    unit_cost    NUMERIC(10,2) NOT NULL                   -- cost at time of sale, for food cost (FR-30)
);

-- ---------- 17. suppliers ----------
CREATE TABLE suppliers (
    supplier_id  SERIAL PRIMARY KEY,
    name         VARCHAR(100) NOT NULL UNIQUE,
    contact      VARCHAR(100) NOT NULL DEFAULT '',
    supplies     VARCHAR(200) NOT NULL DEFAULT ''
);

-- ---------- 18. deliveries: stock received from suppliers ----------
CREATE TABLE deliveries (
    delivery_id  SERIAL PRIMARY KEY,
    supplier_id  INT NOT NULL REFERENCES suppliers(supplier_id),
    item_id      INT NOT NULL REFERENCES fb_items(item_id),
    quantity     INT NOT NULL CHECK (quantity > 0),
    unit_cost    NUMERIC(10,2) NOT NULL CHECK (unit_cost >= 0),
    recorded_by  INT REFERENCES users(user_id),
    received_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
