// =========================================================
// OWNER: Developer 2 · Paul Justin Santa Rosa
// seats.js: live seat map and seat holds (Module 2: FR-09 to FR-13)
//
//   GET    /screenings/:id/seats             Public          seat map with status per seat
//   POST   /screenings/:id/holds             Customer, Staff hold seats for 5 minutes (409 if taken)
//   DELETE /screenings/:id/holds/:holdId     Owner of hold   release held seats
//
// How double booking is prevented (FR-12, NFR-13):
//   1. The hold runs inside a database transaction.
//   2. "SELECT … FOR UPDATE" locks the chosen seat rows. A second request
//      for the same seat waits until the first one finishes.
//   3. If ANY seat is already held or booked, nothing is held and the
//      API answers 409. Only one request can win a seat.
// =========================================================
const router = require('express').Router();
const crypto = require('crypto');
const { query, transaction } = require('../db');
const { ApiError, handle } = require('../utils/http');
const { optionalAuth, requireAuth, requireRole } = require('../middleware/auth');
const { seatPrice } = require('../services/pricing');

const HOLD_MINUTES = 5;    // FR-11
const MAX_SEATS = 8;       // FR-11

async function getScreening(client, id) {
    const { rows } = await client.query(
        `SELECT s.*, m.title, m.age_rating, m.poster_url, m.duration_min, a.name AS auditorium
         FROM screenings s JOIN movies m ON m.movie_id = s.movie_id JOIN auditoriums a ON a.auditorium_id = s.auditorium_id
         WHERE s.screening_id = $1`, [id]);
    if (!rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Screening not found.');
    return rows[0];
}

// ---------- seat map (FR-09; the UI asks again every 5 seconds, FR-10) ----------
router.get('/screenings/:id/seats', optionalAuth, handle(async (req, res) => {
    const id = parseInt(req.params.id, 10) || 0;
    const scr = await getScreening({ query }, id);
    const userId = req.user?.user_id || 0;
    const { rows } = await query(
        `SELECT s.row_label || s.seat_number AS code, s.row_label, s.seat_number, s.seat_type, s.is_active,
                ss.status, ss.held_until, ss.hold_id, ss.held_by
         FROM screening_seats ss JOIN seats s ON s.seat_id = ss.seat_id
         WHERE ss.screening_id = $1
         ORDER BY s.row_label, s.seat_number`, [id]);

    const now = new Date();
    let myHold = null;
    const seats = rows.map((r) => {
        const heldActive = r.status === 'held' && r.held_until > now;
        let status = 'available';
        if (!r.is_active) status = 'disabled';
        else if (r.status === 'booked') status = 'booked';
        else if (heldActive && r.held_by === userId) {
            status = 'mine';
            myHold ||= { hold_id: r.hold_id, held_until: r.held_until, seats: [] };
            myHold.seats.push(r.code);
        } else if (heldActive) status = 'held';
        return { code: r.code, row: r.row_label, number: r.seat_number, type: r.seat_type,
            price: seatPrice(scr.base_price, r.seat_type), status };
    });

    res.json({ data: {
        screening: { screening_id: scr.screening_id, movie_id: scr.movie_id, title: scr.title, age_rating: scr.age_rating,
            poster_url: scr.poster_url, auditorium: scr.auditorium, start_time: scr.start_time, end_time: scr.end_time,
            base_price: scr.base_price, status: scr.status },
        seats,
        my_hold: myHold,
        hold_minutes: HOLD_MINUTES,
        max_seats: MAX_SEATS,
    } });
}));

// ---------- hold seats (FR-11, FR-12) ----------
// Body: { "seats": ["E5", "E6"], "hold_id": "optional: the hold you already have" }
// Sending your current hold_id replaces that hold with the new seat list
// and keeps the original expiry time, so the 5 minutes don't restart.
router.post('/screenings/:id/holds', requireAuth, requireRole('customer', 'staff'), handle(async (req, res) => {
    const id = parseInt(req.params.id, 10) || 0;
    const codes = [...new Set((req.body.seats || []).map((c) => String(c).toUpperCase().trim()))];
    if (!codes.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Choose at least one seat.');
    if (codes.length > MAX_SEATS) throw new ApiError(422, 'TOO_MANY_SEATS', `You can book up to ${MAX_SEATS} seats at a time.`);
    const userId = req.user.user_id;

    const hold = await transaction(async (client) => {
        const scr = await getScreening(client, id);
        if (scr.status !== 'scheduled') throw new ApiError(422, 'SCREENING_CANCELLED', 'This screening was cancelled.');
        if (scr.start_time <= new Date()) throw new ApiError(422, 'SCREENING_STARTED', 'This screening has already started.');

        // keep the expiry of the hold being replaced
        let holdId = crypto.randomUUID();
        let heldUntil = null;
        if (req.body.hold_id) {
            const prev = await client.query(
                `SELECT max(held_until) AS until FROM screening_seats
                 WHERE hold_id = $1 AND held_by = $2 AND screening_id = $3 AND status = 'held' AND held_until > now()`,
                [req.body.hold_id, userId, id]);
            if (prev.rows[0].until) { holdId = req.body.hold_id; heldUntil = prev.rows[0].until; }
        }

        // lock the requested seats (a second request for the same seat waits here)
        const { rows } = await client.query(
            `SELECT ss.screening_seat_id, s.row_label || s.seat_number AS code, s.is_active,
                    ss.status, ss.held_until, ss.held_by, ss.hold_id
             FROM screening_seats ss JOIN seats s ON s.seat_id = ss.seat_id
             WHERE ss.screening_id = $1 AND (s.row_label || s.seat_number) = ANY($2)
             ORDER BY ss.screening_seat_id
             FOR UPDATE OF ss`, [id, codes]);
        if (rows.length !== codes.length) {
            const found = rows.map((r) => r.code);
            throw new ApiError(400, 'INVALID_SEAT', 'One of the seats doesn\'t exist in this cinema.',
                codes.filter((c) => !found.includes(c)).map((seat) => ({ seat })));
        }
        const now = new Date();
        const taken = rows.filter((r) => !r.is_active || r.status === 'booked'
            || (r.status === 'held' && r.held_until > now && r.held_by !== userId));
        if (taken.length) {
            const list = taken.map((r) => r.code).join(', ');
            throw new ApiError(409, 'SEAT_TAKEN',
                `Seat${taken.length > 1 ? 's' : ''} ${list} ${taken.length > 1 ? 'were' : 'was'} just taken. Please pick another.`,
                taken.map((r) => ({ seat: r.code })));
        }

        // release this user's other holds for this screening, then hold the new set
        await client.query(
            `UPDATE screening_seats SET status = 'available', held_until = NULL, hold_id = NULL, held_by = NULL, booking_id = NULL
             WHERE screening_id = $1 AND held_by = $2 AND status = 'held' AND NOT (screening_seat_id = ANY($3))`,
            [id, userId, rows.map((r) => r.screening_seat_id)]);
        const until = (await client.query(
            `UPDATE screening_seats
             SET status = 'held', hold_id = $2, held_by = $3,
                 held_until = COALESCE($4::timestamptz, now() + make_interval(mins => $5))
             WHERE screening_seat_id = ANY($1) RETURNING held_until`,
            [rows.map((r) => r.screening_seat_id), holdId, userId, heldUntil, HOLD_MINUTES])).rows[0].held_until;

        return { hold_id: holdId, screening_id: id, seats: codes.sort(), held_until: until };
    });
    res.status(201).json({ data: hold });
}));

// ---------- release a hold (FR-13) ----------
router.delete('/screenings/:id/holds/:holdId', requireAuth, handle(async (req, res) => {
    const { rowCount } = await query(
        `UPDATE screening_seats SET status = 'available', held_until = NULL, hold_id = NULL, held_by = NULL, booking_id = NULL
         WHERE screening_id = $1 AND hold_id = $2 AND held_by = $3 AND status = 'held'`,
        [parseInt(req.params.id, 10) || 0, req.params.holdId, req.user.user_id]);
    if (!rowCount) throw new ApiError(404, 'NOT_FOUND', 'No active hold with that ID.');
    res.status(204).end();
}));

// ---------- background clean-up (runs every minute from server.js, FR-13) ----------
// Frees seats whose 5 minutes ran out, and marks unpaid bookings as expired.
async function releaseExpiredHolds() {
    await query(
        `UPDATE screening_seats SET status = 'available', held_until = NULL, hold_id = NULL, held_by = NULL, booking_id = NULL
         WHERE status = 'held' AND held_until < now()`);
    await query(
        `UPDATE bookings b SET status = 'expired'
         WHERE b.status = 'pending' AND NOT EXISTS (
             SELECT 1 FROM screening_seats ss WHERE ss.booking_id = b.booking_id AND ss.status = 'held')`);
}

module.exports = router;
module.exports.releaseExpiredHolds = releaseExpiredHolds;
