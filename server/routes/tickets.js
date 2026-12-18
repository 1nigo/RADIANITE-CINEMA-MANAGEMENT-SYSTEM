// =========================================================
// OWNER: Developer 2 · Paul Justin Santa Rosa
// tickets.js: e-tickets and entrance check (FR-20, FR-23)
//
//   GET  /tickets/:reference            Owner, Staff  e-ticket details and QR image
//   POST /tickets/:reference/validate   Staff, Admin  check a ticket at the entrance
//
// The QR code holds the booking reference (e.g. RAD-8F3K2Q), so staff
// can either scan it or type the reference.
//
// Validation results (SRS Figure 8):
//   200 VALID                 → tickets marked as used
//   404 TICKET_NOT_FOUND      → INVALID
//   422 WRONG_DAY / CANCELLED → INVALID
//   409 TICKET_ALREADY_USED   → ALREADY USED (with time of first scan)
// =========================================================
const router = require('express').Router();
const QRCode = require('qrcode');
const { query, transaction } = require('../db');
const { ApiError, handle } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');

const cleanRef = (r) => String(r || '').trim().toUpperCase();

async function ticketSummary(client, reference) {
    const { rows } = await client.query(
        `SELECT b.booking_id, b.reference_code, b.status, b.customer_id, b.total_amount,
                s.start_time, s.end_time, a.name AS auditorium, m.title, m.age_rating, m.poster_url, m.movie_id,
                (s.start_time AT TIME ZONE 'Asia/Manila')::date = (now() AT TIME ZONE 'Asia/Manila')::date AS is_today,
                u.full_name AS customer_name
         FROM bookings b
         JOIN screenings s ON s.screening_id = b.screening_id
         JOIN auditoriums a ON a.auditorium_id = s.auditorium_id
         JOIN movies m ON m.movie_id = s.movie_id
         LEFT JOIN customers c ON c.customer_id = b.customer_id
         LEFT JOIN users u ON u.user_id = c.user_id
         WHERE b.reference_code = $1`, [reference]);
    const b = rows[0];
    if (!b) return null;
    b.tickets = (await client.query(
        `SELECT t.ticket_id, t.status, t.used_at, t.price, st.row_label || st.seat_number AS seat, st.seat_type
         FROM tickets t JOIN screening_seats ss ON ss.screening_seat_id = t.screening_seat_id
         JOIN seats st ON st.seat_id = ss.seat_id
         WHERE t.booking_id = $1 ORDER BY st.row_label, st.seat_number`, [b.booking_id])).rows;
    b.seats = b.tickets.map((t) => t.seat);
    return b;
}

// ---------- view e-ticket (FR-20) ----------
router.get('/tickets/:reference', requireAuth, handle(async (req, res) => {
    const b = await ticketSummary({ query }, cleanRef(req.params.reference));
    const staff = ['staff', 'admin'].includes(req.user.role);
    if (!b || b.status === 'pending' || b.status === 'expired') throw new ApiError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
    if (!staff && b.customer_id !== req.user.customer_id) throw new ApiError(403, 'FORBIDDEN', 'This ticket belongs to another account.');
    b.qr_image = await QRCode.toDataURL(b.reference_code, { width: 300, margin: 1, color: { dark: '#1F1535', light: '#FFFFFF' } });
    res.json({ data: b });
}));

// ---------- validate at the entrance (FR-23) ----------
router.post('/tickets/:reference/validate', requireAuth, requireRole('staff', 'admin'), handle(async (req, res) => {
    const reference = cleanRef(req.params.reference);
    const result = await transaction(async (client) => {
        const b = await ticketSummary(client, reference);
        if (!b || b.status === 'pending' || b.status === 'expired') {
            throw new ApiError(404, 'TICKET_NOT_FOUND', `No ticket found for ${reference}.`);
        }
        if (b.status === 'cancelled') throw new ApiError(422, 'TICKET_CANCELLED', `Booking ${reference} was cancelled.`);
        if (!b.is_today) throw new ApiError(422, 'WRONG_DAY', `This ticket isn't for today's screenings.`, [{ start_time: b.start_time }]);

        // lock the tickets so two scanners can't both accept the same ticket
        const tickets = (await client.query(
            `SELECT ticket_id, status, used_at FROM tickets WHERE booking_id = $1 AND status <> 'void' FOR UPDATE`, [b.booking_id])).rows;
        const used = tickets.find((t) => t.status === 'used');
        if (used) {
            throw new ApiError(409, 'TICKET_ALREADY_USED', 'This ticket was already used.', [{ used_at: used.used_at }]);
        }
        await client.query(`UPDATE tickets SET status = 'used', used_at = now() WHERE booking_id = $1 AND status = 'valid'`, [b.booking_id]);
        return { result: 'VALID', reference_code: b.reference_code, title: b.title, auditorium: b.auditorium,
            start_time: b.start_time, seats: b.seats, customer_name: b.customer_name };
    });
    res.json({ data: result });
}));

module.exports = router;
