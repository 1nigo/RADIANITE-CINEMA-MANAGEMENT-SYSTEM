// =========================================================
// OWNER: Developer 2 · Paul Justin Santa Rosa
// bookings.js: booking, payment and cancellation (Module 3: FR-15 to FR-22)
//
//   POST /bookings/quote         Customer, Staff  price breakdown for held seats (FR-15, FR-16)
//   POST /bookings               Customer, Staff  create a booking from held seats
//   POST /bookings/:id/pay       Owner, Staff     simulated online payment or cash (FR-17, FR-18, FR-22)
//   GET  /bookings               Customer, Staff  own bookings, or all for staff (FR-34)
//   GET  /bookings/:id           Owner, Staff     one booking with tickets and payment
//   POST /bookings/:id/cancel    Owner, Staff     cancel up to 2 hours before showtime (FR-21)
//
// Payment: there is no real payment gateway. Customers "pay" with a
// simulated payment; staff can also record cash for walk-ins. No money moves.
// =========================================================
const router = require('express').Router();
const crypto = require('crypto');
const { query, transaction } = require('../db');
const { ApiError, handle, paging, list } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { seatPrice, computeTotal, pointsFor, updateMembership, round2 } = require('../services/pricing');
const { findValidPromo } = require('./promotions');
const email = require('../services/email');

const CANCEL_HOURS = 2;   // FR-21
const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const isStaff = (user) => user.role === 'staff' || user.role === 'admin';

async function newReference(client) {
    for (;;) {
        const ref = 'RAD-' + Array.from(crypto.randomBytes(6), (b) => REF_CHARS[b % REF_CHARS.length]).join('');
        const { rowCount } = await client.query('SELECT 1 FROM bookings WHERE reference_code = $1', [ref]);
        if (!rowCount) return ref;
    }
}

// Which customer the booking belongs to: the customer themself, or (for a staff
// walk-in) the member whose email the cashier typed in. Null = anonymous walk-in.
async function resolveCustomer(client, req) {
    if (req.user.role === 'customer') {
        const { rows } = await client.query(
            `SELECT c.customer_id, COALESCE(t.discount_pct, 0) AS discount_pct
             FROM customers c LEFT JOIN membership_tiers t ON t.tier_id = c.tier_id WHERE c.customer_id = $1`,
            [req.user.customer_id]);
        return rows[0] || null;
    }
    if (!req.body.customer_email) return null;
    const { rows } = await client.query(
        `SELECT c.customer_id, COALESCE(t.discount_pct, 0) AS discount_pct
         FROM customers c JOIN users u ON u.user_id = c.user_id
         LEFT JOIN membership_tiers t ON t.tier_id = c.tier_id
         WHERE u.email = $1`, [String(req.body.customer_email).trim().toLowerCase()]);
    if (!rows[0]) throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'No customer account with that email.');
    return rows[0];
}

// The seats of the user's active hold, locked for this transaction
async function heldSeats(client, screeningId, holdId, userId) {
    if (!holdId) throw new ApiError(400, 'VALIDATION_ERROR', 'hold_id is required.');
    const { rows } = await client.query(
        `SELECT ss.screening_seat_id, ss.booking_id, s.row_label || s.seat_number AS code, s.seat_type
         FROM screening_seats ss JOIN seats s ON s.seat_id = ss.seat_id
         WHERE ss.screening_id = $1 AND ss.hold_id = $2 AND ss.held_by = $3
           AND ss.status = 'held' AND ss.held_until > now()
         ORDER BY s.row_label, s.seat_number
         FOR UPDATE OF ss`, [screeningId, holdId, userId]);
    if (!rows.length) {
        throw new ApiError(409, 'HOLD_EXPIRED', 'Your 5-minute seat hold expired. Please choose your seats again.');
    }
    return rows;
}

async function priceFor(client, req) {
    const screeningId = parseInt(req.body.screening_id, 10) || 0;
    const scr = (await client.query('SELECT * FROM screenings WHERE screening_id = $1', [screeningId])).rows[0];
    if (!scr) throw new ApiError(404, 'NOT_FOUND', 'Screening not found.');
    if (scr.status !== 'scheduled') throw new ApiError(422, 'SCREENING_CANCELLED', 'This screening was cancelled.');
    const seats = await heldSeats(client, screeningId, req.body.hold_id, req.user.user_id);
    const customer = await resolveCustomer(client, req);
    const promo = await findValidPromo(client, req.body.promo_code);
    const prices = seats.map((s) => seatPrice(scr.base_price, s.seat_type));
    const totals = computeTotal({ seatPrices: prices, tierPct: customer?.discount_pct || 0, promoPct: promo?.discount_pct || 0 });
    return { scr, seats, customer, promo, totals,
        lines: seats.map((s, i) => ({ seat: s.code, seat_type: s.seat_type, price: prices[i] })) };
}

// ---------- full booking details (used by several endpoints) ----------
const SELECT_BOOKINGS = `
    SELECT b.*, s.start_time, s.end_time, a.name AS auditorium,
           m.movie_id, m.title, m.poster_url, m.age_rating,
           u.full_name AS customer_name, u.email AS customer_email,
           (SELECT json_agg(json_build_object('ticket_id', t.ticket_id, 'seat', st.row_label || st.seat_number,
                    'seat_type', st.seat_type, 'price', t.price, 'status', t.status, 'used_at', t.used_at)
                    ORDER BY st.row_label, st.seat_number)
            FROM tickets t JOIN screening_seats ss ON ss.screening_seat_id = t.screening_seat_id
            JOIN seats st ON st.seat_id = ss.seat_id WHERE t.booking_id = b.booking_id) AS tickets,
           (SELECT array_agg(st.row_label || st.seat_number ORDER BY st.row_label, st.seat_number)
            FROM screening_seats ss JOIN seats st ON st.seat_id = ss.seat_id WHERE ss.booking_id = b.booking_id) AS reserved_seats,
           (SELECT json_build_object('method', p.method, 'status', p.status, 'amount', p.amount,
                    'provider_ref', p.provider_ref, 'cash_received', p.cash_received, 'created_at', p.created_at)
            FROM payments p WHERE p.booking_id = b.booking_id ORDER BY p.payment_id DESC LIMIT 1) AS payment,
           EXISTS (SELECT 1 FROM feedback f WHERE f.booking_id = b.booking_id) AS has_feedback
    FROM bookings b
    JOIN screenings s ON s.screening_id = b.screening_id
    JOIN auditoriums a ON a.auditorium_id = s.auditorium_id
    JOIN movies m ON m.movie_id = s.movie_id
    LEFT JOIN customers c ON c.customer_id = b.customer_id
    LEFT JOIN users u ON u.user_id = c.user_id`;

function decorate(b) {
    const tickets = b.tickets || [];
    const live = tickets.filter((t) => t.status !== 'void');
    const anyUsed = live.some((t) => t.status === 'used');
    const allUsed = live.length > 0 && live.every((t) => t.status === 'used');
    b.seats = tickets.length ? tickets.map((t) => t.seat) : (b.reserved_seats || []);
    delete b.reserved_seats;
    b.tickets = tickets;
    b.display_status = b.status === 'confirmed' && allUsed ? 'used' : b.status;   // FR-34: confirmed / used / cancelled
    b.can_cancel = b.status === 'confirmed' && !anyUsed
        && new Date(b.start_time).getTime() - Date.now() > CANCEL_HOURS * 3600e3;
    b.can_review = b.status === 'confirmed' && anyUsed && !b.has_feedback && b.customer_id !== null;
    return b;
}

async function bookingById(id) {
    const { rows } = await query(`${SELECT_BOOKINGS} WHERE b.booking_id = $1`, [id]);
    return rows[0] ? decorate(rows[0]) : null;
}

function checkAccess(user, booking) {
    if (!booking) throw new ApiError(404, 'NOT_FOUND', 'Booking not found.');
    if (isStaff(user)) return;
    if (booking.customer_id === null || booking.customer_id !== user.customer_id) {
        throw new ApiError(403, 'FORBIDDEN', 'This booking belongs to another account.');
    }
}

// ---------- price preview for the checkout screen (FR-15, FR-16) ----------
router.post('/bookings/quote', requireAuth, requireRole('customer', 'staff'), handle(async (req, res) => {
    const q = await transaction((client) => priceFor(client, req));
    res.json({ data: {
        screening_id: q.scr.screening_id, seats: q.lines, ...q.totals,
        membership_pct: q.customer?.discount_pct || 0,
        promo: q.promo ? { code: q.promo.code, discount_pct: q.promo.discount_pct } : null,
    } });
}));

// ---------- create a booking from held seats ----------
// Body: { screening_id, hold_id, promo_code?, customer_email? (staff only) }
router.post('/bookings', requireAuth, requireRole('customer', 'staff'), handle(async (req, res) => {
    const id = await transaction(async (client) => {
        const q = await priceFor(client, req);
        // a previous unpaid booking for these seats is replaced
        const old = [...new Set(q.seats.map((s) => s.booking_id).filter(Boolean))];
        if (old.length) await client.query(`UPDATE bookings SET status = 'expired' WHERE booking_id = ANY($1) AND status = 'pending'`, [old]);

        const { rows } = await client.query(
            `INSERT INTO bookings (reference_code, customer_id, screening_id, promo_id, created_by,
                                   subtotal, membership_discount, promo_discount, total_amount)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING booking_id`,
            [await newReference(client), q.customer?.customer_id || null, q.scr.screening_id, q.promo?.promo_id || null,
                req.user.user_id, q.totals.subtotal, q.totals.membership_discount, q.totals.promo_discount, q.totals.total]);
        await client.query('UPDATE screening_seats SET booking_id = $1 WHERE screening_seat_id = ANY($2)',
            [rows[0].booking_id, q.seats.map((s) => s.screening_seat_id)]);
        return rows[0].booking_id;
    });
    const booking = await bookingById(id);
    booking.payment_url = `/api/v1/bookings/${id}/pay`;
    res.status(201).json({ data: booking });
}));

// ---------- pay (simulated online payment, or cash at the counter) ----------
// Body: { "method": "simulated" }  or  { "method": "cash", "cash_received": 1000 }  (staff)
router.post('/bookings/:id/pay', requireAuth, handle(async (req, res) => {
    const id = parseInt(req.params.id, 10) || 0;
    const method = req.body.method === 'cash' ? 'cash' : 'simulated';
    if (method === 'cash' && !isStaff(req.user)) throw new ApiError(403, 'FORBIDDEN', 'Only staff can record cash payments.');

    const outcome = await transaction(async (client) => {
        const b = (await client.query('SELECT * FROM bookings WHERE booking_id = $1 FOR UPDATE', [id])).rows[0];
        if (!b) throw new ApiError(404, 'NOT_FOUND', 'Booking not found.');
        if (!isStaff(req.user) && b.created_by !== req.user.user_id) throw new ApiError(403, 'FORBIDDEN', 'This booking belongs to another account.');
        if (b.status === 'confirmed') throw new ApiError(409, 'ALREADY_PAID', 'This booking is already paid.');
        if (b.status !== 'pending') throw new ApiError(409, 'HOLD_EXPIRED', 'This booking expired. Please choose your seats again.');

        const scr = (await client.query('SELECT * FROM screenings WHERE screening_id = $1', [b.screening_id])).rows[0];
        const seats = (await client.query(
            `SELECT ss.screening_seat_id, ss.status, ss.held_until, s.seat_type
             FROM screening_seats ss JOIN seats s ON s.seat_id = ss.seat_id
             WHERE ss.booking_id = $1 FOR UPDATE OF ss`, [id])).rows;
        const stillHeld = seats.length && seats.every((s) => s.status === 'held' && s.held_until > new Date());
        if (!stillHeld || scr.status !== 'scheduled') {
            // too late: release whatever is left and expire the booking (FR-13)
            await client.query(
                `UPDATE screening_seats SET status = 'available', held_until = NULL, hold_id = NULL, held_by = NULL, booking_id = NULL
                 WHERE booking_id = $1 AND status = 'held'`, [id]);
            await client.query(`UPDATE bookings SET status = 'expired' WHERE booking_id = $1`, [id]);
            return 'expired';
        }

        let cash = null;
        if (method === 'cash') {
            cash = Number(req.body.cash_received);
            if (!(cash >= b.total_amount)) throw new ApiError(422, 'CASH_SHORT', 'Cash received is less than the total.');
        }

        // seats → booked, one ticket per seat (FR-18)
        await client.query(
            `UPDATE screening_seats SET status = 'booked', held_until = NULL, hold_id = NULL, held_by = NULL
             WHERE booking_id = $1`, [id]);
        for (const s of seats) {
            await client.query(
                'INSERT INTO tickets (booking_id, screening_seat_id, qr_token, price) VALUES ($1, $2, $3, $4)',
                [id, s.screening_seat_id, crypto.randomBytes(12).toString('hex'), seatPrice(scr.base_price, s.seat_type)]);
        }
        const ref = `${method === 'cash' ? 'CASH' : 'SIM'}-${Date.now().toString(36).toUpperCase()}`;
        await client.query(
            'INSERT INTO payments (booking_id, provider_ref, amount, method, cash_received) VALUES ($1, $2, $3, $4, $5)',
            [id, ref, b.total_amount, method, cash]);

        const points = b.customer_id ? pointsFor(b.total_amount) : 0;   // FR-35
        await updateMembership(client, b.customer_id, points);
        await client.query(
            `UPDATE bookings SET status = 'confirmed', confirmed_at = now(), points_earned = $2,
                    email_status = $3, email_last_try = now()
             WHERE booking_id = $1`, [id, points, b.customer_id ? 'pending' : 'none']);
        return { confirmed: true, hasCustomer: !!b.customer_id };
    });

    if (outcome === 'expired') {
        throw new ApiError(409, 'HOLD_EXPIRED', 'Your 5-minute seat hold expired before payment. Please choose your seats again.');
    }
    if (outcome.hasCustomer) email.sendTicketEmail(id);   // runs in the background (FR-19)
    const booking = await bookingById(id);
    if (booking.payment?.cash_received) booking.change = round2(booking.payment.cash_received - booking.total_amount);
    res.json({ data: booking });
}));

// ---------- list (FR-34) ----------
router.get('/bookings', requireAuth, requireRole('customer', 'staff', 'admin'), handle(async (req, res) => {
    const pg = paging(req);
    const where = [];
    const params = [];
    if (!isStaff(req.user)) {
        params.push(req.user.customer_id || 0);
        where.push(`b.customer_id = $${params.length}`);
        where.push(`b.status IN ('confirmed', 'cancelled')`);   // customers don't see unpaid attempts
    }
    if (req.query.status) { params.push(req.query.status); where.push(`b.status = $${params.length}`); }
    if (req.query.reference) { params.push(String(req.query.reference).toUpperCase()); where.push(`b.reference_code = $${params.length}`); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const total = (await query(`SELECT count(*)::int AS n FROM bookings b ${whereSql}`, params)).rows[0].n;
    params.push(pg.limit, pg.offset);
    const { rows } = await query(
        `${SELECT_BOOKINGS} ${whereSql} ORDER BY b.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    res.json(list(rows.map(decorate), total, pg));
}));

router.get('/bookings/:id', requireAuth, handle(async (req, res) => {
    const booking = await bookingById(parseInt(req.params.id, 10) || 0);
    checkAccess(req.user, booking);
    res.json({ data: booking });
}));

// ---------- cancel (FR-21) ----------
router.post('/bookings/:id/cancel', requireAuth, handle(async (req, res) => {
    const id = parseInt(req.params.id, 10) || 0;
    checkAccess(req.user, await bookingById(id));

    const wasConfirmed = await transaction(async (client) => {
        const b = (await client.query('SELECT * FROM bookings WHERE booking_id = $1 FOR UPDATE', [id])).rows[0];
        if (b.status === 'cancelled') throw new ApiError(422, 'ALREADY_CANCELLED', 'This booking is already cancelled.');
        if (b.status === 'expired') throw new ApiError(422, 'BOOKING_EXPIRED', 'This booking already expired.');

        if (b.status === 'confirmed') {
            const scr = (await client.query('SELECT start_time FROM screenings WHERE screening_id = $1', [b.screening_id])).rows[0];
            if (scr.start_time.getTime() - Date.now() <= CANCEL_HOURS * 3600e3) {
                throw new ApiError(422, 'CANCEL_WINDOW_CLOSED', `Bookings can only be cancelled up to ${CANCEL_HOURS} hours before showtime.`);
            }
            const used = await client.query(`SELECT 1 FROM tickets WHERE booking_id = $1 AND status = 'used'`, [id]);
            if (used.rowCount) throw new ApiError(422, 'TICKET_ALREADY_USED', 'This ticket was already used, so it can\'t be cancelled.');
            await client.query(`UPDATE tickets SET status = 'void' WHERE booking_id = $1`, [id]);
            await client.query(`UPDATE payments SET status = 'refunded', refunded_at = now() WHERE booking_id = $1 AND status = 'paid'`, [id]);
            await updateMembership(client, b.customer_id, -b.points_earned);
        }
        await client.query(
            `UPDATE screening_seats SET status = 'available', held_until = NULL, hold_id = NULL, held_by = NULL, booking_id = NULL
             WHERE booking_id = $1`, [id]);
        await client.query(`UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE booking_id = $1`, [id]);
        return b.status === 'confirmed';
    });

    if (wasConfirmed) email.sendCancellationEmail(id);
    res.json({ data: await bookingById(id) });
}));

module.exports = router;
