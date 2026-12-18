// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// http.js: shared helpers for every route file
//
//   ApiError        → throw this to send an error response
//   handle(fn)      → wraps an async route so errors reach Express
//   requireFields   → 400 if a required body field is missing
//   paging          → reads ?page= and ?limit= (default 20, max 100)
//   list            → builds the standard list response
//
// Every error the API sends has the same shape (SRS 7.3):
//   { "error": { "code": "SEAT_TAKEN", "message": "...", "details": [...] } }
// =========================================================

class ApiError extends Error {
    constructor(status, code, message, details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

// Express 4 does not catch errors from async functions, so every route uses this.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function requireFields(body, fields) {
    const missing = fields.filter((f) => body[f] === undefined || body[f] === null || String(body[f]).trim() === '');
    if (missing.length) {
        throw new ApiError(400, 'VALIDATION_ERROR', `Please fill in: ${missing.join(', ')}.`,
            missing.map((field) => ({ field, issue: 'required' })));
    }
}

function paging(req, defaultLimit = 20) {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || defaultLimit));
    return { page, limit, offset: (page - 1) * limit };
}

function list(rows, total, { page, limit }) {
    return { data: rows, page, limit, total };
}

// Reads a "YYYY-MM-DD" query value; returns null if missing, 400 if malformed.
function dateParam(value, name) {
    if (value === undefined || value === '') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new ApiError(400, 'VALIDATION_ERROR', `${name} must be a date like 2026-12-18.`);
    }
    return value;
}

// Express error handler: turns any thrown error into the standard error response.
function errorHandler(err, req, res, next) {   // eslint-disable-line no-unused-vars
    if (err instanceof ApiError) {
        const body = { error: { code: err.code, message: err.message } };
        if (err.details) body.error.details = err.details;
        return res.status(err.status).json(body);
    }
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' } });
    }
    // PostgreSQL rule violations we can explain
    if (err.code === '23505') {
        return res.status(409).json({ error: { code: 'DUPLICATE', message: 'That record already exists.' } });
    }
    if (err.code === '23503') {
        return res.status(409).json({ error: { code: 'IN_USE', message: 'This record is linked to other records and can\'t be changed that way.' } });
    }
    if (err.code === '23514' || err.code === '22P02' || err.code === '22007' || err.code === '22008') {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'One of the values is not allowed.' } });
    }
    console.error(err);
    return res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server.' } });
}

module.exports = { ApiError, handle, requireFields, paging, list, dateParam, errorHandler };
