// =========================================================
// OWNER: Developer 2 · Paul Justin Santa Rosa
// feedback.js: movie ratings from customers (FR-39)
//
//   POST /feedback   Customer  rate (1–5) and comment on an attended booking
//
// Rules: only after the ticket was scanned at the entrance, and only
// one feedback per booking. The admin analytics are in reports.js.
// =========================================================
const router = require('express').Router();
const { query } = require('../db');
const { ApiError, handle, requireFields } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');

router.post('/feedback', requireAuth, requireRole('customer'), handle(async (req, res) => {
    requireFields(req.body, ['booking_id', 'rating']);
    const rating = parseInt(req.body.rating, 10);
    if (!(rating >= 1 && rating <= 5)) throw new ApiError(400, 'VALIDATION_ERROR', 'Rating must be from 1 to 5.');
    const comment = String(req.body.comment || '').trim().slice(0, 1000);

    const { rows } = await query(
        `SELECT b.booking_id, b.customer_id, s.movie_id,
                EXISTS (SELECT 1 FROM tickets t WHERE t.booking_id = b.booking_id AND t.status = 'used') AS attended,
                EXISTS (SELECT 1 FROM feedback f WHERE f.booking_id = b.booking_id) AS reviewed
         FROM bookings b JOIN screenings s ON s.screening_id = b.screening_id
         WHERE b.booking_id = $1`, [parseInt(req.body.booking_id, 10) || 0]);
    const b = rows[0];
    if (!b || b.customer_id !== req.user.customer_id) throw new ApiError(404, 'NOT_FOUND', 'Booking not found.');
    if (!b.attended) throw new ApiError(422, 'NOT_ATTENDED', 'You can leave feedback once your ticket has been scanned at the entrance.');
    if (b.reviewed) throw new ApiError(409, 'FEEDBACK_EXISTS', 'You already left feedback for this booking.');

    const saved = await query(
        `INSERT INTO feedback (customer_id, movie_id, booking_id, rating, comment)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`, [b.customer_id, b.movie_id, b.booking_id, rating, comment]);
    res.status(201).json({ data: saved.rows[0] });
}));

module.exports = router;
