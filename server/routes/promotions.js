// =========================================================
// OWNER: Developer 2 · Paul Justin Santa Rosa
// promotions.js: promo codes and membership tiers (FR-35, FR-36)
//
//   GET   /promotions               Logged in  active promos (admin: add ?all=true)
//   POST  /promotions               Admin      create a promo code
//   PATCH /promotions/:id           Admin      edit or deactivate
//   GET   /membership-tiers         Public     Bronze / Silver / Gold and their discounts
//   POST  /membership-tiers         Admin      add a tier
//   PATCH /membership-tiers/:id     Admin      change discount or points needed
// =========================================================
const router = require('express').Router();
const { query } = require('../db');
const { ApiError, handle, requireFields } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');

const TODAY = `(now() AT TIME ZONE 'Asia/Manila')::date`;

// Used by bookings.js: returns the promo, or throws 422 if the code can't be used today.
async function findValidPromo(client, code) {
    if (!code) return null;
    const { rows } = await client.query(
        `SELECT *, (active AND valid_from <= ${TODAY} AND valid_to >= ${TODAY}) AS is_valid_today
         FROM promotions WHERE code = $1`, [String(code).trim().toUpperCase()]);
    const p = rows[0];
    if (!p) throw new ApiError(422, 'PROMO_INVALID', `“${String(code).trim().toUpperCase()}” is not a valid promo code.`);
    if (!p.is_valid_today) throw new ApiError(422, 'PROMO_EXPIRED', `“${p.code}” is expired or not active.`);
    return p;
}

// ---------- promotions ----------
router.get('/promotions', requireAuth, handle(async (req, res) => {
    const all = req.query.all === 'true' && req.user.role === 'admin';
    const { rows } = await query(
        `SELECT *, (active AND valid_from <= ${TODAY} AND valid_to >= ${TODAY}) AS is_valid_today
         FROM promotions
         ${all ? '' : `WHERE active AND valid_from <= ${TODAY} AND valid_to >= ${TODAY}`}
         ORDER BY valid_to DESC`);
    res.json({ data: rows });
}));

router.post('/promotions', requireAuth, requireRole('admin'), handle(async (req, res) => {
    requireFields(req.body, ['code', 'discount_pct', 'valid_from', 'valid_to']);
    const code = String(req.body.code).trim().toUpperCase();
    if (!/^[A-Z0-9]{3,30}$/.test(code)) throw new ApiError(400, 'VALIDATION_ERROR', 'Use 3–30 letters or numbers for the code.');
    const pct = Number(req.body.discount_pct);
    if (!(pct > 0 && pct <= 100)) throw new ApiError(400, 'VALIDATION_ERROR', 'Discount must be between 1 and 100%.');
    if (req.body.valid_to < req.body.valid_from) throw new ApiError(400, 'VALIDATION_ERROR', '"Valid to" must be on or after "valid from".');
    const taken = await query('SELECT 1 FROM promotions WHERE code = $1', [code]);
    if (taken.rowCount) throw new ApiError(409, 'CODE_TAKEN', 'This promo code already exists.');
    const { rows } = await query(
        `INSERT INTO promotions (code, discount_pct, valid_from, valid_to) VALUES ($1, $2, $3, $4) RETURNING *`,
        [code, pct, req.body.valid_from, req.body.valid_to]);
    res.status(201).json({ data: rows[0] });
}));

router.patch('/promotions/:id', requireAuth, requireRole('admin'), handle(async (req, res) => {
    const sets = [];
    const params = [parseInt(req.params.id, 10) || 0];
    for (const c of ['discount_pct', 'valid_from', 'valid_to', 'active']) {
        if (req.body[c] === undefined) continue;
        params.push(req.body[c]);
        sets.push(`${c} = $${params.length}`);
    }
    if (!sets.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Nothing to update.');
    const { rows } = await query(`UPDATE promotions SET ${sets.join(', ')} WHERE promo_id = $1 RETURNING *`, params);
    if (!rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Promotion not found.');
    res.json({ data: rows[0] });
}));

// ---------- membership tiers ----------
router.get('/membership-tiers', handle(async (req, res) => {
    const { rows } = await query('SELECT * FROM membership_tiers ORDER BY min_points');
    res.json({ data: rows });
}));

router.post('/membership-tiers', requireAuth, requireRole('admin'), handle(async (req, res) => {
    requireFields(req.body, ['name', 'discount_pct', 'min_points']);
    const { rows } = await query(
        'INSERT INTO membership_tiers (name, discount_pct, min_points) VALUES ($1, $2, $3) RETURNING *',
        [String(req.body.name).trim(), Number(req.body.discount_pct), parseInt(req.body.min_points, 10)]);
    res.status(201).json({ data: rows[0] });
}));

router.patch('/membership-tiers/:id', requireAuth, requireRole('admin'), handle(async (req, res) => {
    const sets = [];
    const params = [parseInt(req.params.id, 10) || 0];
    for (const c of ['name', 'discount_pct', 'min_points']) {
        if (req.body[c] === undefined) continue;
        params.push(req.body[c]);
        sets.push(`${c} = $${params.length}`);
    }
    if (!sets.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Nothing to update.');
    const { rows } = await query(`UPDATE membership_tiers SET ${sets.join(', ')} WHERE tier_id = $1 RETURNING *`, params);
    if (!rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Tier not found.');
    res.json({ data: rows[0] });
}));

module.exports = router;
module.exports.findValidPromo = findValidPromo;
