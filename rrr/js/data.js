/* =========================================================
   OWNER: Developer 1 · Jhon Matthew Bitangcor (Back-end / API)
   data.js: how the web page talks to our REST API.

   - API.get / post / patch / del → call /api/v1 with the login token
   - session                      → the logged-in user and their token
   - every error from the API arrives as an ApiError with the
     plain-language message from the server (SRS 7.3 error format)

   The page never calls TMDB, Resend or the database directly.
   ========================================================= */

/* ---------- display settings (the server enforces the real rules) ---------- */
const CONFIG = {
    apiBase: '/api/v1',
    seatHoldMinutes: 5,      // FR-11
    maxSeats: 8,             // FR-11
    cancelHours: 2,          // FR-21
    pollSeconds: 5,          // FR-10: seat map refresh
    timeZone: 'Asia/Manila',
};

/* ---------- login session ---------- */
const session = {
    token: localStorage.getItem('radianite_token') || null,
    user: null,              // filled from GET /users/me
};

function saveSession(token, user) {
    session.token = token;
    session.user = user;
    try { localStorage.setItem('radianite_token', token); } catch { /* private mode */ }
}

function clearSession() {
    session.token = null;
    session.user = null;
    try { localStorage.removeItem('radianite_token'); } catch { /* private mode */ }
}

/* ---------- API calls ---------- */
class ApiError extends Error {
    constructor(status, code, message, details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

async function api(method, path, body) {
    let res;
    try {
        res = await fetch(CONFIG.apiBase + path, {
            method,
            headers: {
                'Content-Type': 'application/json',
                ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
    } catch {
        throw new ApiError(0, 'NETWORK', 'Can\'t reach the server. Check your connection and try again.');
    }
    if (res.status === 204) return null;
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
        const e = json.error || {};
        if (res.status === 401 && session.token) clearSession();   // expired or invalid token
        throw new ApiError(res.status, e.code || 'ERROR', e.message || 'Something went wrong.', e.details);
    }
    return json;
}

const API = {
    get: (path) => api('GET', path),
    post: (path, body = {}) => api('POST', path, body),
    patch: (path, body = {}) => api('PATCH', path, body),
    del: (path) => api('DELETE', path),
};
