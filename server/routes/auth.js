// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// auth.js: accounts (Module 5: FR-31, FR-32, FR-33, FR-38)
//
//   POST  /auth/register     Public    create a customer account
//   POST  /auth/login        Public    log in, receive a token
//   GET   /users/me          Logged in own profile, tier and points
//   PATCH /users/me          Logged in update profile or password
//   GET   /staff             Admin     list staff and admin accounts
//   POST  /staff             Admin     create a staff account
//   PATCH /staff/:id         Admin     disable, enable or reset password
// =========================================================
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query, transaction } = require('../db');
const { ApiError, handle, requireFields } = require('../utils/http');
const { signToken, requireAuth, requireRole } = require('../middleware/auth');

const BCRYPT_COST = 10;                                   // NFR-05
const EMAIL_RE = /^\S+@\S+\.\S+$/;

function checkPassword(pw) {
    if (String(pw).length < 8) throw new ApiError(400, 'WEAK_PASSWORD', 'Use at least 8 characters for the password.');
}
function checkEmail(email) {
    if (!EMAIL_RE.test(email)) throw new ApiError(400, 'INVALID_EMAIL', 'That email address doesn\'t look right.');
}

// Profile shown in "My Account" and returned after login
async function profile(userId) {
    const { rows } = await query(
        `SELECT u.user_id, u.full_name, u.email, u.role, u.status,
                c.customer_id, c.phone, c.points,
                t.name AS tier, COALESCE(t.discount_pct, 0) AS discount_pct,
                nt.name AS next_tier, nt.min_points AS next_tier_points
         FROM users u
         LEFT JOIN customers c ON c.user_id = u.user_id
         LEFT JOIN membership_tiers t ON t.tier_id = c.tier_id
         LEFT JOIN LATERAL (
             SELECT name, min_points FROM membership_tiers
             WHERE c.customer_id IS NOT NULL AND min_points > c.points
             ORDER BY min_points LIMIT 1
         ) nt ON TRUE
         WHERE u.user_id = $1`, [userId]);
    return rows[0];
}

// ---------- register (FR-31) ----------
router.post('/auth/register', handle(async (req, res) => {
    requireFields(req.body, ['full_name', 'email', 'phone', 'password']);
    const email = req.body.email.trim().toLowerCase();
    checkEmail(email);
    checkPassword(req.body.password);

    const userId = await transaction(async (client) => {
        const taken = await client.query('SELECT 1 FROM users WHERE email = $1', [email]);
        if (taken.rowCount) throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');

        const hash = await bcrypt.hash(req.body.password, BCRYPT_COST);
        const user = await client.query(
            `INSERT INTO users (full_name, email, password_hash, role)
             VALUES ($1, $2, $3, 'customer') RETURNING user_id`,
            [req.body.full_name.trim(), email, hash]);
        const startTier = await client.query('SELECT tier_id FROM membership_tiers ORDER BY min_points LIMIT 1');
        await client.query(
            'INSERT INTO customers (user_id, tier_id, phone) VALUES ($1, $2, $3)',
            [user.rows[0].user_id, startTier.rows[0]?.tier_id || null, req.body.phone.trim()]);
        return user.rows[0].user_id;
    });

    const user = await profile(userId);
    res.status(201).json({ data: { token: signToken(user), user } });
}));

// ---------- login (FR-32) ----------
router.post('/auth/login', handle(async (req, res) => {
    requireFields(req.body, ['email', 'password']);
    const { rows } = await query('SELECT * FROM users WHERE email = $1', [req.body.email.trim().toLowerCase()]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(req.body.password, user.password_hash))) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Wrong email or password.');
    }
    if (user.status !== 'active') throw new ApiError(403, 'ACCOUNT_DISABLED', 'This account is disabled. Please contact the cinema.');
    res.json({ data: { token: signToken(user), user: await profile(user.user_id) } });
}));

// ---------- own profile (FR-33) ----------
router.get('/users/me', requireAuth, handle(async (req, res) => {
    res.json({ data: await profile(req.user.user_id) });
}));

router.patch('/users/me', requireAuth, handle(async (req, res) => {
    const { full_name, email, phone, current_password, new_password } = req.body;
    await transaction(async (client) => {
        if (full_name !== undefined) {
            if (!String(full_name).trim()) throw new ApiError(400, 'VALIDATION_ERROR', 'Name can\'t be empty.');
            await client.query('UPDATE users SET full_name = $2 WHERE user_id = $1', [req.user.user_id, full_name.trim()]);
        }
        if (email !== undefined) {
            const clean = String(email).trim().toLowerCase();
            checkEmail(clean);
            const taken = await client.query('SELECT 1 FROM users WHERE email = $1 AND user_id <> $2', [clean, req.user.user_id]);
            if (taken.rowCount) throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
            await client.query('UPDATE users SET email = $2 WHERE user_id = $1', [req.user.user_id, clean]);
        }
        if (phone !== undefined && req.user.customer_id) {
            await client.query('UPDATE customers SET phone = $2 WHERE customer_id = $1', [req.user.customer_id, String(phone).trim()]);
        }
        if (new_password) {
            checkPassword(new_password);
            const { rows } = await client.query('SELECT password_hash FROM users WHERE user_id = $1', [req.user.user_id]);
            if (!current_password || !(await bcrypt.compare(current_password, rows[0].password_hash))) {
                throw new ApiError(422, 'WRONG_PASSWORD', 'Your current password is incorrect.');
            }
            const hash = await bcrypt.hash(new_password, BCRYPT_COST);
            await client.query('UPDATE users SET password_hash = $2 WHERE user_id = $1', [req.user.user_id, hash]);
        }
    });
    res.json({ data: await profile(req.user.user_id) });
}));

// ---------- staff accounts (FR-38) ----------
router.get('/staff', requireAuth, requireRole('admin'), handle(async (req, res) => {
    const { rows } = await query(
        `SELECT user_id, full_name, email, role, status, created_at
         FROM users WHERE role IN ('staff', 'admin') ORDER BY role, full_name`);
    res.json({ data: rows });
}));

router.post('/staff', requireAuth, requireRole('admin'), handle(async (req, res) => {
    requireFields(req.body, ['full_name', 'email', 'password']);
    const email = req.body.email.trim().toLowerCase();
    const role = req.body.role === 'admin' ? 'admin' : 'staff';
    checkEmail(email);
    checkPassword(req.body.password);
    const taken = await query('SELECT 1 FROM users WHERE email = $1', [email]);
    if (taken.rowCount) throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
    const hash = await bcrypt.hash(req.body.password, BCRYPT_COST);
    const { rows } = await query(
        `INSERT INTO users (full_name, email, password_hash, role) VALUES ($1, $2, $3, $4)
         RETURNING user_id, full_name, email, role, status, created_at`,
        [req.body.full_name.trim(), email, hash, role]);
    res.status(201).json({ data: rows[0] });
}));

router.patch('/staff/:id', requireAuth, requireRole('admin'), handle(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const { rows } = await query(`SELECT * FROM users WHERE user_id = $1 AND role IN ('staff', 'admin')`, [id]);
    if (!rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Staff account not found.');
    const { status, password, full_name } = req.body;

    if (status !== undefined) {
        if (!['active', 'disabled'].includes(status)) throw new ApiError(400, 'VALIDATION_ERROR', 'Status must be active or disabled.');
        if (id === req.user.user_id && status === 'disabled') throw new ApiError(422, 'CANNOT_DISABLE_SELF', 'You can\'t disable your own account.');
        await query('UPDATE users SET status = $2 WHERE user_id = $1', [id, status]);
    }
    if (password !== undefined) {
        checkPassword(password);
        await query('UPDATE users SET password_hash = $2 WHERE user_id = $1', [id, await bcrypt.hash(password, BCRYPT_COST)]);
    }
    if (full_name !== undefined && String(full_name).trim()) {
        await query('UPDATE users SET full_name = $2 WHERE user_id = $1', [id, full_name.trim()]);
    }
    const updated = await query('SELECT user_id, full_name, email, role, status, created_at FROM users WHERE user_id = $1', [id]);
    res.json({ data: updated.rows[0] });
}));

module.exports = router;
