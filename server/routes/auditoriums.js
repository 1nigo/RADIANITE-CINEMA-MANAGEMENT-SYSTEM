// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// auditoriums.js: cinemas and their seat layout (FR-14)
//
//   GET   /auditoriums                    Staff, Admin  list cinemas and layouts
//   POST  /auditoriums                    Admin         create a cinema and generate its seats
//   PATCH /auditoriums/:id/seats/:code    Admin         disable or enable one seat, e.g. "C5"
// =========================================================
const router = require('express').Router();
const { query, transaction } = require('../db');
const { ApiError, handle, requireFields } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');

const SELECT_AUDITORIUMS = `
    SELECT a.*,
           count(s.seat_id)::int AS seat_count,
           count(s.seat_id) FILTER (WHERE s.seat_type = 'premium')::int AS premium_seats,
           COALESCE(array_agg(s.row_label || s.seat_number ORDER BY s.row_label, s.seat_number)
                    FILTER (WHERE NOT s.is_active), '{}') AS disabled_seats
    FROM auditoriums a LEFT JOIN seats s ON s.auditorium_id = a.auditorium_id`;

router.get('/auditoriums', requireAuth, requireRole('staff', 'admin'), handle(async (req, res) => {
    const { rows } = await query(`${SELECT_AUDITORIUMS} GROUP BY a.auditorium_id ORDER BY a.name`);
    res.json({ data: rows });
}));

router.post('/auditoriums', requireAuth, requireRole('admin'), handle(async (req, res) => {
    requireFields(req.body, ['name', 'total_rows', 'seats_per_row']);
    const rowsCount = parseInt(req.body.total_rows, 10);
    const perRow = parseInt(req.body.seats_per_row, 10);
    const premiumRows = req.body.premium_rows === undefined ? 2 : parseInt(req.body.premium_rows, 10);
    if (!(rowsCount >= 1 && rowsCount <= 26)) throw new ApiError(400, 'VALIDATION_ERROR', 'Rows must be between 1 and 26.');
    if (!(perRow >= 1 && perRow <= 40)) throw new ApiError(400, 'VALIDATION_ERROR', 'Seats per row must be between 1 and 40.');
    if (!(premiumRows >= 0 && premiumRows <= rowsCount)) throw new ApiError(400, 'VALIDATION_ERROR', 'Premium rows can\'t be more than the number of rows.');

    const id = await transaction(async (client) => {
        const taken = await client.query('SELECT 1 FROM auditoriums WHERE lower(name) = lower($1)', [req.body.name.trim()]);
        if (taken.rowCount) throw new ApiError(409, 'NAME_TAKEN', 'A cinema with this name already exists.');
        const { rows } = await client.query(
            'INSERT INTO auditoriums (name, total_rows, seats_per_row) VALUES ($1, $2, $3) RETURNING auditorium_id',
            [req.body.name.trim(), rowsCount, perRow]);
        // last N rows are Premium (rows G–H in an 8-row cinema)
        await client.query(
            `INSERT INTO seats (auditorium_id, row_label, seat_number, seat_type)
             SELECT $1, chr(64 + r), n, CASE WHEN r > $2 - $4 THEN 'premium' ELSE 'standard' END
             FROM generate_series(1, $2) r CROSS JOIN generate_series(1, $3) n`,
            [rows[0].auditorium_id, rowsCount, perRow, premiumRows]);
        return rows[0].auditorium_id;
    });
    const { rows } = await query(`${SELECT_AUDITORIUMS} WHERE a.auditorium_id = $1 GROUP BY a.auditorium_id`, [id]);
    res.status(201).json({ data: rows[0] });
}));

// Disable a broken seat: it shows as unavailable and can't be held or booked.
router.patch('/auditoriums/:id/seats/:code', requireAuth, requireRole('admin'), handle(async (req, res) => {
    const match = /^([A-Za-z])(\d{1,2})$/.exec(req.params.code);
    if (!match) throw new ApiError(400, 'VALIDATION_ERROR', 'Seat code must look like C5.');
    if (typeof req.body.is_active !== 'boolean') throw new ApiError(400, 'VALIDATION_ERROR', 'Send { "is_active": true } or false.');
    const { rows } = await query(
        `UPDATE seats SET is_active = $4
         WHERE auditorium_id = $1 AND row_label = $2 AND seat_number = $3
         RETURNING seat_id, row_label || seat_number AS code, seat_type, is_active`,
        [parseInt(req.params.id, 10) || 0, match[1].toUpperCase(), parseInt(match[2], 10), req.body.is_active]);
    if (!rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Seat not found in this cinema.');
    res.json({ data: rows[0] });
}));

module.exports = router;
