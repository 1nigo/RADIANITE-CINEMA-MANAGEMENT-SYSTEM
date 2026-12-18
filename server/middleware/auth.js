// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// auth.js: login tokens and role checks (RBAC)
//
//   signToken(user)          → JWT that expires after 1 hour (NFR-06)
//   optionalAuth             → reads the token if there is one
//   requireAuth              → 401 if there is no valid token
//   requireRole('admin', …)  → 403 if the user's role isn't listed
//
// The front end sends the token in every request:
//   Authorization: Bearer <token>
// =========================================================
const jwt = require('jsonwebtoken');
const { query } = require('../db');
const { ApiError, handle } = require('../utils/http');

const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
    console.error('JWT_SECRET is missing. Add a long random text to .env.');
    process.exit(1);
}

function signToken(user) {
    return jwt.sign({ sub: user.user_id, role: user.role, name: user.full_name }, SECRET, { expiresIn: '1h' });
}

function readToken(req) {
    const header = req.headers.authorization || '';
    return header.startsWith('Bearer ') ? header.slice(7) : null;
}

// Loads the user behind a token, and makes sure the account is still active.
async function loadUser(token) {
    const payload = jwt.verify(token, SECRET);
    const { rows } = await query(
        `SELECT u.user_id, u.full_name, u.email, u.role, u.status, c.customer_id
         FROM users u LEFT JOIN customers c ON c.user_id = u.user_id
         WHERE u.user_id = $1`, [payload.sub]);
    const user = rows[0];
    if (!user || user.status !== 'active') return null;
    return user;
}

const optionalAuth = handle(async (req, res, next) => {
    const token = readToken(req);
    if (token) {
        try { req.user = await loadUser(token); } catch { req.user = null; }
    }
    next();
});

const requireAuth = handle(async (req, res, next) => {
    const token = readToken(req);
    if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'Please log in first.');
    let user;
    try {
        user = await loadUser(token);
    } catch (err) {
        const expired = err.name === 'TokenExpiredError';
        throw new ApiError(401, expired ? 'TOKEN_EXPIRED' : 'UNAUTHORIZED',
            expired ? 'Your session expired. Please log in again.' : 'Please log in first.');
    }
    if (!user) throw new ApiError(401, 'UNAUTHORIZED', 'This account is disabled or no longer exists.');
    req.user = user;
    next();
});

// Use after requireAuth: router.post('/movies', requireAuth, requireRole('admin'), ...)
function requireRole(...roles) {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return next(new ApiError(403, 'FORBIDDEN', 'Your account is not allowed to do this.'));
        }
        next();
    };
}

module.exports = { signToken, optionalAuth, requireAuth, requireRole };
