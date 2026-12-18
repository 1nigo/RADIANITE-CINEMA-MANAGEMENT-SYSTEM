// =========================================================
// OWNER: Developer 2 · Paul Justin Santa Rosa
// customers.js: customer lookup at the counter (FR-37)
//
//   GET /customers?q=email-or-phone   Staff, Admin  tier, points and recent bookings
// =========================================================
const router = require('express').Router();
const { query } = require('../db');
const { ApiError, handle, paging, list } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');

router.get('/customers', requireAuth, requireRole('staff', 'admin'), handle(async (req, res) => {
    const pg = paging(req);
    const q = String(req.query.q || '').trim();
    if (q.length < 3) throw new ApiError(400, 'VALIDATION_ERROR', 'Type at least 3 characters of an email or phone number.');
    const digits = q.replace(/\D/g, '');

    const where = `WHERE u.role = 'customer' AND (u.email ILIKE $1 OR u.full_name ILIKE $1
                   OR ($2 <> '' AND regexp_replace(c.phone, '\\D', '', 'g') LIKE '%' || $2 || '%'))`;
    const params = [`%${q}%`, digits.length >= 4 ? digits : ''];
    const total = (await query(`SELECT count(*)::int AS n FROM customers c JOIN users u ON u.user_id = c.user_id ${where}`, params)).rows[0].n;
    const { rows } = await query(
        `SELECT c.customer_id, u.full_name, u.email, c.phone, c.points, u.status,
                t.name AS tier, COALESCE(t.discount_pct, 0) AS discount_pct,
                (SELECT count(*)::int FROM bookings b WHERE b.customer_id = c.customer_id AND b.status = 'confirmed') AS bookings_count,
                (SELECT json_agg(x) FROM (
                    SELECT b.reference_code, b.status, b.total_amount, m.title, s.start_time
                    FROM bookings b JOIN screenings s ON s.screening_id = b.screening_id JOIN movies m ON m.movie_id = s.movie_id
                    WHERE b.customer_id = c.customer_id AND b.status IN ('confirmed', 'cancelled')
                    ORDER BY b.created_at DESC LIMIT 5) x) AS recent_bookings
         FROM customers c
         JOIN users u ON u.user_id = c.user_id
         LEFT JOIN membership_tiers t ON t.tier_id = c.tier_id
         ${where}
         ORDER BY u.full_name LIMIT $3 OFFSET $4`, [...params, pg.limit, pg.offset]);
    rows.forEach((r) => { r.recent_bookings ||= []; });
    res.json(list(rows, total, pg));
}));

module.exports = router;
