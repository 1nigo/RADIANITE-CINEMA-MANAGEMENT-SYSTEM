// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// server.js: starts the Radianite REST API and the web page
//
//   npm start   → http://localhost:3000        (the web app)
//                 http://localhost:3000/api/v1 (the REST API)
//
// Every route file adds its endpoints under /api/v1.
// =========================================================
require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');
const { query } = require('./db');
const { ApiError, errorHandler } = require('./utils/http');
const seats = require('./routes/seats');
const { retryFailedEmails } = require('./services/email');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// ---------- REST API (SRS 7.3) ----------
const api = express.Router();
api.get('/health', async (req, res) => {
    await query('SELECT 1');
    res.json({ data: { status: 'ok', time: new Date().toISOString() } });
});
api.use(require('./routes/auth'));          // Dev 1
api.use(require('./routes/movies'));        // Dev 1
api.use(require('./routes/screenings'));    // Dev 1
api.use(require('./routes/auditoriums'));   // Dev 1
api.use(require('./routes/fb'));            // Dev 1
api.use(require('./routes/reports'));       // Dev 1
api.use(seats);                             // Dev 2
api.use(require('./routes/bookings'));      // Dev 2
api.use(require('./routes/tickets'));       // Dev 2
api.use(require('./routes/customers'));     // Dev 2
api.use(require('./routes/promotions'));    // Dev 2
api.use(require('./routes/feedback'));      // Dev 2
api.use((req, res, next) => next(new ApiError(404, 'NOT_FOUND', `No endpoint ${req.method} ${req.originalUrl}`)));
api.use(errorHandler);
app.use('/api/v1', api);

// ---------- the web app (public/ folder) ----------
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

// ---------- background jobs: every minute ----------
// frees expired 5-minute seat holds (FR-13) and retries failed e-ticket emails (SRS 7.2.3)
function runJobs() {
    seats.releaseExpiredHolds().catch((err) => console.error('Hold clean-up failed:', err.message));
    retryFailedEmails().catch((err) => console.error('Email retry failed:', err.message));
}

const PORT = process.env.PORT || 3000;
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Radianite is running at http://localhost:${PORT}`);
        runJobs();
        setInterval(runJobs, 60 * 1000);
    });
}

module.exports = app;
