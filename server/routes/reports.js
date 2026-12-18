// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// reports.js: reports for the admin (FR-27, FR-30, FR-40, FR-41)
//
//   GET /reports/dashboard   Admin  today's numbers, this week, low stock, feedback
//   GET /reports/sales       Admin  tickets, revenue and occupancy per day and per screening
//   GET /reports/food-cost   Admin  F&B revenue, cost and margin per item
//   GET /reports/feedback    Admin  average rating and comments per movie
//
// Date filters: ?from=2026-12-01&to=2026-12-07 (default: the last 7 days).
// Days are counted in cinema time (Asia/Manila).
// =========================================================
const router = require('express').Router();
const { query } = require('../db');
const { ApiError, handle, dateParam } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use('/reports', requireAuth, requireRole('admin'));

const LOCAL_DAY = (col) => `(${col} AT TIME ZONE 'Asia/Manila')::date`;
const TODAY = `(now() AT TIME ZONE 'Asia/Manila')::date`;

function range(req, defaultDays = 7) {
    const to = dateParam(req.query.to, 'to') || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    const from = dateParam(req.query.from, 'from')
        || new Date(new Date(to).getTime() - (defaultDays - 1) * 86400e3).toISOString().slice(0, 10);
    if (from > to) throw new ApiError(400, 'VALIDATION_ERROR', '"from" must be on or before "to".');
    return { from, to };
}

const pct = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);

// ---------- dashboard (one call for the admin home screen) ----------
router.get('/reports/dashboard', handle(async (req, res) => {
    const today = (await query(
        `SELECT
            COALESCE((SELECT sum(total_amount) FROM bookings
                      WHERE status = 'confirmed' AND ${LOCAL_DAY('confirmed_at')} = ${TODAY}), 0) AS ticket_sales,
            (SELECT count(*)::int FROM tickets t JOIN bookings b ON b.booking_id = t.booking_id
             WHERE b.status = 'confirmed' AND ${LOCAL_DAY('b.confirmed_at')} = ${TODAY}) AS tickets_sold,
            COALESCE((SELECT sum(total) FROM fb_orders WHERE ${LOCAL_DAY('created_at')} = ${TODAY}), 0) AS fb_revenue`)).rows[0];

    const screenings = (await query(
        `SELECT s.screening_id, m.title, m.poster_url, s.movie_id, a.name AS auditorium, s.start_time, s.end_time,
                (SELECT count(*)::int FROM screening_seats ss WHERE ss.screening_id = s.screening_id AND ss.status = 'booked') AS booked,
                (SELECT count(*)::int FROM seats st WHERE st.auditorium_id = s.auditorium_id AND st.is_active) AS capacity
         FROM screenings s JOIN movies m ON m.movie_id = s.movie_id JOIN auditoriums a ON a.auditorium_id = s.auditorium_id
         WHERE s.status = 'scheduled' AND ${LOCAL_DAY('s.start_time')} = ${TODAY}
         ORDER BY s.start_time`)).rows;
    const booked = screenings.reduce((n, s) => n + s.booked, 0);
    const capacity = screenings.reduce((n, s) => n + s.capacity, 0);

    // ticket revenue Monday → Sunday of the current week
    const week = (await query(
        `WITH days AS (
            SELECT (date_trunc('week', ${TODAY}) + make_interval(days => d))::date AS day FROM generate_series(0, 6) d
         )
         SELECT d.day, COALESCE(sum(b.total_amount), 0) AS revenue
         FROM days d LEFT JOIN bookings b ON b.status = 'confirmed' AND ${LOCAL_DAY('b.confirmed_at')} = d.day
         GROUP BY d.day ORDER BY d.day`)).rows;

    const lowStock = (await query(
        'SELECT item_id, name, icon, stock_qty, reorder_level FROM fb_items WHERE active AND stock_qty <= reorder_level ORDER BY stock_qty')).rows;

    const feedback = (await query(
        `SELECT f.rating, f.comment, f.created_at, m.title
         FROM feedback f JOIN movies m ON m.movie_id = f.movie_id ORDER BY f.created_at DESC LIMIT 5`)).rows;
    const ratings = (await query(
        `SELECT COALESCE(round(avg(rating), 1), 0) AS avg_rating, count(*)::int AS review_count
         FROM feedback WHERE created_at > now() - interval '7 days'`)).rows[0];

    res.json({ data: {
        today: { ...today, occupancy_pct: pct(booked, capacity) },
        week,
        screenings,
        low_stock: lowStock,
        latest_feedback: feedback,
        ratings: { avg_rating: Number(ratings.avg_rating), review_count: ratings.review_count },
    } });
}));

// ---------- sales report (FR-41) ----------
router.get('/reports/sales', handle(async (req, res) => {
    const { from, to } = range(req);
    const days = (await query(
        `WITH days AS (SELECT generate_series($1::date, $2::date, interval '1 day')::date AS day),
         sales AS (
            SELECT ${LOCAL_DAY('b.confirmed_at')} AS day, sum(b.total_amount) AS revenue,
                   sum((SELECT count(*) FROM tickets t WHERE t.booking_id = b.booking_id))::int AS tickets
            FROM bookings b WHERE b.status = 'confirmed' GROUP BY 1
         ),
         fb AS (SELECT ${LOCAL_DAY('created_at')} AS day, sum(total) AS revenue FROM fb_orders GROUP BY 1),
         occ AS (
            SELECT ${LOCAL_DAY('s.start_time')} AS day,
                   sum((SELECT count(*) FROM screening_seats ss WHERE ss.screening_id = s.screening_id AND ss.status = 'booked'))::int AS booked,
                   sum((SELECT count(*) FROM seats st WHERE st.auditorium_id = s.auditorium_id AND st.is_active))::int AS capacity
            FROM screenings s WHERE s.status = 'scheduled' GROUP BY 1
         )
         SELECT d.day, COALESCE(sales.tickets, 0) AS tickets_sold, COALESCE(sales.revenue, 0) AS ticket_revenue,
                COALESCE(fb.revenue, 0) AS fb_revenue, COALESCE(occ.booked, 0) AS booked, COALESCE(occ.capacity, 0) AS capacity
         FROM days d
         LEFT JOIN sales ON sales.day = d.day LEFT JOIN fb ON fb.day = d.day LEFT JOIN occ ON occ.day = d.day
         ORDER BY d.day`, [from, to])).rows.map((d) => ({ ...d, occupancy_pct: pct(d.booked, d.capacity) }));

    const screenings = (await query(
        `SELECT s.screening_id, m.title, a.name AS auditorium, s.start_time,
                (SELECT count(*)::int FROM screening_seats ss WHERE ss.screening_id = s.screening_id AND ss.status = 'booked') AS booked,
                (SELECT count(*)::int FROM seats st WHERE st.auditorium_id = s.auditorium_id AND st.is_active) AS capacity,
                COALESCE((SELECT sum(total_amount) FROM bookings b WHERE b.screening_id = s.screening_id AND b.status = 'confirmed'), 0) AS revenue
         FROM screenings s JOIN movies m ON m.movie_id = s.movie_id JOIN auditoriums a ON a.auditorium_id = s.auditorium_id
         WHERE s.status = 'scheduled' AND ${LOCAL_DAY('s.start_time')} BETWEEN $1 AND $2
         ORDER BY s.start_time`, [from, to])).rows.map((s) => ({ ...s, occupancy_pct: pct(s.booked, s.capacity) }));

    const totals = days.reduce((t, d) => ({
        tickets_sold: t.tickets_sold + d.tickets_sold,
        ticket_revenue: t.ticket_revenue + d.ticket_revenue,
        fb_revenue: t.fb_revenue + d.fb_revenue,
    }), { tickets_sold: 0, ticket_revenue: 0, fb_revenue: 0 });

    res.json({ data: { from, to, totals, days, screenings } });
}));

// ---------- food cost report (FR-30) ----------
router.get('/reports/food-cost', handle(async (req, res) => {
    const { from, to } = range(req, 30);
    const items = (await query(
        `SELECT i.item_id, i.name, i.category,
                sum(oi.quantity)::int AS quantity_sold,
                sum(oi.quantity * oi.unit_price) AS revenue,
                sum(oi.quantity * oi.unit_cost) AS cost
         FROM fb_order_items oi
         JOIN fb_orders o ON o.fb_order_id = oi.fb_order_id
         JOIN fb_items i ON i.item_id = oi.item_id
         WHERE ${LOCAL_DAY('o.created_at')} BETWEEN $1 AND $2
         GROUP BY i.item_id ORDER BY revenue DESC`, [from, to])).rows
        .map((r) => ({ ...r, gross_margin_pct: pct(r.revenue - r.cost, r.revenue) }));
    const revenue = items.reduce((n, r) => n + r.revenue, 0);
    const cost = items.reduce((n, r) => n + r.cost, 0);
    res.json({ data: { from, to, totals: { revenue, cost, gross_margin_pct: pct(revenue - cost, revenue) }, items } });
}));

// ---------- feedback analytics (FR-40) ----------
router.get('/reports/feedback', handle(async (req, res) => {
    const { from, to } = range(req, 30);
    const params = [from, to];
    let movieFilter = '';
    if (req.query.movie_id) { params.push(parseInt(req.query.movie_id, 10) || 0); movieFilter = 'AND f.movie_id = $3'; }
    const movies = (await query(
        `SELECT m.movie_id, m.title, round(avg(f.rating), 1)::float AS avg_rating, count(*)::int AS rating_count,
                (SELECT json_agg(x) FROM (
                    SELECT f2.rating, f2.comment, f2.created_at FROM feedback f2
                    WHERE f2.movie_id = m.movie_id AND ${LOCAL_DAY('f2.created_at')} BETWEEN $1 AND $2
                    ORDER BY f2.created_at DESC LIMIT 3) x) AS recent_comments
         FROM feedback f JOIN movies m ON m.movie_id = f.movie_id
         WHERE ${LOCAL_DAY('f.created_at')} BETWEEN $1 AND $2 ${movieFilter}
         GROUP BY m.movie_id ORDER BY avg_rating DESC`, params)).rows;
    res.json({ data: { from, to, movies } });
}));

module.exports = router;
