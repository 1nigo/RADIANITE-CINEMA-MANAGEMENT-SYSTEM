// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// screenings.js: showtimes (Module 1: FR-04, FR-05, FR-08)
//
//   GET    /screenings       Public  list (filters: date, movie_id)
//   POST   /screenings       Admin   create (409 if it overlaps)
//   PATCH  /screenings/:id   Admin   edit, or cancel with { "status": "cancelled" }
//   DELETE /screenings/:id   Admin   delete, only if nobody has booked it
// =========================================================
const router = require('express').Router();
const { query, transaction } = require('../db');
const { ApiError, handle, requireFields, paging, list, dateParam } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');

const CLEANING_MIN = 15;   // end time = start + runtime + 15 min (FR-04)

// Accepts "2026-12-18T17:00" (cinema local time, Asia/Manila) or a full ISO time.
function parseStart(value) {
    let text = String(value || '').trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) text += ':00+08:00';           // no seconds, no zone
    else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(text)) text += '+08:00';  // no zone
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) throw new ApiError(400, 'VALIDATION_ERROR', 'Start time must look like 2026-12-18T17:00.');
    return date;
}

const SELECT_SCREENINGS = `
    SELECT s.screening_id, s.movie_id, m.title, m.duration_min, m.age_rating, m.poster_url,
           s.auditorium_id, a.name AS auditorium, s.start_time, s.end_time, s.base_price, s.status,
           (SELECT count(*)::int FROM screening_seats ss WHERE ss.screening_id = s.screening_id AND ss.status = 'booked') AS booked,
           (SELECT count(*)::int FROM seats st WHERE st.auditorium_id = s.auditorium_id AND st.is_active) AS capacity
    FROM screenings s
    JOIN movies m ON m.movie_id = s.movie_id
    JOIN auditoriums a ON a.auditorium_id = s.auditorium_id`;

async function findOverlap(client, auditoriumId, start, end, ignoreId = 0) {
    const { rows } = await client.query(
        `SELECT s.screening_id, m.title, s.start_time, s.end_time
         FROM screenings s JOIN movies m ON m.movie_id = s.movie_id
         WHERE s.auditorium_id = $1 AND s.status = 'scheduled' AND s.screening_id <> $4
           AND s.start_time < $3 AND s.end_time > $2
         LIMIT 1`, [auditoriumId, start, end, ignoreId]);
    return rows[0];
}

function overlapError(c) {
    const time = (d) => d.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Manila' });
    return new ApiError(409, 'SCREENING_OVERLAP',
        `This overlaps with ${c.title} (${time(c.start_time)}–${time(c.end_time)}) in the same cinema.`,
        [{ screening_id: c.screening_id, title: c.title, start_time: c.start_time, end_time: c.end_time }]);
}

async function affectedCustomers(client, screeningId) {
    const { rows } = await client.query(
        `SELECT b.booking_id, b.reference_code, b.status, u.full_name, u.email
         FROM bookings b
         LEFT JOIN customers c ON c.customer_id = b.customer_id
         LEFT JOIN users u ON u.user_id = c.user_id
         WHERE b.screening_id = $1 AND b.status IN ('pending', 'confirmed')`, [screeningId]);
    return rows;
}

// ---------- list ----------
router.get('/screenings', handle(async (req, res) => {
    const pg = paging(req);
    const where = [];
    const params = [];
    if (req.query.include_cancelled !== 'true') where.push(`s.status = 'scheduled'`);
    const day = dateParam(req.query.date, 'date');
    if (day) { params.push(day); where.push(`(s.start_time AT TIME ZONE 'Asia/Manila')::date = $${params.length}::date`); }
    if (req.query.movie_id) { params.push(parseInt(req.query.movie_id, 10) || 0); where.push(`s.movie_id = $${params.length}`); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const total = (await query(`SELECT count(*)::int AS n FROM screenings s ${whereSql}`, params)).rows[0].n;
    params.push(pg.limit, pg.offset);
    const { rows } = await query(
        `${SELECT_SCREENINGS} ${whereSql} ORDER BY s.start_time LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    res.json(list(rows, total, pg));
}));

// ---------- create (FR-04, FR-05) ----------
router.post('/screenings', requireAuth, requireRole('admin'), handle(async (req, res) => {
    requireFields(req.body, ['movie_id', 'auditorium_id', 'start_time', 'base_price']);
    const start = parseStart(req.body.start_time);
    const price = Number(req.body.base_price);
    if (!(price >= 0)) throw new ApiError(400, 'VALIDATION_ERROR', 'Base price must be a number.');
    if (start < new Date()) throw new ApiError(422, 'START_IN_PAST', 'The start time is already in the past.');

    const created = await transaction(async (client) => {
        const movie = (await client.query('SELECT * FROM movies WHERE movie_id = $1', [req.body.movie_id])).rows[0];
        if (!movie) throw new ApiError(404, 'NOT_FOUND', 'Movie not found.');
        if (movie.status === 'archived') throw new ApiError(422, 'MOVIE_ARCHIVED', 'Restore this movie before scheduling it.');
        const aud = (await client.query('SELECT * FROM auditoriums WHERE auditorium_id = $1', [req.body.auditorium_id])).rows[0];
        if (!aud) throw new ApiError(404, 'NOT_FOUND', 'Cinema not found.');

        const end = new Date(start.getTime() + (movie.duration_min + CLEANING_MIN) * 60000);
        const clash = await findOverlap(client, aud.auditorium_id, start, end);
        if (clash) throw overlapError(clash);

        const { rows } = await client.query(
            `INSERT INTO screenings (movie_id, auditorium_id, start_time, end_time, base_price)
             VALUES ($1, $2, $3, $4, $5) RETURNING screening_id`,
            [movie.movie_id, aud.auditorium_id, start, end, price]);
        // one seat-status row per seat for this screening (used by the seat map and holds)
        await client.query(
            `INSERT INTO screening_seats (screening_id, seat_id)
             SELECT $1, seat_id FROM seats WHERE auditorium_id = $2`, [rows[0].screening_id, aud.auditorium_id]);
        return rows[0].screening_id;
    });
    const { rows } = await query(`${SELECT_SCREENINGS} WHERE s.screening_id = $1`, [created]);
    res.status(201).json({ data: rows[0] });
}));

// ---------- edit or cancel (FR-08) ----------
router.patch('/screenings/:id', requireAuth, requireRole('admin'), handle(async (req, res) => {
    const id = parseInt(req.params.id, 10) || 0;
    const result = await transaction(async (client) => {
        const scr = (await client.query('SELECT * FROM screenings WHERE screening_id = $1 FOR UPDATE', [id])).rows[0];
        if (!scr) throw new ApiError(404, 'NOT_FOUND', 'Screening not found.');
        const affected = await affectedCustomers(client, id);

        // Cancel: every booking is cancelled, tickets voided, payments refunded (simulated)
        if (req.body.status === 'cancelled') {
            if (scr.status === 'cancelled') throw new ApiError(422, 'ALREADY_CANCELLED', 'This screening is already cancelled.');
            await client.query(`UPDATE screenings SET status = 'cancelled' WHERE screening_id = $1`, [id]);
            const ids = affected.map((b) => b.booking_id);
            if (ids.length) {
                await client.query(`UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE booking_id = ANY($1)`, [ids]);
                await client.query(`UPDATE tickets SET status = 'void' WHERE booking_id = ANY($1)`, [ids]);
                await client.query(`UPDATE payments SET status = 'refunded', refunded_at = now() WHERE booking_id = ANY($1) AND status = 'paid'`, [ids]);
                await client.query(
                    `UPDATE customers c SET points = GREATEST(0, c.points - b.points_earned)
                     FROM bookings b WHERE b.customer_id = c.customer_id AND b.booking_id = ANY($1)`, [ids]);
            }
            await client.query(
                `UPDATE screening_seats SET status = 'available', held_until = NULL, hold_id = NULL, held_by = NULL, booking_id = NULL
                 WHERE screening_id = $1`, [id]);
            return { affected_customers: affected };
        }

        // Edit time, price or cinema: blocked once people have booked
        if (affected.length) {
            throw new ApiError(422, 'SCREENING_HAS_BOOKINGS',
                'People have already booked this screening. You can only cancel it.', affected);
        }
        const movie = (await client.query('SELECT duration_min FROM movies WHERE movie_id = $1', [scr.movie_id])).rows[0];
        const start = req.body.start_time ? parseStart(req.body.start_time) : scr.start_time;
        const audId = req.body.auditorium_id ? parseInt(req.body.auditorium_id, 10) : scr.auditorium_id;
        const price = req.body.base_price !== undefined ? Number(req.body.base_price) : scr.base_price;
        if (!(price >= 0)) throw new ApiError(400, 'VALIDATION_ERROR', 'Base price must be a number.');
        const end = new Date(start.getTime() + (movie.duration_min + CLEANING_MIN) * 60000);
        const clash = await findOverlap(client, audId, start, end, id);
        if (clash) throw overlapError(clash);

        await client.query(
            'UPDATE screenings SET start_time = $2, end_time = $3, auditorium_id = $4, base_price = $5 WHERE screening_id = $1',
            [id, start, end, audId, price]);
        if (audId !== scr.auditorium_id) {      // new cinema → new set of seats
            await client.query('DELETE FROM screening_seats WHERE screening_id = $1', [id]);
            await client.query('INSERT INTO screening_seats (screening_id, seat_id) SELECT $1, seat_id FROM seats WHERE auditorium_id = $2', [id, audId]);
        }
        return {};
    });
    const { rows } = await query(`${SELECT_SCREENINGS} WHERE s.screening_id = $1`, [id]);
    res.json({ data: { ...rows[0], ...result } });
}));

// ---------- delete: only if nobody has ever booked it (FR-08) ----------
router.delete('/screenings/:id', requireAuth, requireRole('admin'), handle(async (req, res) => {
    const id = parseInt(req.params.id, 10) || 0;
    await transaction(async (client) => {
        const scr = await client.query('SELECT 1 FROM screenings WHERE screening_id = $1', [id]);
        if (!scr.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Screening not found.');
        const any = await client.query('SELECT count(*)::int AS n FROM bookings WHERE screening_id = $1', [id]);
        if (any.rows[0].n) {
            throw new ApiError(409, 'SCREENING_HAS_BOOKINGS',
                'This screening has bookings, so it can\'t be deleted. Cancel it instead.', await affectedCustomers(client, id));
        }
        await client.query('DELETE FROM screenings WHERE screening_id = $1', [id]);
    });
    res.status(204).end();
}));

module.exports = router;
